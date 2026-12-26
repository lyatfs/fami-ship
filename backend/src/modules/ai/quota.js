import { mkdir, readFile, writeFile, rename, unlink, open, access, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
const messages = {
  AI_QUOTA_EXHAUSTED: 'Hạn mức AI trong ngày đã hết. Hãy chờ được cấp lại hoặc nhập tay.',
  AI_CREDITS_EXHAUSTED: 'Hạn mức tín dụng đã hết. AI đang khóa; bạn vẫn có thể nhập tay.',
  AI_RATE_LIMITED: 'AI đang giới hạn lượt gọi. Hãy chờ rồi thử lại hoặc nhập tay.',
  AI_QUOTA_BUSY: 'AI đang xử lý yêu cầu khác. Vui lòng thử lại sau.',
  AI_QUOTA_STORE_UNAVAILABLE: 'Chưa kiểm tra được hạn mức AI. Bạn có thể nhập tay.'
}
export function quotaError(code, retryAt = null) {
  return Object.assign(new Error(messages[code]), { code, userMessage: messages[code], retryAt })
}
export function quotaHttpResponse(error) {
  if (!messages[error?.code]) return null
  return { status: ['AI_RATE_LIMITED','AI_QUOTA_BUSY','AI_QUOTA_EXHAUSTED'].includes(error.code) ? 429 : 503,
    body: { error: { code: error.code, message: messages[error.code], retryAt: error.retryAt ?? null, manualEntryAllowed: true } } }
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
export { classify as classifyQuota }
export function classify(error, now = Date.now(), provider = 'gemini') {
  let body = error?.error ?? error?.response?.data?.error
  if (!body) { try { const parsed = JSON.parse(error?.message); body = parsed.error ?? parsed } catch {} }
  const status = Number(error?.status ?? error?.response?.status ?? body?.code ?? error?.code)
  const hint = error?.retryAfter ?? error?.response?.headers?.get?.('retry-after') ?? error?.response?.headers?.['retry-after'];
  const reset = /^\d+$/.test(hint) ? now + Number(hint)*1000 : Date.parse(hint);
  const retryAt = reset > now && Number.isFinite(new Date(reset).getTime()) ? new Date(reset).toISOString() : null;
  if (status === 402 || error?.code === 'AI_CREDITS_EXHAUSTED')
    return { code: 'AI_CREDITS_EXHAUSTED', retryAt: retryAt ?? new Date(now + 900_000).toISOString() }
  if (status !== 429) return null
  const details = JSON.stringify(body?.details ?? error?.details ?? [])
  const daily = /(?:PerDay|requests_per_day|tokens_per_day)/i.test(details)
  return { code: daily ? 'AI_QUOTA_EXHAUSTED' : 'AI_RATE_LIMITED', retryAt: retryAt ?? (daily && provider === 'gemini' ? nextPacificMidnight(now) : new Date(now + 60_000).toISOString()) }
}
// Single host, local persistent disk. Every worker/project caller must use the same path.
// A crash leaves the lock in place: fail closed until an operator checks and removes it.
export function createQuotaGuard({ path, now = Date.now } = {}) {
  if (!path) throw new Error('AI_QUOTA_STATE_PATH_REQUIRED')
  const statePath = resolve(path)
  async function load() {
    try {
      const value = JSON.parse(await readFile(statePath, 'utf8'))
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'block') || Object.keys(value).some(key => !['version','block'].includes(key)) || (value.block !== null && (typeof value.block !== 'object' || Array.isArray(value.block) || !Object.hasOwn(value.block, 'retryAt') || Object.keys(value.block).some(key => !['code','retryAt'].includes(key)) || (value.block.code === 'AI_CREDITS_EXHAUSTED' && value.block.retryAt !== null && !/^\d{4}-\d{2}-\d{2}T/.test(value.block.retryAt)))) || value.version !== 1 || (value.block && (!['AI_CREDITS_EXHAUSTED','AI_QUOTA_EXHAUSTED','AI_RATE_LIMITED'].includes(value.block.code) ||
        ((value.block.code !== 'AI_CREDITS_EXHAUSTED' || value.block.retryAt !== null) && !Number.isFinite(Date.parse(value.block.retryAt)))))) throw new Error('INVALID_STATE')
      if (value.block?.code === 'AI_CREDITS_EXHAUSTED' && value.block.retryAt === null) {
        const { mtimeMs } = await stat(statePath)
        value.block.retryAt = new Date(mtimeMs + 900_000).toISOString()
      }
      return value.block && (!value.block.retryAt || Date.parse(value.block.retryAt) > now()) ? value.block : null
    } catch (error) { if (error.code === 'ENOENT') return null; throw quotaError('AI_QUOTA_STORE_UNAVAILABLE') }
  }
  async function save(block) {
    const temp = statePath + '.tmp'
    await writeFile(temp, JSON.stringify({ version: 1, block }), { mode: 0o600 })
    await rename(temp, statePath)
  }
  async function run(operation) {
    let lock
    try { await mkdir(dirname(statePath), { recursive: true }); lock = await open(statePath + '.lock', 'wx', 0o600) }
    catch (error) { throw quotaError(error.code === 'EEXIST' ? 'AI_QUOTA_BUSY' : 'AI_QUOTA_STORE_UNAVAILABLE') }
    try {
      const block = await load()
      if (block) throw quotaError(block.code, block.retryAt)
      // Confirm durable storage works before contacting Google.
      try { await save(null) } catch { throw quotaError('AI_QUOTA_STORE_UNAVAILABLE') }
      try { return await operation() }
      catch (error) {
        const block = classify(error, now())
        if (!block) throw error
        try { await save(block) } catch {
          // Retain the lock to prevent calls after a failed persistence operation.
          await lock.close(); lock = null
          throw quotaError('AI_QUOTA_STORE_UNAVAILABLE')
        }
        throw quotaError(block.code, block.retryAt)
      }
    } finally { if (lock) { await lock.close(); await unlink(statePath + '.lock') } }
  }
  async function status() {
    try { await access(statePath + '.lock'); return { available: false, code: 'AI_QUOTA_BUSY', retryAt: null, manualEntryAllowed: true } }
    catch (error) { if (error.code !== 'ENOENT') throw quotaError('AI_QUOTA_STORE_UNAVAILABLE') }
    const block = await load()
    return { available: !block, code: block?.code ?? null, retryAt: block?.retryAt ?? null, manualEntryAllowed: true }
  }
  return { run, status }
}
