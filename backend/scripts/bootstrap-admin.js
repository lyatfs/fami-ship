import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';
import { migrate } from './migrate.js';
import { SHOPS, FACILITIES, ROUTES, VEHICLES, ROLE_NAMES } from '../seed/demo-data.js';
import { SERVICE_AREAS } from '../seed/seed.js';
import { STATUS_CATALOG, STATUS_TRANSITIONS } from '../seed/statuses.js';
import { PAGE_ACCESS, PAGE_TITLES, pagePermission } from '../src/lib/access.js';
import { requirePassword } from '../src/lib/password.js';

async function insert(client, table, row) {
  const columns = Object.keys(row);
  const values = Object.values(row);
  const marks = columns.map((_, i) => `$${i + 1}`).join(', ');
  await client.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${marks}) ON CONFLICT DO NOTHING`, values);
}

export async function bootstrapAdmin(client, { username = 'admin', fullname = 'Quản trị viên', password } = {}) {
  if (!/^[a-zA-Z0-9._-]{3,64}$/.test(username)) throw new Error('ADMIN_USERNAME phải dài 3–64 ký tự và chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch nối.');
  const initialPassword = requirePassword(password || randomBytes(24).toString('base64url'));
  await migrate(client);
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(8152401)');
    if ((await client.query('SELECT 1 FROM users LIMIT 1')).rowCount) {
      throw new Error('Cơ sở dữ liệu đã có tài khoản. Lệnh khởi tạo chỉ dùng cho cơ sở dữ liệu chưa có người dùng.');
    }
    for (const row of SHOPS) await insert(client, 'shops', row);
    for (const row of FACILITIES) await insert(client, 'facilities', row);
    for (const row of SERVICE_AREAS) await insert(client, 'service_areas', row);
    for (const row of ROUTES) await insert(client, 'routes', row);
    for (const row of VEHICLES) await insert(client, 'vehicles', row);
    for (const [rolecode, rolename] of Object.entries(ROLE_NAMES)) await insert(client, 'roles', { rolecode, rolename });
    for (const page of Object.keys(PAGE_ACCESS)) await insert(client, 'permissions', { permissioncode: pagePermission(page), permissionname: PAGE_TITLES[page] });
    for (const [page, roles] of Object.entries(PAGE_ACCESS)) {
      for (const rolecode of roles) await insert(client, 'role_permissions', { rolecode, permissioncode: pagePermission(page) });
    }
    for (const row of STATUS_CATALOG) await insert(client, 'status_catalog', row);
    for (const row of STATUS_TRANSITIONS) await insert(client, 'status_transitions', row);
    await insert(client, 'users', { usercode: 'U1000', username, fullname, passwordhash: await bcrypt.hash(initialPassword, 12), accountstatus: 'ACTIVE' });
    await insert(client, 'user_roles', { usercode: 'U1000', rolecode: 'ADMIN' });
    await client.query('COMMIT');
    return { username, password: password ? undefined : initialPassword };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const client = await pool.connect();
  try {
    const result = await bootstrapAdmin(client, {
      username: process.env.ADMIN_USERNAME || 'admin',
      fullname: process.env.ADMIN_FULLNAME || 'Quản trị viên',
      password: process.env.ADMIN_PASSWORD,
    });
    console.log(`Đã tạo quản trị viên: ${result.username}`);
    if (result.password) console.log(`Mật khẩu khởi tạo: ${result.password}`);
  } finally {
    client.release();
    await pool.end();
  }
}
