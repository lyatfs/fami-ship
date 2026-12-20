import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const parcel = async code => (await pool.query('SELECT * FROM parcels WHERE parcelcode=$1', [code])).rows[0];
let task;

test('receipt from a picked-up parcel requires the pickup handover', async () => {
  const created = await (await as('dieuphoi')).post('/api/pickup-tasks').send({ shipmentcode: 'VD20261208001', assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  task = created.body.data.pickuptaskcode;
  const picker = await as('layhang');
  await picker.post(`/api/pickup-tasks/${task}/result`).send({ pickupresult: 'SUCCESS' });

  const otherWarehouse = await (await as('kho.hcm')).post('/api/receipts').send({ parcelcode: 'K20261208001', facilitycode: 'HN01', pickuptaskcode: task });
  assert.equal(otherWarehouse.status, 404);
  assert.equal(otherWarehouse.body.error.message, 'Kho ngoài phạm vi của bạn.');

  const early = await (await as('kho.hn')).post('/api/receipts').send({ parcelcode: 'K20261208001', facilitycode: 'HN01', pickuptaskcode: task });
  assert.equal(early.status, 409);
  assert.equal(early.body.error.message, 'Nhiệm vụ lấy chưa bàn giao.');
});

test('warehouse confirms the receipt after handover', async () => {
  await (await as('layhang')).post(`/api/pickup-tasks/${task}/handover`);
  const res = await (await as('kho.hn')).post('/api/receipts').send({ parcelcode: 'K20261208001', facilitycode: 'HN01', pickuptaskcode: task, reconciliationresult: 'MATCHED' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.pickuptaskcode, task);
  assert.equal((await parcel('K20261208001')).parcelstatus, 'AT_SOURCE_FACILITY');
  const pt = (await pool.query('SELECT handoverstatus FROM pickup_tasks WHERE pickuptaskcode=$1', [task])).rows[0];
  assert.equal(pt.handoverstatus, 'CONFIRMED');
});

test('a discrepancy keeps the parcel until it is resolved', async () => {
  await (await as('layhang')).post('/api/pickup-tasks/LH003/handover');
  const kho = await as('kho.hn');
  const res = await kho.post('/api/receipts').send({ parcelcode: 'K20261208003', facilitycode: 'HN01', pickuptaskcode: 'LH003', reconciliationresult: 'MISSING', discrepancydescription: 'Thiếu tem' });
  assert.equal(res.status, 201);
  assert.equal((await parcel('K20261208003')).parcelstatus, 'PICKED_UP');
  assert.equal((await kho.post(`/api/receipts/${res.body.data.warehousereceiptcode}/resolve`).send({ resolution: '' })).status, 422);
  const resolved = await kho.post(`/api/receipts/${res.body.data.warehousereceiptcode}/resolve`).send({ resolution: 'Đã dán lại tem' });
  assert.equal(resolved.status, 200);
  assert.equal((await parcel('K20261208003')).parcelstatus, 'PICKED_UP');
  const rescanned = await kho.post('/api/receipts').send({ parcelcode: 'K20261208003', facilitycode: 'HN01', pickuptaskcode: 'LH003', reconciliationresult: 'MATCHED' });
  assert.equal(rescanned.status, 201, JSON.stringify(rescanned.body));
  assert.equal((await parcel('K20261208003')).parcelstatus, 'AT_SOURCE_FACILITY');
});

test('sorting to an unknown facility is rejected', async () => {
  assert.equal((await (await as('kho.hn')).post('/api/parcels/K20261208001/sort').send({ finalfacilitycode: 'XX01' })).status, 422);
  const ok = await (await as('kho.hn')).post('/api/parcels/K20261208001/sort').send({ finalfacilitycode: 'HCM01' });
  assert.equal(ok.status, 200);
  assert.equal((await parcel('K20261208001')).finalfacilitycode, 'HCM01');
});

test('receipt list is limited to the warehouse facility', async () => {
  const res = await (await as('kho.hcm')).get('/api/receipts?pageSize=100');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every(r => r.facilitycode === 'HCM01'));
});
