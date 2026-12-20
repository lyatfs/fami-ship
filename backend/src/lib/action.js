import { createHash } from 'node:crypto';
import { withTx } from '../db.js';
import { audit } from './audit.js';
import { invalid, conflict } from './errors.js';

// Wraps one perform()-style operation: a single transaction, an audit row, and the { data, message } envelope.
// handler({ client, user, body, params, query }) → { data, message, status?, entity?, detail? }
// With { idempotent: true } an optional Idempotency-Key header is claimed inside the same transaction:
// same key + same body replays the stored response, same key + other body is 409.
export function action(name, handler, { idempotent = false, authorize, replay, storedResponse } = {}) {
  return async (req, res) => {
    if (idempotent) res.set('Cache-Control','no-store');
    const key = idempotent ? req.get('idempotency-key') : undefined;
    if (key !== undefined && (!key.trim() || key.length > 128)) throw invalid('Idempotency-Key không hợp lệ (1–128 ký tự).');
    const result = await withTx(async client => {
      if (authorize) await authorize(client,req.user);
      let requesthash;
      if (key !== undefined) {
        requesthash = createHash('sha256').update(JSON.stringify({ params: req.params, body: req.body ?? {} })).digest('hex');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`idem|${req.user.usercode}|${name}|${key}`]);
        const { rows } = await client.query('SELECT requesthash, status, response FROM idempotency_keys WHERE usercode = $1 AND operation = $2 AND key = $3',
          [req.user.usercode, name, key]);
        if (rows[0]) {
          if (rows[0].requesthash !== requesthash) throw conflict('Mã yêu cầu đã dùng với dữ liệu khác.');
          return { replay: {...rows[0],response:replay ? await replay({client,user:req.user,response:rows[0].response}) : rows[0].response} };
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
