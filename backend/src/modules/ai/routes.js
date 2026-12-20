import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { query } from '../../db.js';
import { canView } from '../../lib/access.js';
import { AppError, invalid } from '../../lib/errors.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { requireActiveShop } from '../shipments/service.js';
import { createShipmentReader } from './reader.js';
import { buildDraft, draftError } from './service.js';
import { createQuotaGuard, quotaError } from './quota.js';
const input=z.strictObject({text:z.string().trim().min(1).max(1000)});
const db={query};
export function aiRoutes(options={}) {
  const ai={...config.ai,...options};
  const router=securedRouter();
  if (!['gemini','fake'].includes(ai.provider)) throw new Error('AI_PROVIDER_INVALID');
  const readShipment=ai.enabled && (ai.readShipment || createShipmentReader({ai}));
  const quota=createQuotaGuard({leaseMs:ai.timeoutMs*2+60000});
  router.use((req,res,next)=>{
    req.aiStatus=async()=>{
      const user=req.user;
      const eligible=user.role==='SHOP' && Boolean(user.shops[0]) && await canView(db,user,'shipments')
        && (await query("SELECT 1 FROM shops WHERE shopcode=$1 AND cooperationstatus='ACTIVE'",[user.shops[0]])).rowCount>0;
      if (!eligible || !ai.enabled) return {eligible,available:false,code:eligible?'AI_DISABLED':'AI_FORBIDDEN',retryAt:null,manualEntryAllowed:true};
      try { return {eligible,provider:ai.provider,...(ai.provider==='gemini'?await quota.status():{available:true,code:null,retryAt:null,manualEntryAllowed:true})}; }
      catch { return {eligible,available:false,code:'AI_QUOTA_STORE_UNAVAILABLE',retryAt:null,manualEntryAllowed:true}; }
    };
    next();
  });
  router.get('/ai/status',async(req,res)=>res.set('Cache-Control','no-store').json({data:await req.aiStatus()}));
  const limiter=(limit,keyGenerator)=>rateLimit({windowMs:60000,limit,keyGenerator,standardHeaders:'draft-7',legacyHeaders:false,
    handler:(req,res,next)=>next(quotaError('AI_RATE_LIMITED',new Date(Date.now()+60000).toISOString()))});
  router.post('/ai/shipment-draft',requirePage('shipments'),async(req,res,next)=>{
    res.set('Cache-Control','no-store');
    await requireActiveShop(db,req.user);
    if (!readShipment) throw Object.assign(new AppError(503,'Trợ lý đang tắt. Bạn có thể nhập tay.'),{code:'AI_DISABLED',manualEntryAllowed:true});
    const parsed=input.safeParse(req.body);
    if (!parsed.success) throw invalid('Chỉ gửi trường text từ 1 đến 1.000 ký tự.');
    req.body=parsed.data;next();
  },limiter(ai.userRpm,req=>'user:'+req.user.usercode),limiter(ai.shopRpm,req=>'shop:'+req.user.shops[0]),async(req,res)=>{
    const disconnect=new AbortController(),deadline=AbortSignal.timeout(ai.timeoutMs);
    const signal=AbortSignal.any([disconnect.signal,deadline]);
    const cancel=()=>disconnect.abort();res.once('close',cancel);
    let abortListener;
    try {
      signal.throwIfAborted();
      const read=()=>{signal.throwIfAborted();return readShipment(req.body.text,signal);};
      // The guard owns the actual provider promise, not the HTTP timeout race.
      // An aborted HTTP response cannot release admission for a still-running provider.
      const work=ai.provider==='gemini'?quota.run(read):read();
      const aborted=new Promise((_,reject)=>{abortListener=()=>reject(signal.reason);signal.addEventListener('abort',abortListener,{once:true});if(signal.aborted)abortListener();});
      const result=await Promise.race([work,aborted]);
      const data=await buildDraft(result);
      if (!res.destroyed) res.json({data});
    } catch(err) { if (!res.destroyed) res.json({data:draftError(err,res,deadline.aborted)}); }
    finally {res.off('close',cancel);if(abortListener)signal.removeEventListener('abort',abortListener);}
  });
  return router;
}
