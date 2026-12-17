import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';
import { NEW_SHIPMENT } from './fixtures.js';

before(() => resetDb());
after(() => pool.end());

const parcelStatus = async code => (await pool.query('SELECT parcelstatus FROM parcels WHERE parcelcode=$1', [code])).rows[0].parcelstatus;

test('pickup flow from assignment to handover', async () => {
  const dispatch = await as('dieuphoi');
  const created = await dispatch.post('/api/pickup-tasks').send({ shipmentcode: 'VD20261208001', assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  assert.equal(created.status, 201);
  const code = created.body.data.pickuptaskcode;
  assert.deepEqual(created.body.data.parcelcodes, ['K20261208001']);
  assert.equal(await parcelStatus('K20261208001'), 'PICKUP_ASSIGNED');

  assert.equal((await dispatch.post('/api/pickup-tasks').send({ shipmentcode: 'VD20261208001', assignedusercode: 'U003', sourcefacilitycode: 'HN01' })).status, 409);

  const picker = await as('layhang');
  assert.equal((await (await as('shipper.hn')).post(`/api/pickup-tasks/${code}/result`).send({ pickupresult: 'SUCCESS' })).status, 403);
  assert.equal((await picker.post(`/api/pickup-tasks/${code}/result`).send({ pickupresult: 'SUCCESS' })).status, 200);
  assert.equal(await parcelStatus('K20261208001'), 'PICKED_UP');

  const handover = await picker.post(`/api/pickup-tasks/${code}/handover`);
  assert.equal(handover.status, 200);
  assert.equal(handover.body.data.handoverstatus, 'HANDED_OVER');
});

test('picker must belong to the source facility', async () => {
  const created = await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT);
  const res = await (await as('dieuphoi')).post('/api/pickup-tasks').send({ shipmentcode: created.body.data.shipmentcode, assignedusercode: 'U008', sourcefacilitycode: 'HN01' });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.message, 'Nhân viên lấy không thuộc kho nguồn.');
});

test('picker only lists their own tasks', async () => {
  const res = await (await as('layhang')).get('/api/pickup-tasks?pageSize=100');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length > 0);
  assert.ok(res.body.data.every(t => t.assignedusercode === 'U003'));
});
