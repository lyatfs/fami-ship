import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config.js';
import { query } from '../../db.js';
import { unauthorized } from '../../lib/errors.js';
import { loadUserProfile } from '../../lib/users.js';
import { viewablePages } from '../../lib/access.js';
import { requirePassword } from '../../lib/password.js';
import { conflict } from '../../lib/errors.js';

const BAD_LOGIN = 'Tên đăng nhập hoặc mật khẩu không đúng.';

export async function profileWithPermissions(db, usercode) {
  const user = await loadUserProfile(db, usercode);
  return { ...user, permissions: await viewablePages(db, user) };
}

export async function login(username, password) {
  const { rows } = await query('SELECT usercode, passwordhash, accountstatus FROM users WHERE username = $1', [String(username ?? '')]);
  const row = rows[0];
  const ok = row && (await bcrypt.compare(String(password ?? ''), row.passwordhash));
  if (!ok || row.accountstatus !== 'ACTIVE') throw unauthorized(BAD_LOGIN);
  const sessionid = randomUUID();
  const token = jwt.sign({ sub: row.usercode, sid: sessionid }, config.jwtSecret, { expiresIn: config.jwtTtl });
  const { exp } = jwt.decode(token);
  const expiresAt = new Date(exp * 1000).toISOString();
  await query('INSERT INTO sessions (sessionid, usercode, expiresat) VALUES ($1,$2,$3)', [sessionid, row.usercode, expiresAt]);
  return { token, expiresAt, user: await profileWithPermissions({ query }, row.usercode) };
}

export async function logout(sessionid) {
  await query('UPDATE sessions SET revokedat = coalesce(revokedat, now()) WHERE sessionid = $1', [sessionid]);
}

// Validates a bearer token against the session table and the account's current status.
export async function resolveSession(token) {
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized();
  }
  const { rows } = await query(`SELECT s.sessionid FROM sessions s JOIN users u ON u.usercode = s.usercode
    WHERE s.sessionid = $1 AND s.usercode = $2 AND s.revokedat IS NULL AND s.expiresat > now() AND u.accountstatus = 'ACTIVE'`, [payload.sid, payload.sub]);
  if (!rows[0]) throw unauthorized();
  return { sessionid: payload.sid, user: await loadUserProfile({ query }, payload.sub) };
}

export async function revokeUserSessions(db, usercode) {
  await db.query('UPDATE sessions SET revokedat = now() WHERE usercode = $1 AND revokedat IS NULL', [usercode]);
}

export async function changePassword({ client, user, body }) {
  const { rows } = await client.query('SELECT passwordhash FROM users WHERE usercode = $1 FOR UPDATE', [user.usercode]);
  if (!await bcrypt.compare(String(body.currentPassword ?? ''), rows[0].passwordhash)) throw conflict('Mật khẩu hiện tại không đúng.');
  const password = requirePassword(body.newPassword);
  await client.query('UPDATE users SET passwordhash = $2 WHERE usercode = $1', [user.usercode, await bcrypt.hash(password, 12)]);
  await revokeUserSessions(client, user.usercode);
  return { data: null, entity: user.usercode, message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' };
}
