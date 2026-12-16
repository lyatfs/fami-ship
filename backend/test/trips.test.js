import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const parcel = async code => (await pool.query('SELECT * FROM parcels WHERE parcelcode=$1', [code])).rows[0];

test('trip lifecycle moves a parcel to its destination warehouse', async () => {
  const dispatch = await as('dieuphoi');
  const trip = await dispatch.post('/api/trips').send({ routecode: 'RT004', vehiclecode: 'XE003' });
  assert.equal(trip.status, 201);
  assert.equal(trip.body.data.tripstatus, 'PLANNED');
  const code = trip.body.data.tripcode;

  const busy = await dispatch.post('/api/trips').send({ routecode: 'RT004', vehiclecode: 'XE003' });
  assert.equal(busy.status, 409);
  assert.equal(busy.body.error.message, 'Xe đang có chuyến hoạt động khác.');

  await dispatch.post('/api/parcels/K20261208004/sort').send({ finalfacilitycode: 'HCM01' });
  const added = await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode: 'K20261208004' });
  assert.equal(added.status, 200);
  assert.equal(added.body.data.tripstatus, 'READY');

  assert.equal((await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode: 'K20261208017' })).status, 409);

  const khoHn = await as('kho.hn');
  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 409);
  const loaded = await khoHn.post(`/api/trips/${code}/load`).send({ parcelcode: 'K20261208004' });
  assert.equal(loaded.body.data.parcels[0].parceltripstatus, 'LOADED');
  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 200);
  assert.equal((await parcel('K20261208004')).parcelstatus, 'IN_TRANSIT');
  const ev = await pool.query(`SELECT tripcode FROM tracking_events WHERE parcelcode='K20261208004' AND newstatus='IN_TRANSIT'`);
  assert.equal(ev.rows[0].tripcode, code);

  const khoHcm = await as('kho.hcm');
  assert.equal((await khoHn.post(`/api/trips/${code}/arrive`)).status, 409);
  assert.equal((await khoHcm.post(`/api/trips/${code}/arrive`)).body.data.tripstatus, 'ARRIVED');
  assert.equal((await khoHcm.post(`/api/trips/${code}/receive`).send({ parcelcode: 'K20261208004' })).status, 200);
  const p = await parcel('K20261208004');
  assert.equal(p.parcelstatus, 'AT_DESTINATION');
  assert.equal(p.currentfacilitycode, 'HCM01');
  const receipt = await pool.query(`SELECT tripcode FROM warehouse_receipts WHERE parcelcode='K20261208004' AND tripcode IS NOT NULL`);
  assert.equal(receipt.rows[0].tripcode, code);
  assert.equal((await khoHcm.post(`/api/trips/${code}/receive`).send({ parcelcode: 'K20261208004' })).status, 409);
});

test('trip detail lists parcels and is scoped', async () => {
  const res = await (await as('dieuphoi')).get('/api/trips/CH001');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.parcels[0].parcelcode, 'K20261208005');
  assert.equal((await (await as('shop.an')).get('/api/trips')).status, 403);
});
