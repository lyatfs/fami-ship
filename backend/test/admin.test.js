import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, as, login } from './helpers.js';
import { pool } from '../src/db.js';

const accountPassword = 'S3cure-pass-2026';

before(() => resetDb());
after(() => pool.end());

test('catalog lists are available to signed-in users', async () => {
  const dp = await as('dieuphoi');
  for (const path of ['/api/facilities', '/api/routes', '/api/vehicles', '/api/service-areas']) {
    const res = await dp.get(path);
    assert.equal(res.status, 200, path);
    assert.ok(res.body.data.length > 0, path);
  }
  const statuses = await dp.get('/api/statuses?objecttype=Parcel');
  assert.ok(statuses.body.data.catalog.some(s => s.statuscode === 'DELIVERY_FAILED'));
});

test('a shop account only sees its own shop', async () => {
  const res = await (await as('shop.an')).get('/api/shops');
  assert.deepEqual(res.body.data.map(s => s.shopcode), ['SHOP001']);
});

test('admin creates a user with an individual password', async () => {
  const admin = await as('quantri');
  const res = await admin.post('/api/users').send({ username: 'test.shop', fullname: 'Shop thử', role: 'SHOP', password: accountPassword });
  assert.equal(res.status, 201);
  assert.equal(res.body.message, 'Đã tạo tài khoản.');
  assert.ok(await login('test.shop', accountPassword));
  assert.equal((await api().post('/api/auth/login').send({ username: 'test.shop', password: 'demo123' })).status, 401);
  assert.equal((await admin.post('/api/users').send({ username: 'short-pass', fullname: 'Thiếu', role: 'SHOP', password: 'short' })).status, 422);
  assert.equal((await admin.post('/api/users').send({ username: 'test.shop', fullname: 'Trùng', role: 'SHOP', password: accountPassword })).status, 409);
});

test('admin resets a password and revokes old sessions', async () => {
  const token = await login('test.shop', accountPassword);
  const admin = await as('quantri');
  assert.equal((await admin.put('/api/users/U012/password').send({ password: 'Another-pass-2026' })).status, 200);
  assert.equal((await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 401);
  assert.equal((await api().post('/api/auth/login').send({ username: 'test.shop', password: accountPassword })).status, 401);
  assert.ok(await login('test.shop', 'Another-pass-2026'));
});

test('non-admin cannot create users', async () => {
  assert.equal((await (await as('shop.an')).post('/api/users').send({ username: 'x', fullname: 'x', role: 'SHOP' })).status, 403);
});

test('locking a user invalidates their existing token', async () => {
  const shipper = await as('shipper.hcm');
  assert.equal((await shipper.get('/api/auth/me')).status, 200);
  const admin = await as('quantri');
  assert.equal((await admin.post('/api/users/U007/toggle')).status, 200);
  assert.equal((await shipper.get('/api/auth/me')).status, 401);
  assert.equal((await api().post('/api/auth/login').send({ username: 'shipper.hcm', password: 'demo123' })).status, 401);
  await admin.post('/api/users/U007/toggle');
  const audit = await pool.query(`SELECT 1 FROM audit_logs WHERE action='toggleUser' AND entity='U007'`);
  assert.ok(audit.rowCount >= 1);
});

test('admin cannot lock their own account', async () => {
  assert.equal((await (await as('quantri')).post('/api/users/U011/toggle')).status, 409);
});

test('setScope replaces facility links', async () => {
  const admin = await as('quantri');
  assert.equal((await admin.put('/api/users/U004/scope').send({ field: 'facilities', values: ['HCM01'] })).status, 200);
  const me = await (await as('kho.hn')).get('/api/auth/me');
  assert.deepEqual(me.body.data.facilities, ['HCM01']);
  assert.equal((await admin.put('/api/users/U004/scope').send({ field: 'facilities', values: 'XX' })).status, 422);
  await admin.put('/api/users/U004/scope').send({ field: 'facilities', values: 'HN01' });
});

test('setPermission turns a page off for a role', async () => {
  const admin = await as('quantri');
  assert.equal((await admin.put('/api/roles/SHIPPER/permissions').send({ page: 'cod', allowed: false })).status, 200);
  const me = await (await as('shipper.hn')).get('/api/auth/me');
  assert.equal(me.body.data.permissions.includes('cod'), false);
  assert.equal((await admin.put('/api/roles/SHOP/permissions').send({ page: 'users', allowed: true })).status, 422);
  await admin.put('/api/roles/SHIPPER/permissions').send({ page: 'cod', allowed: true });
});

test('role editor preserves all assignments unless a full list is explicitly saved', async () => {
  const admin = await as('quantri');
  const url = '/api/users/U004/role';
  await admin.put(url).send({roles:[]}).expect(422);
  await admin.put(url).send({roles:['WAREHOUSE','DISPATCH']}).expect(200);
  const kho = await as('kho.hn');
  const result = await admin.put(url).send({role:'WAREHOUSE'}).expect(200);
  assert.deepEqual(result.body.data.roles, ['WAREHOUSE','DISPATCH']);
  await kho.get('/api/users?role=SHIPPER').set('X-Fami-Role','DISPATCH').expect(200);
  await kho.get('/api/users').set('X-Fami-Role','ADMIN').expect(403);
  await admin.put(url).send({role:'SHIPPER'}).expect(422);
  await admin.put(url).send({roles:['WAREHOUSE']}).expect(200);
  await kho.get('/api/auth/me').expect(401);
});

test('changeRole updates the role and revokes sessions', async () => {
  const admin = await as('quantri');
  const token = await login('test.shop', 'Another-pass-2026');
  const user = { get: path => api().get(path).set('Authorization', `Bearer ${token}`) };
  const res = await admin.put('/api/users/U012/role').send({ role: 'MANAGER' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.role, 'MANAGER');
  assert.equal((await user.get('/api/auth/me')).status, 401);
});
