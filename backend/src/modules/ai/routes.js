import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config.js';
import { query } from '../../db.js';
import { canView } from '../../lib/access.js';
import { AppError, invalid } from '../../lib/errors.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { requireActiveShop } from '../shipments/service.js';
import { keyMetadata, saveKey, loadKey, deleteKey } from './credentials.js';
import { createShipmentReader } from './reader.js';
import { contextSchema, conversationDraft } from './conversation.js';
import { buildDraft, draftError, guardedRead, quotaStatus } from './service.js';

const input = z.strictObject({ text: z.string().trim().min(1).max(1000), context: contextSchema.optional() });
const db = { query };

function draftLimits({ userRpm, shopRpm }) {
  const limiter = (limit, keyGenerator) => rateLimit({
    windowMs: 60000, limit, keyGenerator, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'Đã hết lượt đọc câu trong phút này. Hãy nhập tay hoặc thử lại sau.')),
  });
  return [limiter(userRpm, req => 'user:' + req.user.usercode), limiter(shopRpm, req => 'shop:' + req.user.shops[0])];
}

export function aiRoutes(options = {}) {
  const ai = { ...config.ai, ...options };
  const router = securedRouter();
  const personal = ai.provider === 'gemini' && ai.keyMode === 'user';
  const readShipment = ai.enabled && !personal && (ai.readShipment || createShipmentReader({ ai, quotaGuard: { run: guardedRead, status: quotaStatus } }));

  async function status(user) {
    const eligible = user.role === 'SHOP' && Boolean(user.shops[0]) && await canView(db, user, 'shipments')
      && (await query("SELECT 1 FROM shops WHERE shopcode=$1 AND cooperationstatus='ACTIVE'", [user.shops[0]])).rowCount > 0;
    const base = { eligible, available: false, retryAt: null, manualEntryAllowed: eligible };
    if (!eligible) return { ...base, code: 'AI_FORBIDDEN' };
    if (!ai.enabled) return { ...base, code: 'AI_DISABLED' };
    if (ai.provider === 'fake') return { ...base, provider: 'fake', available: true, code: null };
    const info = { ...base, provider: 'gemini', keyMode: ai.keyMode };
    try {
      if (!personal) return { ...info, ...await quotaStatus() };
      info.credential = await keyMetadata(user.usercode);
      if (!info.credential.configured) return { ...info, code: 'AI_KEY_REQUIRED' };
      const { scope } = await loadKey(user.usercode, ai.encryptionKey);
      return { ...info, ...await quotaStatus(scope) };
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
    if (!ai.enabled || !personal) throw new AppError(503, 'Chưa bật khóa Gemini cá nhân.');
    next();
  }];
  const keyInput = z.strictObject({ apiKey: z.string().trim().min(20).max(256).regex(/^[A-Za-z0-9_.-]+$/) });
  router.put('/ai/credential', ...keyAccess, async (req, res) => {
    const parsed = keyInput.safeParse(req.body);
    if (!parsed.success) throw invalid('Kiểm tra lại khóa Gemini.');
    res.json({ data: await saveKey(req.user.usercode, parsed.data.apiKey, ai.encryptionKey) });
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
    req.body = parsed.data;
    next();
  }, ...draftLimits(ai), async (req, res) => {
    const saved = personal ? await loadKey(req.user.usercode, ai.encryptionKey) : null;
    const reader = readShipment || ai.readShipment || createShipmentReader({
      ai: { ...ai, apiKey: saved.apiKey },
      quotaGuard: { run: fn => guardedRead(fn, saved.scope), status: () => quotaStatus(saved.scope) },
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
      const extract = async () => buildDraft(ai.provider === 'gemini' && ai.readShipment ? await guardedRead(read, saved?.scope) : await read());
      const data = req.body.context
        ? await conversationDraft(db, req.body, extract, ai.provider === 'fake')
        : await extract();
      if (!res.destroyed) res.json({ data });
    } catch (err) {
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
