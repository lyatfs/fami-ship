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
  const shipment = await (await as('shop.an')).post('/api/shipments').send({...NEW_SHIPMENT, length:50});
  const parcelcode = shipment.body.data.parcels[0].parcelcode;
  const pickup = await dispatch.post('/api/pickup-tasks').send({ shipmentcode: shipment.body.data.shipmentcode,
    assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  const picker = await as('layhang');
  await picker.post(`/api/pickup-tasks/${pickup.body.data.pickuptaskcode}/result`).send({ pickupresult: 'SUCCESS' });
  await picker.post(`/api/pickup-tasks/${pickup.body.data.pickuptaskcode}/handover`);
  const khoHn = await as('kho.hn');
  await khoHn.post('/api/receipts').send({ parcelcode, facilitycode: 'HN01', pickuptaskcode: pickup.body.data.pickuptaskcode });
  const input = {routecode:'RT004', vehiclecode:'XE003'};
  await dispatch.post('/api/trips').send(input).expect(422);
  input.scheduleddeparture = '2027-01-02T09:00';
  for (const scheduledarrival of ['2027-01-02T08:00','2027-01-02T09:00','2027-02-31T10:00','bad'])
    await dispatch.post('/api/trips').send({...input, scheduledarrival}).expect(422);
  input.scheduledarrival = '2027-01-03T19:00';
  const trip = await dispatch.post('/api/trips').send(input);
  assert.equal(trip.status, 201);
  assert.equal(trip.body.data.tripstatus, 'PLANNED');
  const code = trip.body.data.tripcode;

  assert.equal(trip.body.data.scheduleddeparture,'2027-01-02T02:00:00.000Z');
  const busy = await dispatch.post('/api/trips').send(input);
  assert.equal(busy.status, 409);
  assert.equal(busy.body.error.message, 'Xe đang có chuyến hoạt động khác.');

  await dispatch.post(`/api/trips/${code}/parcels`).send({parcelcode}).expect(409);
  const sorted = await dispatch.post(`/api/parcels/${parcelcode}/sort`).send({ finalfacilitycode: 'HCM01' });
  assert.equal(sorted.status, 200, JSON.stringify(sorted.body));
  await dispatch.post('/api/trips/'+code+'/parcels').send({parcelcode:'K20261208004'}).expect(409);
  const { rows:[wrongTrip] } = await pool.query("UPDATE trips SET routecode='RT001' WHERE tripcode='CH003' RETURNING tripcode");
  await dispatch.post('/api/trips/'+wrongTrip.tripcode+'/parcels').send({parcelcode}).expect(409);
  const {rows:[vehicle]} = await pool.query("SELECT volumecapacity FROM vehicles WHERE vehiclecode='XE003'");
  await pool.query("UPDATE vehicles SET volumecapacity=0.01 WHERE vehiclecode='XE003'");
  const overflow = await dispatch.post(`/api/trips/${code}/parcels`).send({parcelcode}).expect(409);
  assert.match(overflow.body.error.message,/sức chứa/);
  // At 3 kg a parcel without dimensions still consumes an estimated 0.015 m³.
  await pool.query('UPDATE parcels SET length=NULL,width=NULL,height=NULL,weight=3 WHERE parcelcode=$1',[parcelcode]);
  const estimated = await dispatch.post(`/api/trips/${code}/parcels`).send({parcelcode}).expect(409);
  assert.match(estimated.body.error.message,/sức chứa/);
  await pool.query('UPDATE parcels SET length=50,width=20,height=20,weight=1 WHERE parcelcode=$1',[parcelcode]);
  await pool.query("UPDATE vehicles SET volumecapacity=$1 WHERE vehiclecode='XE003'",[vehicle.volumecapacity]);
  const added = await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode });
  assert.equal(added.status, 200);
  assert.equal(added.body.data.tripstatus, 'PLANNED');

  assert.equal((await dispatch.post(`/api/trips/${code}/parcels`).send({ parcelcode: 'K20261208017' })).status, 409);

  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 409);
  assert.equal((await dispatch.post(`/api/trips/${code}/ready`)).body.data.tripstatus, 'READY');
  const loaded = await khoHn.post(`/api/trips/${code}/load`).send({ parcelcode });
  assert.equal(loaded.body.data.parcels[0].parceltripstatus, 'LOADED');
  const incident = await khoHn.post('/api/incidents').send({parcelcode, incidenttype:'Khác',description:'Đang kiểm tra',blocksflow:true}).expect(201);
  await khoHn.post(`/api/trips/${code}/depart`).expect(409);
  assert.equal((await parcel(parcelcode)).parcelstatus, 'AT_SOURCE_FACILITY');
  assert.equal((await dispatch.get('/api/trips/'+code)).body.data.tripstatus,'READY');
  await khoHn.patch('/api/incidents/'+incident.body.data.incidentcode).send({incidentstatus:'RESOLVED',resolution:'Đã kiểm tra'}).expect(200);
  assert.equal((await khoHn.post(`/api/trips/${code}/depart`)).status, 200);
  assert.equal((await parcel(parcelcode)).parcelstatus, 'IN_TRANSIT');
  const ev = await pool.query(`SELECT tripcode FROM tracking_events WHERE parcelcode=$1 AND newstatus='IN_TRANSIT'`, [parcelcode]);
  assert.equal(ev.rows[0].tripcode, code);

  const khoHcm = await as('kho.hcm');
  assert.equal((await khoHn.post(`/api/trips/${code}/arrive`)).status, 409);
  assert.equal((await khoHcm.post(`/api/trips/${code}/arrive`)).body.data.tripstatus, 'ARRIVED');
  for (const measurementreason of ['BULKY','MISMATCH']) {
    await khoHcm.post(`/api/trips/${code}/receive`).send({parcelcode,measurementreason}).expect(422);
    assert.equal((await parcel(parcelcode)).parcelstatus,'IN_TRANSIT');
  }
  await khoHcm.post(`/api/trips/${code}/receive`).send({parcelcode,measurementreason:'MISMATCH',
    actualweight:2,actuallength:30,actualwidth:20,actualheight:10}).expect(200);
  assert.equal(Number((await parcel(parcelcode)).actualweight),2);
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
