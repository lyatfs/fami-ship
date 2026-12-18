import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';
import { NEW_SHIPMENT } from './fixtures.js';

before(() => resetDb());
after(() => pool.end());

const parcel = async code => (await pool.query('SELECT * FROM parcels WHERE parcelcode=$1', [code])).rows[0];

test('trip lifecycle moves a parcel to its destination warehouse', async () => {
  const dispatch = await as('dieuphoi');
  const shipment = await (await as('shop.an')).post('/api/shipments').send(NEW_SHIPMENT);
  const parcelcode = shipment.body.data.parcels[0].parcelcode;
  const pickup = await dispatch.post('/api/pickup-tasks').send({ shipmentcode: shipment.body.data.shipmentcode,
    assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  const picker = await as('layhang');
  await picker.post(`/api/pickup-tasks/${pickup.body.data.pickuptaskcode}/result`).send({ pickupresult: 'SUCCESS' });
  await picker.post(`/api/pickup-tasks/${pickup.body.data.pickuptaskcode}/handover`);
  const khoHn = await as('kho.hn');
  await khoHn.post('/api/receipts').send({ parcelcode, facilitycode: 'HN01', pickuptaskcode: pickup.body.data.pickuptaskcode });
  const trip = await dispatch.post('/api/trips').send({ routecode: 'RT004', vehiclecode: 'XE003' });
  assert.equal(trip.status, 201);
  assert.equal(trip.body.data.tripstatus, 'PLANNED');
  const code = trip.body.data.tripcode;

  const busy = await dispatch.post('/api/trips').send({ routecode: 'RT004', vehiclecode: 'XE003' });
  assert.equal(busy.status, 409);
  assert.equal(busy.body.error.message, 'Xe đang có chuyến hoạt động khác.');

  const sorted = await dispatch.post(`/api/parcels/${parcelcode}/sort`).send({ finalfacilitycode: 'HCM01' });
  assert.equal(sorted.status, 200, JSON.stringify(sorted.body));
  const added = await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode });
  assert.equal(added.status, 200);
  assert.equal(added.body.data.tripstatus, 'PLANNED');

  assert.equal((await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode: 'K20261208017' })).status, 409);

  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 409);
  assert.equal((await dispatch.post(`/api/trips/${code}/ready`)).body.data.tripstatus, 'READY');
  const loaded = await khoHn.post(`/api/trips/${code}/load`).send({ parcelcode });
  assert.equal(loaded.body.data.parcels[0].parceltripstatus, 'LOADED');
  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 200);
  assert.equal((await parcel(parcelcode)).parcelstatus, 'IN_TRANSIT');
  const ev = await pool.query(`SELECT tripcode FROM tracking_events WHERE parcelcode=$1 AND newstatus='IN_TRANSIT'`, [parcelcode]);
  assert.equal(ev.rows[0].tripcode, code);

  const khoHcm = await as('kho.hcm');
  assert.equal((await khoHn.post(`/api/trips/${code}/arrive`)).status, 409);
  assert.equal((await khoHcm.post(`/api/trips/${code}/arrive`)).body.data.tripstatus, 'ARRIVED');
  assert.equal((await khoHcm.post(`/api/trips/${code}/receive`).send({ parcelcode })).status, 200);
  const p = await parcel(parcelcode);
  assert.equal(p.parcelstatus, 'AT_DESTINATION');
  assert.equal(p.currentfacilitycode, 'HCM01');
  const receipt = await pool.query(`SELECT tripcode FROM warehouse_receipts WHERE parcelcode=$1 AND tripcode IS NOT NULL`, [parcelcode]);
  assert.equal(receipt.rows[0].tripcode, code);
  assert.equal((await khoHcm.post(`/api/trips/${code}/receive`).send({ parcelcode })).status, 409);
});

test('trip detail lists parcels and is scoped', async () => {
  const res = await (await as('dieuphoi')).get('/api/trips/CH001');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.parcels[0].parcelcode, 'K20261208005');
  assert.equal((await (await as('shop.an')).get('/api/trips')).status, 403);
});
