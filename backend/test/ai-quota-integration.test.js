import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {api,login,resetDb} from './helpers.js';
import {pool} from '../src/db.js';
import {classifyQuota,nextPacificMidnight,createQuotaGuard} from '../src/modules/ai/quota.js';
let token;
const ai={keyMode:'server',enabled:true,provider:'gemini',userRpm:100,shopRpm:100,timeoutMs:1000};
const draft={status:'DRAFT',fields:{receivername:'An'},issues:[]};
const send=app=>app.post('/api/ai/shipment-draft').set('Authorization','Bearer '+token).send({text:'Gửi An'});
const status=app=>app.get('/api/ai/status').set('Authorization','Bearer '+token);
const clear=()=>pool.query("UPDATE ai_quota SET reason=NULL,blockedat=NULL,retryat=NULL,leaseowner=NULL,leaseuntil=NULL");
before(async()=>{await resetDb();token=await login('shop.an');});
after(()=>pool.end());
test('Pacific midnight handles daylight saving and daily/short/credit classification',()=>{
 assert.equal(nextPacificMidnight(Date.parse('2026-03-08T09:30:00Z')),'2026-03-09T07:00:00.000Z');
 assert.equal(nextPacificMidnight(Date.parse('2026-11-01T08:30:00Z')),'2026-11-02T08:00:00.000Z');
 assert.equal(classifyQuota({status:402}).code,'AI_CREDITS_EXHAUSTED');
 assert.equal(classifyQuota({status:429,details:[{violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]}]}).code,'AI_QUOTA_EXHAUSTED');
 assert.equal(classifyQuota({status:429,details:[{'@type':'type.googleapis.com/google.rpc.RetryInfo',retryDelay:'120s'}]},0).retryAt,'1970-01-01T00:02:00.000Z');
 assert.equal(classifyQuota({status:503}),null);
});
test('real-shaped SDK daily exhaustion persists across app instances then admits one call at restock',async()=>{
 await clear();let calls=0;
 const options={ai:{...ai,readShipment:async()=>{calls++;throw Object.assign(new Error(JSON.stringify({error:{code:429,status:'RESOURCE_EXHAUSTED',details:[{'@type':'type.googleapis.com/google.rpc.QuotaFailure',violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]}]}})),{status:429});}}};
 const response=await send(api(options)).expect(429);
 assert.equal(response.body.error.code,'AI_QUOTA_EXHAUSTED');assert.ok(response.body.error.retryAt);assert.equal(response.body.error.manualEntryAllowed,true);
 assert.ok(response.headers['retry-after']);
 await send(api(options)).expect(429);assert.equal(calls,1);
 const view=await status(api(options)).expect(200);assert.equal(view.body.data.available,false);
 await pool.query("UPDATE ai_quota SET retryat=now()-interval '1 second'");
 const recovered=api({ai:{...ai,readShipment:async()=>{calls++;return draft;}}});
 await send(recovered).expect(200);assert.equal(calls,2);assert.equal((await status(recovered)).body.data.available,true);
});
test('raw HTTP 402 locks without retry date and does not call provider again',async()=>{
 await clear();let calls=0;
 const app=api({ai:{...ai,readShipment:async()=>{calls++;throw Object.assign(new Error('private billing data'),{status:402});}}});
 const response=await send(app).expect(503);
 assert.equal(response.body.error.code,'AI_CREDITS_EXHAUSTED');assert.equal(response.body.error.retryAt,null);assert.doesNotMatch(response.text,/private billing/);
 await send(app).expect(503);assert.equal(calls,1);await clear();
});
test('minute cooldown is shared and does not become an indefinite daily block',async()=>{
 await clear();let calls=0;const readShipment=async()=>{calls++;throw Object.assign(new Error('rate'),{status:429});};
 const app=api({ai:{...ai,readShipment}});const result=await send(app).expect(429);
 assert.equal(result.body.error.code,'AI_RATE_LIMITED');await send(api({ai:{...ai,readShipment}})).expect(429);assert.equal(calls,1);
 await pool.query("UPDATE ai_quota SET retryat=now()-interval '1 second'");await send(app).expect(429);assert.equal(calls,2);await clear();
});
test('HTTP timeout does not free admission until the actual provider settles; no held transaction',async()=>{
 await clear();const started=Promise.withResolvers(),finish=Promise.withResolvers();let calls=0;
 const readShipment=async()=>{calls++;started.resolve();return finish.promise;};
 const app=api({ai:{...ai,timeoutMs:40,readShipment}});
 const pending=send(app).then(r=>r);await started.promise;
 const transactions=await pool.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND state='idle in transaction'");assert.equal(transactions.rowCount,0);
 assert.equal((await pending).status,504);
 const busy=await send(api({ai:{...ai,readShipment}})).expect(429);assert.equal(busy.body.error.code,'AI_QUOTA_BUSY');assert.equal(calls,1);
 finish.resolve(draft);
 for(let i=0;i<30;i++){if((await pool.query('SELECT leaseowner FROM ai_quota')).rows[0].leaseowner===null)break;await new Promise(r=>setTimeout(r,10));}
 assert.equal((await status(app)).body.data.available,true);
});
test('broken quota storage fails closed before any provider call',async()=>{
 let calls=0;const guard=createQuotaGuard({db:{query:async()=>{throw new Error('db unavailable');}}});
 await assert.rejects(guard.run(()=>{calls++;}),{code:'AI_QUOTA_STORE_UNAVAILABLE'});assert.equal(calls,0);
});
test('workspace keeps business data and adds AI metadata; status endpoint requires authentication',async()=>{
 await clear();const app=api({ai:{...ai,readShipment:async()=>draft}});
 const res=await app.get('/api/workspace').set('Authorization','Bearer '+token).expect(200);
 assert.ok(Array.isArray(res.body.data.shipments));assert.ok(Array.isArray(res.body.data.users));assert.equal(res.body.data.features.aiShipment,true);assert.equal(res.body.data.ai.manualEntryAllowed,true);
 await app.get('/api/ai/status').expect(401);
 const manager=await login('quanly');const response=await app.get('/api/ai/status').set('Authorization','Bearer '+manager).expect(200);assert.equal(response.body.data.eligible,false);
});

test('a late minute-throttle cannot downgrade an existing daily block',async()=>{
 await clear();const finish=Promise.withResolvers(),started=Promise.withResolvers();
 const guard=createQuotaGuard();
 const pending=guard.run(async()=>{started.resolve();return finish.promise;});
 await started.promise;
 await pool.query("UPDATE ai_quota SET reason='AI_QUOTA_EXHAUSTED',retryat=now()+interval '1 day'");
 finish.reject(Object.assign(new Error('rate'),{status:429}));
 await assert.rejects(pending,{code:'AI_RATE_LIMITED'});
 assert.equal((await guard.status()).code,'AI_QUOTA_EXHAUSTED');await clear();
});
