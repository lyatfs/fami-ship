import { z } from 'zod';
import { query, withTx } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { activeAreas } from '../shipments/areas.js';
import { resolveArea } from './areas.js';
import { classify, quotaError } from './quota.js';

const text = z.string().trim().min(1).max(1000);
const cm = z.int().positive().max(99999999);
export const fieldsSchema = z.strictObject({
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
  const block = classify(err, Date.now());
  if (block && block.code !== 'AI_RATE_LIMITED') return block;
  // Explicit provider blocks without a reset time require an operator reset.
  const reasons = [err.code, err.message];
  try {
    const { status, details = [] } = JSON.parse(err.message).error;
    reasons.push(status, ...details.map(d => d.reason));
  } catch { /* No SDK error body. */ }
  const code = reasons.find(r => ['AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED'].includes(r));
  return code ? { code, retryAt: null } : block;
}

export async function quotaStatus(scope = 'gemini') {
  const { rows: [state] } = await query("SELECT reason, retryat, retryat<=now() AS expired FROM ai_quota WHERE provider=$1", [scope]);
  if (!state) return { available: false, code: 'AI_QUOTA_STORE_UNAVAILABLE', retryAt: null };
  if (state.expired || (!state.reason && !state.retryat)) return { available: true, code: null, retryAt: null };
  return { available: false, code: state.reason ?? 'AI_RATE_LIMITED', retryAt: state.retryat?.toISOString() ?? null };
}

export async function guardedRead(read, scope = 'gemini') {
  // One Gemini call per key at a time across server processes. Never queue behind a slow request.
  const result = await withTx(async client => {
    const { rows: [state] } = await client.query("SELECT reason, retryat, retryat<=now() AS expired FROM ai_quota WHERE provider=$1 FOR UPDATE SKIP LOCKED", [scope]);
    if (!state) throw quotaError('AI_QUOTA_BUSY');
    if (state.expired) {
      await client.query("UPDATE ai_quota SET reason=NULL, blockedat=NULL, retryat=NULL WHERE provider=$1", [scope]);
    } else if (state.reason || state.retryat) {
      throw quotaError(state.reason ?? 'AI_RATE_LIMITED', state.retryat?.toISOString());
    }
    try {
      return { value: await read() };
    } catch (err) {
      const block = providerBlock(err);
      if (!block) throw err;
      const reason = block.code;
      await client.query("UPDATE ai_quota SET reason=$1, blockedat=now(), retryat=$2 WHERE provider=$3", [reason, block.retryAt, scope]);
      return { block };
    }
  });
  // Commit the block before signalling the error.
  if (result.block) throw quotaError(result.block.code, result.block.retryAt);
  return result.value;
}

export function draftError(err, res, timedOut) {
  const code = err.code || err.message;
  if ([400,401,403,404].includes(Number(err.status))) {
    throw Object.assign(new AppError(422, 'Nhà cung cấp AI từ chối yêu cầu. Kiểm tra API key, quyền truy cập và model; bạn có thể thay khóa trong chatbot.'), {code:'AI_PROVIDER_REJECTED',manualEntryAllowed:true});
  }
  if (timedOut || err.name === 'TimeoutError' || code === 'AI_TIMEOUT' || err.status === 504) {
    throw new AppError(504, 'Chưa đọc được câu nhập. Bạn có thể nhập tay hoặc thử lại.');
  }
  if (['INVALID_PHONE_REF', 'CHECK_PHONE_MANUALLY'].includes(code)) {
    return unsupported('Hãy nhập tay số điện thoại người nhận và thông tin đơn.', 'INVALID_PHONE');
  }
  if (['AI_INVALID_OUTPUT', 'UNSUPPORTED_FRAGMENT', 'AI_NO_USABLE_OUTPUT'].includes(code)) {
    throw new AppError(502, 'Kết quả đọc không hợp lệ. Hãy nhập tay.');
  }
  if (err.retryAt) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((Date.parse(err.retryAt) - Date.now()) / 1000))));
    throw new AppError(429, 'Đã hết lượt AI tạm thời. Bạn có thể nhập tay hoặc thử lại sau.');
  }
  if (['AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED'].includes(code)) {
    throw new AppError(503, 'Trợ lý AI tạm khóa do hết hạn mức. Hãy nhập tay.');
  }
  if (code === 'AI_RATE_LIMITED' || code === 'AI_QUOTA_BUSY' || err.status === 429) {
    res.set('Retry-After', code === 'AI_QUOTA_BUSY' ? '1' : '60');
    throw new AppError(429, 'Vui lòng chờ và thử lại hoặc nhập tay.');
  }
  throw new AppError(503, 'Trợ lý chưa sẵn sàng. Bạn có thể nhập tay.');
}
