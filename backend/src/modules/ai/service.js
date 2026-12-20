import { z } from 'zod';
import { query, withTx } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { activeAreas } from '../shipments/areas.js';
import { resolveArea } from './areas.js';

const text = z.string().trim().min(1).max(1000);
const cm = z.int().positive().max(99999999);
const fieldsSchema = z.strictObject({
  receivername: text, receiverphone: z.string().regex(/^0\d{9}$/), receiveraddress: text, parceldescription: text,
  weight: z.number().positive().max(99999999.99).multipleOf(0.01), length: cm, width: cm, height: cm,
  codamount: z.int().nonnegative(), declaredvalue: z.int().nonnegative(), shippingfeepayer: z.enum(['SHOP', 'RECEIVER']),
}).partial();
const readerDraft = z.strictObject({
  status: z.literal('DRAFT'), fields: fieldsSchema, provinceText: text.nullish(), districtText: text.nullish(),
  issues: z.array(z.strictObject({ field: text.nullable(), code: text, message: text })),
});

function unsupported(message, code = 'UNSUPPORTED') {
  return { version: 1, status: code === 'MULTIPLE_SHIPMENTS' ? 'SPLIT_REQUIRED' : 'UNSUPPORTED',
    fields: {}, issues: [{ field: null, code, message }] };
}

export async function buildDraft(result) {
  if (result?.status === 'SPLIT_REQUIRED') return unsupported('Hãy nhập từng đơn, mỗi lần một người nhận và một kiện.', 'MULTIPLE_SHIPMENTS');
  if (result?.status === 'UNSUPPORTED') return unsupported('Chỉ hỗ trợ điền thông tin cho một vận đơn. Bạn có thể nhập tay.');
  const parsed = readerDraft.safeParse(result);
  if (!parsed.success) throw new Error('AI_INVALID_OUTPUT');
  const { fields, issues } = parsed.data;
  if (fields.receiveraddress) fields.deliveryaddress = fields.receiveraddress;
  const draft = { version: 1, status: 'DRAFT', fields, issues };
  if (result.provinceText) {
    const area = resolveArea(result.provinceText, result.districtText, await activeAreas({ query }, 'DELIVERY'));
    Object.assign(fields, area.fields);
    issues.push(...area.issues);
    if (area.districtChoices) draft.districtChoices = area.districtChoices;
  } else if (result.districtText) {
    issues.push({ field: 'receiverprovincecode', code: 'AREA_REQUIRED', message: 'Chọn tỉnh trước khi xác nhận khu vực.' });
  }
  if (!Object.keys(fields).length) return unsupported('Chưa có thông tin đủ rõ. Hãy nhập lại hoặc điền tay.');
  return draft;
}

function providerBlock(err) {
  const code = err.code || err.message;
  if (['AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED'].includes(code)) return code;
  // Generic throttling does not mean a daily quota was exhausted.
  try {
    const { status, details = [] } = JSON.parse(err.message).error;
    for (const reason of [status, ...details.map(d => d.reason)]) {
      if (['AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED'].includes(reason)) return reason;
    }
    if (err.status === 429 && details.some(d => d.violations?.some(v => /PerDay/i.test(v.quotaId)))) return 'AI_QUOTA_EXHAUSTED';
  } catch { /* No explicit daily quota signal. */ }
}

export async function quotaAvailable() {
  return (await query("SELECT 1 FROM ai_quota WHERE provider='gemini' AND reason IS NULL")).rowCount > 0;
}

export async function guardedRead(read) {
  // One Gemini call at a time across server processes. Never queue behind a slow request.
  const result = await withTx(async client => {
    const { rows } = await client.query("SELECT reason FROM ai_quota WHERE provider='gemini' FOR UPDATE SKIP LOCKED");
    if (!rows[0]) throw new Error('AI_RATE_LIMITED');
    if (rows[0].reason) throw new Error(rows[0].reason);
    try {
      return { value: await read() };
    } catch (err) {
      const reason = providerBlock(err);
      if (!reason) throw err;
      await client.query("UPDATE ai_quota SET reason=$1, blockedat=now() WHERE provider='gemini'", [reason]);
      return { reason };
    }
  });
  // Commit the block before signalling the error.
  if (result.reason) throw new Error(result.reason);
  return result.value;
}

export function draftError(err, res, timedOut) {
  const code = err.code || err.message;
  if (timedOut || err.name === 'TimeoutError' || code === 'AI_TIMEOUT' || err.status === 504) {
    throw new AppError(504, 'Chưa đọc được câu nhập. Bạn có thể nhập tay hoặc thử lại.');
  }
  if (['INVALID_PHONE_REF', 'CHECK_PHONE_MANUALLY'].includes(code)) {
    return unsupported('Hãy nhập tay số điện thoại người nhận và thông tin đơn.', 'INVALID_PHONE');
  }
  if (['AI_INVALID_OUTPUT', 'UNSUPPORTED_FRAGMENT', 'AI_NO_USABLE_OUTPUT'].includes(code)) {
    throw new AppError(502, 'Kết quả đọc không hợp lệ. Hãy nhập tay.');
  }
  if (['AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED'].includes(code)) {
    throw new AppError(503, 'Trợ lý AI tạm khóa do hết hạn mức. Hãy nhập tay.');
  }
  if (code === 'AI_RATE_LIMITED' || err.status === 429) {
    res.set('Retry-After', '60');
    throw new AppError(429, 'Vui lòng chờ và thử lại hoặc nhập tay.');
  }
  throw new AppError(503, 'Trợ lý chưa sẵn sàng. Bạn có thể nhập tay.');
}
