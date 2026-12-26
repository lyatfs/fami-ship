import { createHash } from 'node:crypto';
import { withTx } from '../db.js';
import { audit } from './audit.js';
import { invalid, conflict } from './errors.js';

// Sort object keys recursively. Array order is part of the request.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function lockOperation(client, usercode, operation, key) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`idem|${usercode}|${operation}|${key}`]);
}

// Wraps one perform()-style operation: a single transaction, an audit row, and the { data, message } envelope.
// handler({ client, user, body, params, query }) → { data, message, status?, entity?, detail? }
// With { idempotent: true } an optional Idempotency-Key header is claimed inside the same transaction:
// same key + same body replays the stored response, same key + other body is 409.
export function action(name, handler, { idempotent = false, authorize, storedResponse, replay } = {}) {
  return async (req, res) => {
    const key = idempotent ? req.get('idempotency-key') : undefined;
    if (key !== undefined && (!key.trim() || key.length > 128)) throw invalid('Idempotency-Key không hợp lệ (1–128 ký tự).');
    const result = await withTx(async client => {
      if (key !== undefined) {
        await lockOperation(client, req.user.usercode, name, key);
      }
      if (authorize) await authorize(client, req.user);
      let requesthash;
      if (key !== undefined) {
        const original = { params: req.params, body: req.body ?? {} };
        requesthash = digest(canonical(original));
        const { rows } = await client.query('SELECT requesthash, status, response FROM idempotency_keys WHERE usercode = $1 AND operation = $2 AND key = $3',
          [req.user.usercode, name, key]);
        if (rows[0]) {
          if (rows[0].requesthash !== requesthash && rows[0].requesthash !== digest(original)) throw conflict('Mã yêu cầu đã dùng với dữ liệu khác.');
          if (replay) return { status: rows[0].status, body: await replay(client, req.user, rows[0].response) };
          return { replay: rows[0] };
        }
      }
      const out = await handler({ client, user: req.user, body: req.body ?? {}, params: req.params, query: req.query });
      await audit(client, req.user, name, out.entity ?? Object.values(req.params)[0] ?? '', out.detail ?? null);
      const body = { data: out.data ?? null, message: out.message };
      if (key !== undefined) {
        await client.query('INSERT INTO idempotency_keys (usercode, operation, key, requesthash, status, response) VALUES ($1,$2,$3,$4,$5,$6)',
          [req.user.usercode, name, key, requesthash, out.status ?? 200, JSON.stringify(storedResponse ? storedResponse(out) : body)]);
      }
      return { status: out.status ?? 200, body };
    });
    if (result.replay) return res.status(result.replay.status).json(result.replay.response);
    res.status(result.status).json(result.body);
  };
}
