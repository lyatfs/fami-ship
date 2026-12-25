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
  assert.equal((await (await as('shipper.hn')).post(`/api/pickup-tasks/${code}/result`).send({ pickupresult: 'SUCCESS' })).status, 404);
  await picker.post(`/api/pickup-tasks/${code}/result`).send({ pickupresult: 'FAILED', note: '  ' }).expect(422);
  assert.equal((await picker.post(`/api/pickup-tasks/${code}/result`).send({ pickupresult: 'SUCCESS' })).status, 200);
  assert.equal(await parcelStatus('K20261208001'), 'PICKED_UP');

  const handover = await picker.post(`/api/pickup-tasks/${code}/handover`);
  assert.equal(handover.status, 200);
  assert.equal(handover.body.data.handoverstatus, 'HANDED_OVER');
});

test('picker must belong to the source facility', async () => {
  const created = await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT);
  const dispatch = await as('dieuphoi');
  const input = { shipmentcode: created.body.data.shipmentcode, assignedusercode: 'U007', sourcefacilitycode: 'HN01' };
  const res = await dispatch.post('/api/pickup-tasks').send(input);
  assert.equal(res.status, 422);
  assert.equal(res.body.error.message, 'Nhân viên lấy không thuộc kho nguồn.');
  const task = await dispatch.post('/api/pickup-tasks').send({ ...input, assignedusercode:'U008' }).expect(201);
  const shipper = await as('shipper.hn');
  const path = '/api/pickup-tasks/' + task.body.data.pickuptaskcode;
  await shipper.post(path + '/result').send({ pickupresult:'SUCCESS' }).expect(200);
  await shipper.post(path + '/handover').expect(200);
});

test('picker only lists their own tasks', async () => {
  const res = await (await as('layhang')).get('/api/pickup-tasks?pageSize=100');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length > 0);
  assert.ok(res.body.data.every(t => t.assignedusercode === 'U003'));
});

test('partial pickup persists each result and retries only the failed parcel', async () => {
  const shipment = (await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT)).body.data;
  const first = shipment.parcels[0].parcelcode;
  const second = 'KTESTPARTIAL';
  await pool.query(`INSERT INTO parcels (parcelcode,shipmentcode,parceldescription,weight,length,width,height,parcelcondition,parcelstatus)
    VALUES ($1,$2,'Kiện thứ hai',1,20,20,20,'NORMAL','CREATED')`, [second, shipment.shipmentcode]);
  const dispatch = await as('dieuphoi');
  const task = await dispatch.post('/api/pickup-tasks').send({ shipmentcode: shipment.shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  assert.equal(task.status, 201, JSON.stringify(task.body));
  assert.deepEqual(task.body.data.parcelcodes, [first, second]);
  const result = await (await as('layhang')).post(`/api/pickup-tasks/${task.body.data.pickuptaskcode}/result`).send({ parcels: [
    { parcelcode: first, pickupresult: 'SUCCESS' }, { parcelcode: second, pickupresult: 'FAILED', note: 'Người gửi chưa chuẩn bị' },
  ] });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(await parcelStatus(first), 'PICKED_UP');
  assert.equal(await parcelStatus(second), 'PICKUP_ASSIGNED');
  assert.equal((await pool.query('SELECT note FROM pickup_task_parcels WHERE pickuptaskcode=$1 AND parcelcode=$2',
    [task.body.data.pickuptaskcode, second])).rows[0].note, 'Người gửi chưa chuẩn bị');
  const retry = await dispatch.post('/api/pickup-tasks').send({ shipmentcode: shipment.shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  assert.equal(retry.status, 201, JSON.stringify(retry.body));
  assert.deepEqual(retry.body.data.parcelcodes, [second]);
});
