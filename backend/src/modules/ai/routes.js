import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { query } from '../../db.js';
import { canView } from '../../lib/access.js';
import { AppError, invalid } from '../../lib/errors.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { requireActiveShop } from '../shipments/service.js';
import { keyMetadata, saveKey, loadKey, deleteKey, validKey } from './credentials.js';
import { createShipmentReader } from './reader.js';
import { contextSchema, conversationDraft } from './conversation.js';
import { contextSchema as turnSchema } from './turn.js';
import { historySchema } from './dialogue.js';
import { isNetworkFailure, temporaryFailure } from './fallback.js';
import { readWithRules } from './rules.js';
import { buildDraft, draftError, guardedRead, quotaStatus } from './service.js';

const input = z.strictObject({
  text: z.string().trim().min(1).max(1000),
  context: z.union([contextSchema.extend({
    deliveryaddress:z.string().max(1000).optional(), receiverprovincecode:z.string().max(100).optional(),
    receiverdistrictcode:z.string().max(100).optional(),
  }), turnSchema]).optional(),
  history: historySchema.optional(),
});
const db = { query };

function draftLimits({ httpRpm }) {
  return rateLimit({
    windowMs: 60000, limit: httpRpm, keyGenerator: req => 'user:' + req.user.usercode,
    standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'Quá nhiều tin nhắn. Hãy thử lại sau.')),
  });
}

export function aiRoutes(options = {}) {
  const ai = { ...config.ai, ...options };
  const router = securedRouter();
  const personal = ai.provider !== 'fake' && ai.keyMode === 'user';
  const getKey = user => loadKey(user.usercode, ai.encryptionKey, ai.keyVersion, ai.oldKeys);
  const quotaFor = (scope,user) => ({
    run: fn => guardedRead(fn,scope,{...ai,limits:[
      ['user:'+user.usercode,ai.userRpm], ['shop:'+user.shops[0],ai.shopRpm],
    ]}),
    status: () => quotaStatus(scope),
  });
  async function ensureServerQuota() {
    if (!personal && ai.provider === 'openai')
      await query("INSERT INTO ai_quota(provider) VALUES ('openai') ON CONFLICT DO NOTHING");
  }

  async function status(user) {
    const eligible = user.role === 'SHOP' && Boolean(user.shops[0]) && await canView(db, user, 'shipments')
      && (await query("SELECT 1 FROM shops WHERE shopcode=$1 AND cooperationstatus='ACTIVE'", [user.shops[0]])).rowCount > 0;
    const base = { eligible, available: false, retryAt: null, manualEntryAllowed: eligible };
    if (!eligible) return { ...base, code: 'AI_FORBIDDEN' };
    if (!ai.enabled) return { ...base, code: 'AI_DISABLED' };
    if (ai.provider === 'fake') return { ...base, provider: 'fake', available: true, code: null };
    const info = { ...base, provider: ai.provider, keyMode: ai.keyMode };
    try {
      if (!personal) {
        await ensureServerQuota();
        return { ...info, ...await quotaStatus(ai.provider) };
      }
      info.credential = await keyMetadata(user.usercode);
      if (!info.credential.configured) return { ...info, code: 'AI_KEY_REQUIRED' };
      const { scope, provider } = await getKey(user);
      return { ...info, provider, ...await quotaStatus(scope) };
    } catch (err) {
      return { ...info, code: err instanceof AppError ? err.code : 'AI_QUOTA_STORE_UNAVAILABLE' };
    }
  }

  // Checking availability does not contact the model or consume a generation request.
  router.get('/ai/status', async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ data: await status(req.user) });
  });

  const keyAccess = [requirePage('shipments'), async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    await requireActiveShop(db, req.user);
    if (!ai.enabled || !personal) throw new AppError(503, 'Chưa bật khóa AI cá nhân.');
    next();
  }];
  const keyInput = z.strictObject({ provider: z.enum(['gemini','openai']), apiKey: z.string().trim().min(20).max(256).regex(/^[A-Za-z0-9_.-]+$/) });
  router.put('/ai/credential', ...keyAccess, async (req, res) => {
    const parsed = keyInput.safeParse(req.body);
    if (!parsed.success || !validKey(parsed.data.provider, parsed.data.apiKey)) throw invalid('Kiểm tra lại nhà cung cấp và định dạng khóa AI.');
    res.json({ data: await saveKey(req.user.usercode, parsed.data.apiKey, ai.encryptionKey, parsed.data.provider, ai.keyVersion) });
  });
  router.delete('/ai/credential', ...keyAccess, async (req, res) => {
    res.json({ data: await deleteKey(req.user.usercode) });
  });

  router.post('/ai/shipment-draft', requirePage('shipments'), async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    await requireActiveShop(db, req.user);
    if (!ai.enabled) throw new AppError(503, 'Trợ lý đang tắt. Bạn có thể nhập tay.');
    const parsed = input.safeParse(req.body);
    if (!parsed.success) throw invalid('Kiểm tra thông tin bản nháp và tin nhắn từ 1 đến 1.000 ký tự.');
    const text = parsed.data.text.normalize('NFC');
    const context = parsed.data.context ?? {};
    req.historyIgnored = parsed.data.history !== undefined;
    // Older clients wrap the draft in {fields, pending, goodsPrice}. Only the
    // current form and the last question are needed. Never forward chat history.
    if (context?.fields) {
      const fields = contextSchema.strip().safeParse(context.fields);
      if (!fields.success) throw invalid('Kiểm tra lại giá trị các ô trong bản nháp.');
      req.body = { text, context: fields.data, turn: { pending: context.pending, goodsPrice: context.goodsPrice, retryField: context.retryField } };
    } else req.body = { text, context:contextSchema.strip().parse(context) };
    next();
  }, draftLimits(ai), async (req, res) => {
    const saved = personal ? await getKey(req.user) : null;
    const quota = quotaFor(saved?.scope ?? ai.provider, req.user);
    const reader = ai.readShipment || createShipmentReader({
      ai: saved ? { ...ai, apiKey: saved.apiKey, provider: saved.provider } : ai,
      quotaGuard: quota,
    });
    const disconnect = new AbortController();
    const deadline = AbortSignal.timeout(ai.timeoutMs);
    const signal = AbortSignal.any([disconnect.signal, deadline]);
    const cancel = () => disconnect.abort();
    res.once('close', cancel);
    if (res.destroyed) return;
    const read = async () => {
      signal.throwIfAborted();
      const aborted = new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      return Promise.race([reader(req.body.text, signal, saved?.apiKey), aborted]);
    };
    try {
      const extract = async () => {
        try {
          await ensureServerQuota();
          const result = ai.provider !== 'fake' && ai.readShipment
            ? await quota.run(read) : await read();
          return buildDraft(result);
        } catch (err) {
          if (disconnect.signal.aborted || ai.provider === 'fake' ||
              !(isNetworkFailure(err) || (ai.fallbackOnServerError && (deadline.aborted || temporaryFailure(err))))) throw err;
          const fallback = await buildDraft(await readWithRules(req.body.text));
          if (fallback.status === 'UNSUPPORTED') throw err;
          return fallback;
        }
      };
      const data = await conversationDraft(db, req.body, extract, ai.provider === 'fake');
      if (req.historyIgnored) data.issues.push({field:null,code:'HISTORY_IGNORED',message:'Lịch sử cũ không được dùng để điền đơn.'});
      if (req.body.turn && data.status === 'DRAFT') data.context = { fields: data.fields, ...data.turn };
      if (!res.destroyed) res.json({ data });
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (!res.destroyed) res.json({ data: draftError(err, res, deadline.aborted) });
    } finally {
      res.off('close', cancel);
    }
  });
  async function features(user) {
    const aiShipment = ai.enabled && (await status(user)).available;
    return { aiShipment, aiShipmentDemo: aiShipment && ai.provider === 'fake' };
  }
  return { router, features };
}
