import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import { SHOPS, FACILITIES, ROUTES, VEHICLES } from '../seed/demo-data.js';
import { SERVICE_AREAS } from '../seed/seed.js';

// One-time cleanup for databases bootstrapped by the older script. It refuses
// to delete if an account, catalog entry or operational row differs from that seed.
export async function clearBootstrapCatalog(client) {
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(8152402)');
    const users = (await client.query(`SELECT u.username, r.rolecode FROM users u JOIN user_roles r USING (usercode)`)).rows;
    if (users.length !== 1 || users[0].rolecode !== 'ADMIN') throw new Error('Cơ sở dữ liệu đã có tài khoản nghiệp vụ.');
    const emptyTables = ['shipments', 'parcels', 'pickup_tasks', 'warehouse_receipts', 'trips', 'trip_parcels',
      'delivery_tasks', 'return_requests', 'incidents', 'cod_transactions', 'cash_handovers', 'settlements',
      'user_shops', 'user_facilities', 'user_service_areas'];
    for (const table of emptyTables) {
      if ((await client.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount) throw new Error(`${table} đã có dữ liệu; không xóa danh mục.`);
    }
    for (const [table, expected, key, fields] of [
      ['shops', SHOPS, 'shopcode', ['shopname']],
      ['facilities', FACILITIES, 'facilitycode', ['facilityname', 'provincecode']],
      ['service_areas', SERVICE_AREAS, 'serviceareacode', ['provincecode', 'facilitycode']],
      ['routes', ROUTES, 'routecode', ['sourcefacilitycode', 'destinationfacilitycode']],
      ['vehicles', VEHICLES, 'vehiclecode', ['vehicletype']],
    ]) {
      const rows = (await client.query(`SELECT * FROM ${table} ORDER BY ${key}`)).rows;
      if (rows.length !== expected.length || rows.some(row => {
        const original = expected.find(x => x[key] === row[key]);
        return !original || fields.some(field => original[field] !== row[field]);
      })) throw new Error(`${table} đã được chỉnh sửa; không xóa danh mục.`);
    }
    for (const table of ['service_areas', 'routes', 'vehicles', 'facilities', 'shops']) await client.query(`DELETE FROM ${table}`);
    await client.query('COMMIT');
    return 'Đã xóa danh mục mẫu của bản khởi tạo cũ; tài khoản quản trị viên được giữ nguyên.';
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const client = await pool.connect();
  try { console.log(await clearBootstrapCatalog(client)); }
  finally { client.release(); await pool.end(); }
}
