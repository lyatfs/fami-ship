import bcrypt from 'bcryptjs';
import { ROLES, PAGE_ACCESS, pagePermission, requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { loadUserProfile } from '../../lib/users.js';
import { text } from '../../lib/list.js';
import { revokeUserSessions } from '../auth/service.js';
import { requirePassword } from '../../lib/password.js';

const SCOPE_TABLES = {
  shops: { table: 'user_shops', column: 'shopcode', source: 'SELECT shopcode AS code FROM shops' },
  facilities: { table: 'user_facilities', column: 'facilitycode', source: 'SELECT facilitycode AS code FROM facilities' },
  areas: { table: 'user_service_areas', column: 'serviceareacode', source: 'SELECT serviceareacode AS code FROM service_areas' },
};

const list = v => (Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => String(x).trim()).filter(Boolean);

function selectedRoles(body, existing = []) {
  // Legacy clients send one role. Never silently discard other assignments.
  if (body.roles === undefined && existing.length > 1) {
    if (existing.includes(body.role)) return existing;
    throw invalid('Chọn đầy đủ các vai trò muốn giữ cho tài khoản này.');
  }
  const roles = body.roles === undefined ? [body.role] : body.roles;
  if (!Array.isArray(roles) || !roles.length || roles.some(role => !ROLES.includes(role)))
    throw invalid('Chọn ít nhất một vai trò hợp lệ.');
  return [...new Set(roles)];
}

async function grantRoles(client, usercode, roles) {
  await client.query(`INSERT INTO user_roles (usercode, rolecode)
    SELECT $1, unnest($2::varchar[]) ON CONFLICT DO NOTHING`, [usercode, roles]);
}

async function lockUser(client, usercode) {
  const { rows } = await client.query('SELECT usercode FROM users WHERE usercode = $1 FOR UPDATE', [usercode]);
  if (!rows[0]) throw notFound('Người dùng không tồn tại.');
  return loadUserProfile(client, usercode);
}

export async function createUser({ client, user, body }) {
  requireRole(user, ['ADMIN']);
  const username = text(body.username);
  const fullname = text(body.fullname);
  if (!username || !fullname) throw invalid('Cần tên đăng nhập và họ tên.');
  const roles = selectedRoles(body);
  const password = requirePassword(body.password);
  if ((await client.query('SELECT 1 FROM users WHERE username = $1', [username])).rowCount) throw conflict('Tên đăng nhập đã tồn tại.');
  const usercode = await nextCode(client, 'users', 'usercode', 'U');
  const passwordhash = await bcrypt.hash(password, 12);
  await client.query(`INSERT INTO users (usercode, username, fullname, passwordhash, phonenumber, accountstatus) VALUES ($1,$2,$3,$4,$5,'ACTIVE')`,
    [usercode, username, fullname, passwordhash, text(body.phonenumber) || null]);
  await grantRoles(client, usercode, roles);
  const created = await loadUserProfile(client, usercode);
  return { status: 201, data: created, entity: usercode, detail: { after: created }, message: 'Đã tạo tài khoản.' };
}

export async function resetPassword({ client, user, params, body }) {
  requireRole(user, ['ADMIN']);
  const target = await lockUser(client, params.usercode);
  const password = requirePassword(body.password);
  await client.query('UPDATE users SET passwordhash = $2 WHERE usercode = $1', [target.usercode, await bcrypt.hash(password, 12)]);
  await revokeUserSessions(client, target.usercode);
  return { data: { usercode: target.usercode }, entity: target.usercode, message: 'Đã đặt lại mật khẩu và thu hồi các phiên đăng nhập.' };
}

export async function toggleUser({ client, user, params }) {
  requireRole(user, ['ADMIN']);
  const row = await lockUser(client, params.usercode);
  if (row.usercode === user.usercode) throw conflict('Không thể tự khóa tài khoản đang sử dụng.');
  const next = row.accountstatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  await client.query('UPDATE users SET accountstatus = $2 WHERE usercode = $1', [row.usercode, next]);
  if (next === 'INACTIVE') await revokeUserSessions(client, row.usercode);
  return { data: { ...row, accountstatus: next }, entity: row.usercode, detail: { before: row.accountstatus, after: next }, message: 'Đã cập nhật trạng thái tài khoản.' };
}

export async function changeRole({ client, user, params, body }) {
  requireRole(user, ['ADMIN']);
  const row = await lockUser(client, params.usercode);
  if (row.usercode === user.usercode) throw conflict('Không thể tự đổi vai trò.');
  const roles = selectedRoles(body, row.roles);
  if (roles.length === row.roles.length && roles.every(role => row.roles.includes(role)))
    return { data: row, entity: row.usercode, message: 'Vai trò không thay đổi.' };
  await grantRoles(client, row.usercode, roles);
  await client.query('DELETE FROM user_roles WHERE usercode=$1 AND NOT (rolecode=ANY($2::varchar[]))', [row.usercode, roles]);
  await revokeUserSessions(client, row.usercode);
  return { data: await loadUserProfile(client, row.usercode), entity: row.usercode, detail: { before: row.roles, after: roles }, message: 'Đã cập nhật vai trò.' };
}

export async function setScope({ client, user, params, body }) {
  requireRole(user, ['ADMIN']);
  const row = await lockUser(client, params.usercode);
  const spec = SCOPE_TABLES[body.field];
  if (!spec) throw invalid('Loại phạm vi không hợp lệ.');
  const values = [...new Set(list(body.values))];
  const allowed = new Set((await client.query(spec.source)).rows.map(r => r.code));
  if (values.some(v => !allowed.has(v))) throw invalid('Có mã phạm vi không hợp lệ.');
  await client.query(`DELETE FROM ${spec.table} WHERE usercode = $1`, [row.usercode]);
  for (const v of values) await client.query(`INSERT INTO ${spec.table} (usercode, ${spec.column}) VALUES ($1,$2)`, [row.usercode, v]);
  await revokeUserSessions(client, row.usercode);
  const after = await loadUserProfile(client, row.usercode);
  return { data: after, entity: row.usercode, detail: { field: body.field, before: row[body.field], after: after[body.field] }, message: 'Đã cập nhật phạm vi demo.' };
}

export async function setPermission({ client, user, params, body }) {
  requireRole(user, ['ADMIN']);
  const role = params.role;
  if (!ROLES.includes(role) || !PAGE_ACCESS[body.page]) throw invalid('Vai trò hoặc phân hệ không hợp lệ.');
  if (!PAGE_ACCESS[body.page].includes(role)) throw invalid('Không thể cấp quyền ngoài ma trận demo khi chưa có quy tắc Backend.');
  const allowed = body.allowed === true || body.allowed === 'true';
  const code = pagePermission(body.page);
  if (allowed) await client.query('INSERT INTO role_permissions (rolecode, permissioncode) VALUES ($1,$2) ON CONFLICT DO NOTHING', [role, code]);
  else await client.query('DELETE FROM role_permissions WHERE rolecode = $1 AND permissioncode = $2', [role, code]);
  return { data: { role, page: body.page, allowed }, entity: role, detail: { page: body.page, allowed }, message: 'Đã cập nhật ma trận xem phân hệ.' };
}
