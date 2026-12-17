import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';
import { NEW_SHIPMENT } from './fixtures.js';

before(() => resetDb());
after(() => pool.end());

test('shop list only contains its own shipments', async () => {
  const res = await (await as('shop.an')).get('/api/shipments?pageSize=100');
  assert.equal(res.status, 200);
  assert.ok(res.body.total > 0);
  assert.ok(res.body.data.every(s => s.shopcode === 'SHOP001'));
  assert.ok(Array.isArray(res.body.data[0].parcels));
});

test('another shop shipment is not found for a shop account', async () => {
  assert.equal((await (await as('shop.an')).get('/api/shipments/VD20261208002')).status, 404);
});

test('shop creates a shipment with the next codes', async () => {
  const res = await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT);
  assert.equal(res.status, 201);
  assert.match(res.body.data.shipmentcode, /^VD\d{8}022$/);
  assert.match(res.body.data.parcels[0].parcelcode, /^K\d{8}023$/);
  assert.equal(res.body.data.shipmentstatus, 'CREATED');
  assert.equal(res.body.data.parcels[0].parcelstatus, 'CREATED');
});

test('the pickup-area dispatcher sees a newly created shipment', async () => {
  const created = await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT);
  const res = await (await as('dieuphoi')).get(`/api/shipments/${created.body.data.shipmentcode}`);
  assert.equal(res.status, 200);
  assert.equal((await (await as('kho.hcm')).get(`/api/shipments/${created.body.data.shipmentcode}`)).status, 404);
});

test('a garbage date filter is rejected, not a server error', async () => {
  assert.equal((await (await as('quanly')).get('/api/shipments?from=garbage')).status, 422);
});

test('invalid phone is rejected', async () => {
  assert.equal((await (await as('shop.an')).post('/api/shipments').send({ ...NEW_SHIPMENT, receiverphone: '123' })).status, 422);
});

test('duplicate external order code in the same shop conflicts', async () => {
  const shop = await as('shop.an');
  assert.equal((await shop.post('/api/shipments').send({ ...NEW_SHIPMENT, externalordercode: 'X-1' })).status, 201);
  assert.equal((await shop.post('/api/shipments').send({ ...NEW_SHIPMENT, externalordercode: 'X-1' })).status, 409);
});

test('a picked-up shipment cannot be edited', async () => {
  const res = await (await as('shop.an')).patch('/api/shipments/VD20261208006')
    .send({ receivername: 'A', receiverphone: '0910000000', receiveraddress: 'B', deliveryaddress: 'B' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.message, 'Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.');
});

test('cancelling a new shipment cancels its parcels', async () => {
  const shop = await as('shop.an');
  assert.equal((await shop.post('/api/shipments/VD20261208001/cancel')).status, 200);
  const res = await shop.get('/api/shipments/VD20261208001');
  assert.equal(res.body.data.shipmentstatus, 'CANCELLED');
  assert.ok(res.body.data.parcels.every(p => p.parcelstatus === 'CANCELLED'));
});

test('paging parameters are clamped', async () => {
  const res = await (await as('quanly')).get('/api/shipments?page=0&pageSize=100000');
  assert.equal(res.status, 200);
  assert.equal(res.body.page, 1);
  assert.equal(res.body.pageSize, 100);
});

test('unknown shipment is 404', async () => {
  assert.equal((await (await as('quanly')).get('/api/shipments/khong-ton-tai')).status, 404);
});

test('parcel detail respects scope', async () => {
  assert.equal((await (await as('kho.hn')).get('/api/parcels/K20261208004')).status, 200);
  assert.equal((await (await as('kho.hcm')).get('/api/parcels/K20261208004')).status, 404);
});
