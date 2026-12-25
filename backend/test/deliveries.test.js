import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const parcelStatus = async code => (await pool.query('SELECT parcelstatus FROM parcels WHERE parcelcode=$1', [code])).rows[0].parcelstatus;
const cods = async shipment => (await pool.query('SELECT * FROM cod_transactions WHERE shipmentcode=$1', [shipment])).rows;

test('a parcel in the return flow cannot be assigned for delivery', async () => {
  assert.equal((await (await as('dieuphoi')).post('/api/delivery-tasks').send({ parcelcode: 'K20261208011', shipperusercode: 'U007' })).status, 409);
});

test('multi-parcel shipment records one COD after the last parcel with full collection', async () => {
  await pool.query(`UPDATE shipments SET codamount = 100000 WHERE shipmentcode = 'VD20261208020'`);
  const task = await (await as('dieuphoi')).post('/api/delivery-tasks').send({ parcelcode: 'K20261208021', shipperusercode: 'U008' });
  assert.equal(task.status, 201);
  const shipper = await as('shipper.hn');
  const path = `/api/delivery-tasks/${task.body.data.deliverytaskcode}/attempts`;
  const short = await shipper.post(path).send({ deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: 99999 });
  assert.equal(short.status, 422);
  assert.equal(short.body.error.message, 'Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.');
  assert.equal((await shipper.post(path).send({ deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: 100000 })).status, 201);
  const sh = (await pool.query(`SELECT shipmentstatus FROM shipments WHERE shipmentcode='VD20261208020'`)).rows[0];
  assert.equal(sh.shipmentstatus, 'DELIVERED');
  const rows = await cods('VD20261208020');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amountcollected, 100000);
});

let k019Task;
test('two simultaneous assignments of one parcel create a single task', async () => {
  const dispatch = await as('dieuphoi');
  const results = await Promise.all([1, 2].map(() => dispatch.post('/api/delivery-tasks').send({ parcelcode: 'K20261208019', shipperusercode: 'U007' })));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  k019Task = results.find(r => r.status === 201).body.data.deliverytaskcode;
  const active = await pool.query(`SELECT count(*)::int n FROM delivery_tasks WHERE parcelcode='K20261208019' AND taskstatus IN ('ASSIGNED','IN_PROGRESS')`);
  assert.equal(active.rows[0].n, 1);
});

test('collecting more than the COD amount is rejected', async () => {
  const res = await (await as('shipper.hcm')).post(`/api/delivery-tasks/${k019Task}/attempts`)
    .send({ deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: 625001 });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.message, 'Tiền thực thu vượt số COD phải thu.');
});

test('invalid delivery result cannot silently become a failed attempt', async () => {
  const response = await (await as('shipper.hcm')).post(`/api/delivery-tasks/${k019Task}/attempts`)
    .send({ deliveryresult: 'UNKNOWN', failurereason: 'Sai dữ liệu' });
  assert.equal(response.status, 422);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM delivery_attempts WHERE deliverytaskcode=$1', [k019Task])).rows[0].n, 0);
});

test('a shipper cannot update another shipper task', async () => {
  assert.equal((await (await as('shipper.hn')).post(`/api/delivery-tasks/${k019Task}/attempts`).send({ deliveryresult: 'FAILED', failurereason: 'x' })).status, 404);
});

test('failed delivery must return to the warehouse before re-delivery', async () => {
  const dispatch = await as('dieuphoi');
  const shipper = await as('shipper.hcm');
  const first = await dispatch.post('/api/delivery-tasks').send({ parcelcode: 'K20261208007', shipperusercode: 'U007' });
  assert.equal((await shipper.post(`/api/delivery-tasks/${first.body.data.deliverytaskcode}/attempts`).send({ deliveryresult: 'FAILED', amountcollected: 0 })).status, 422);
  const attempt = '/api/delivery-tasks/'+first.body.data.deliverytaskcode+'/attempts';
  await shipper.post(attempt).send({ deliveryresult:'FAILED', failurereason:'Không gặp người nhận', amountcollected:53000 }).expect(422);
  assert.equal((await pool.query('SELECT 1 FROM delivery_attempts WHERE deliverytaskcode=$1',[first.body.data.deliverytaskcode])).rowCount,0);
  await shipper.post(attempt).send({ deliveryresult: 'FAILED', failurereason: 'Không gặp người nhận', amountcollected: 0 }).expect(201);
  assert.equal(await parcelStatus('K20261208007'), 'DELIVERY_FAILED');
  const publicView = await api().get('/api/public/tracking/K20261208007');
  assert.equal(JSON.stringify(publicView.body).includes('Không gặp người nhận'), false);
  assert.equal((await dispatch.post('/api/delivery-tasks').send({ parcelcode: 'K20261208007', shipperusercode: 'U007' })).status, 409);
  assert.equal((await (await as('kho.hcm')).post('/api/parcels/K20261208007/receive-failed')).status, 200);
  const retry = await dispatch.post('/api/delivery-tasks').send({ parcelcode: 'K20261208007', shipperusercode: 'U007' });
  assert.equal(retry.status, 201);
  const path = `/api/delivery-tasks/${retry.body.data.deliverytaskcode}/attempts`;
  assert.equal((await shipper.post(path).send({ deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: 0 })).status, 422);
  assert.equal((await shipper.post(path).send({ deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận mẫu', amountcollected: 375000 })).status, 201);
  assert.equal((await cods('VD20261208007')).length, 1);
});

test('shipper sees only their own delivery tasks', async () => {
  const res = await (await as('shipper.hn')).get('/api/delivery-tasks?pageSize=100');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length > 0);
  assert.ok(res.body.data.every(t => t.shipperusercode === 'U008'));
});
