import { randomUUID } from 'node:crypto';
import { query } from '../../db.js';
import { AppError } from '../../lib/errors.js';
const messages = {
  AI_QUOTA_EXHAUSTED: 'Hạn mức Gemini trong ngày đã hết. Hãy chờ được cấp lại hoặc nhập tay.',
  AI_CREDITS_EXHAUSTED: 'Hạn mức tín dụng đã hết. AI đang khóa; bạn vẫn có thể nhập tay.',
  AI_RATE_LIMITED: 'AI đang giới hạn lượt gọi. Hãy chờ rồi thử lại hoặc nhập tay.',
  AI_QUOTA_BUSY: 'AI đang xử lý yêu cầu khác. Vui lòng thử lại sau.',
  AI_QUOTA_STORE_UNAVAILABLE: 'Chưa kiểm tra được hạn mức AI. Bạn có thể nhập tay.'
};
export function quotaError(code, retryAt = null) {
  const status = ['AI_RATE_LIMITED','AI_QUOTA_BUSY','AI_QUOTA_EXHAUSTED'].includes(code) ? 429 : 503;
  return Object.assign(new AppError(status,messages[code]), { code, retryAt, manualEntryAllowed:true });
}
export function nextPacificMidnight(now) {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const parts = date => Object.fromEntries(formatter.formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]))
  const today = parts(new Date(now))
  const wall = Date.UTC(today.year, today.month - 1, today.day + 1)
  let guess = wall
  for (let i = 0; i < 3; i++) { const p = parts(new Date(guess)); guess += wall - Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second) }
  return new Date(guess).toISOString()
}

export function classifyQuota(error, now = Date.now()) {
  let body = error?.error ?? error?.response?.data?.error;
  if (!body) { try { const parsed=JSON.parse(error?.message); body=parsed.error ?? parsed; } catch {} }
  const status = Number(error?.status ?? error?.response?.status ?? body?.code);
  const details = body?.details ?? error?.details ?? [];
  const codes = [error?.code,error?.message,body?.status,...(Array.isArray(details) ? details.map(d=>d.reason) : [])];
  if (status === 402 || codes.includes('AI_CREDITS_EXHAUSTED')) return {code:'AI_CREDITS_EXHAUSTED',retryAt:null};
  if (codes.includes('AI_QUOTA_EXHAUSTED') || (status === 429 && /per[_ ]?day|requests_per_day|tokens_per_day/i.test(JSON.stringify(details))))
    return {code:'AI_QUOTA_EXHAUSTED',retryAt:nextPacificMidnight(now)};
  if (status !== 429 && !codes.includes('AI_RATE_LIMITED')) return null;
  const retry = Array.isArray(details) ? details.find(d=>d['@type']?.endsWith('RetryInfo'))?.retryDelay : null;
  const seconds = typeof retry === 'string' && /^\d+(?:\.\d+)?s$/.test(retry) ? Number(retry.slice(0,-1)) : Number(retry?.seconds);
  return {code:'AI_RATE_LIMITED',retryAt:new Date(now + Math.max(60000,(Number.isFinite(seconds)?seconds:0)*1000)).toISOString()};
}
// Each credential fingerprint has a shared row across accounts/workers. Legacy server mode uses gemini.
// Only short SQL statements surround the network call; no held connection or transaction.
export function createQuotaGuard({ db = {query}, now = Date.now, leaseMs = 90000, scope = 'gemini' } = {}) {
  async function status() {
    let row;
    try { row=(await db.query("SELECT * FROM ai_quota WHERE provider=$1",[scope])).rows[0]; }
    catch { throw quotaError('AI_QUOTA_STORE_UNAVAILABLE'); }
    if (!row) throw quotaError('AI_QUOTA_STORE_UNAVAILABLE');
    const blocked = row.reason && (!row.retryat || +new Date(row.retryat)>now());
    const busy = row.leaseuntil && +new Date(row.leaseuntil)>now();
    return {available:!blocked&&!busy,code:blocked?row.reason:busy?'AI_QUOTA_BUSY':null,
      retryAt:blocked?(row.retryat?new Date(row.retryat).toISOString():null):busy?new Date(row.leaseuntil).toISOString():null,manualEntryAllowed:true};
  }
  async function run(operation) {
    const owner=randomUUID();
    let claimed;
    try { claimed=await db.query(`UPDATE ai_quota SET leaseowner=$1, leaseuntil=now()+($2*interval '1 millisecond'), reason=NULL, retryat=NULL, blockedat=NULL
      WHERE provider=$3 AND (reason IS NULL OR retryat<=now()) AND (leaseuntil IS NULL OR leaseuntil<=now()) RETURNING provider`,[owner,leaseMs,scope]); }
    catch { throw quotaError('AI_QUOTA_STORE_UNAVAILABLE'); }
    if (!claimed.rowCount) { const s=await status(); throw quotaError(s.code || 'AI_QUOTA_BUSY',s.retryAt); }
    let value, failure, block;
    try { value=await operation(); } catch (error) { failure=error; block=classifyQuota(error,now()); }
    try {
      if (block) {
        // A late exhausted response must still close admission after lease expiry.
        await db.query(`UPDATE ai_quota SET reason=$1,retryat=$2,blockedat=now(),
          leaseowner=CASE WHEN leaseowner=$3 THEN NULL ELSE leaseowner END,
          leaseuntil=CASE WHEN leaseowner=$3 THEN NULL ELSE leaseuntil END
          WHERE provider=$4 AND (reason IS NULL OR reason<>'AI_CREDITS_EXHAUSTED')
          AND NOT (coalesce(reason,'')='AI_QUOTA_EXHAUSTED' AND $1='AI_RATE_LIMITED')`,[block.code,block.retryAt,owner,scope]);
      } else await db.query("UPDATE ai_quota SET leaseowner=NULL,leaseuntil=NULL WHERE provider=$2 AND leaseowner=$1",[owner,scope]);
    } catch { throw quotaError('AI_QUOTA_STORE_UNAVAILABLE'); }
    if (block) throw quotaError(block.code,block.retryAt);
    if (failure) throw failure;
    return value;
  }
  return {status,run};
}
