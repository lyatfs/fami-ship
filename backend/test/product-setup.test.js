import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb } from './helpers.js';
import { pool } from '../src/db.js';
import { bootstrapAdmin } from '../scripts/bootstrap-admin.js';
import { NEW_SHIPMENT } from './fixtures.js';

const password = 'Strong#Password2026';
let admin;

before(async () => {
  await resetDb({ seed: false });
  const client = await pool.connect();
  try { await bootstrapAdmin(client, { username: 'admin', password }); }
  finally { client.release(); }
  const login = await api().post('/api/auth/login').send({ username: 'admin', password });
  assert.equal(login.status, 200);
  const token = login.body.data.token;
  admin = { put: path => api().put(path).set('Authorization', `Bearer ${token}`),
    post: path => api().post(path).set('Authorization', `Bearer ${token}`),
    get: path => api().get(path).set('Authorization', `Bearer ${token}`) };
});
after(() => pool.end());

test('empty database starts with one admin and no sample catalog or shipments', async () => {
  const counts = (await pool.query(`SELECT (SELECT count(*) FROM users)::int AS users,
    (SELECT count(*) FROM shops)::int AS shops, (SELECT count(*) FROM facilities)::int AS facilities,
    (SELECT count(*) FROM shipments)::int AS shipments`)).rows[0];
  assert.deepEqual(counts, { users: 1, shops: 0, facilities: 0, shipments: 0 });
  const workspace = await admin.get('/api/workspace');
  assert.equal(workspace.status, 200);
  assert.equal(workspace.body.data.users.length, 1);
  assert.equal(workspace.body.data.shipments.length, 0);
});

test('catalog rejects a code that differs from the URL without creating data', async () => {
  const response = await admin.put('/api/shops/SHOP001').send({ shopcode: 'SHOP002', shopname: 'Sai mã', cooperationstatus: 'ACTIVE' });
  assert.equal(response.status, 422);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM shops')).rows[0].n, 0);
});

test('admin creates product catalog and a scoped Shop account, then its shipment persists', async () => {
  const profile = { shopcode: 'SHOP001', shopname: 'Shop thật', cooperationstatus: 'ACTIVE' };
  await admin.put('/api/shops/SHOP001').send(profile).expect(422);
  const shop = await admin.put('/api/shops/SHOP001').send({ ...profile, contactname: 'An', contactphone: '0901234567', defaultpickupaddress: 'Ba Đình, Hà Nội' });
  assert.equal(shop.status, 200, JSON.stringify(shop.body));
  await admin.put('/api/facilities/TST01').send({ facilitycode:'TST01', facilityname:'Kho', facilitytype:'BRANCH',
    provincecode:'HN', operatingstatus:'ACTIVE', address:'  ' }).expect(422);
  for (const [code, province] of [['HN01', 'HN'], ['HCM01', 'HCM']]) {
    const res = await admin.put(`/api/facilities/${code}`).send({ facilitycode: code, facilityname: `Kho ${province}`,
      facilitytype: 'BRANCH', address: 'Kho ' + province, provincecode: province, districtcode: province === 'HN' ? 'BD' : 'Q1', operatingstatus: 'ACTIVE' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const area = await admin.put(`/api/service-areas/${province}`).send({ serviceareacode: province, facilitycode: code,
      provincecode: province, districtcode: province === 'HN' ? 'BD' : 'Q1', serviceareatype: 'BOTH', serviceareastatus: 'ACTIVE' });
    assert.equal(area.status, 200, JSON.stringify(area.body));
  }
  const route = await admin.put('/api/routes/RT01').send({ routecode: 'RT01', sourcefacilitycode: 'HN01',
    destinationfacilitycode: 'HCM01', distance: 1720, estimatedtraveltime: 1920, routestatus: 'ACTIVE' });
  assert.equal(route.status, 200, JSON.stringify(route.body));
  const vehicle = await admin.put('/api/vehicles/XE01').send({ vehiclecode: 'XE01', vehicletype: 'Xe tải',
    payloadcapacity: 2000, volumecapacity: 12, vehiclestatus: 'AVAILABLE' });
  assert.equal(vehicle.status, 200, JSON.stringify(vehicle.body));
  const account = await admin.post('/api/users').send({ username: 'shop.thuc', fullname: 'Shop thật', role: 'SHOP', password });
  assert.equal(account.status, 201, JSON.stringify(account.body));
  const scope = await admin.put(`/api/users/${account.body.data.usercode}/scope`).send({ field: 'shops', values: ['SHOP001'] });
  assert.equal(scope.status, 200, JSON.stringify(scope.body));
  const login = await api().post('/api/auth/login').send({ username: 'shop.thuc', password });
  assert.equal(login.status, 200);
  const token = login.body.data.token;
  const created = await api().post('/api/shipments').set('Authorization', `Bearer ${token}`).send(NEW_SHIPMENT);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const workspace = await api().get('/api/workspace').set('Authorization', `Bearer ${token}`);
  assert.equal(workspace.status, 200);
  assert.equal(workspace.body.data.shipments.length, 1);
  assert.equal(workspace.body.data.shipments[0].shipmentcode, created.body.data.shipmentcode);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM shipments')).rows[0].n, 1);
});
