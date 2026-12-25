import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';
import { NEW_SHIPMENT } from './fixtures.js';

before(() => resetDb());
after(() => pool.end());

const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const parcelStatus = async code => (await pool.query('SELECT parcelstatus FROM parcels WHERE parcelcode=$1', [code])).rows[0].parcelstatus;

test('a COD shipment goes from creation to a paid settlement through the API only', async () => {
  const [shop, dispatch, picker, khoHn, khoHcm, shipper, acc, mgr] = await Promise.all(
    ['shop.an', 'dieuphoi', 'layhang', 'kho.hn', 'kho.hcm', 'shipper.hcm', 'ketoan', 'quanly'].map(as));

  const shipment = ok(await shop.post('/api/shipments').send({ ...NEW_SHIPMENT, codamount: 200000, declaredvalue: 300000 }), 201);
  const sc = shipment.shipmentcode;
  const pc = shipment.parcels[0].parcelcode;

  const pickup = ok(await dispatch.post('/api/pickup-tasks').send({ shipmentcode: sc, assignedusercode: 'U003', sourcefacilitycode: 'HN01' }), 201);
  ok(await picker.post(`/api/pickup-tasks/${pickup.pickuptaskcode}/result`).send({ pickupresult: 'SUCCESS' }));
  ok(await picker.post(`/api/pickup-tasks/${pickup.pickuptaskcode}/handover`));
  assert.equal(await parcelStatus(pc), 'PICKED_UP');

  ok(await khoHn.post('/api/receipts').send({ parcelcode: pc, facilitycode: 'HN01', pickuptaskcode: pickup.pickuptaskcode }), 201);
  assert.equal(await parcelStatus(pc), 'AT_SOURCE_FACILITY');

  ok(await dispatch.post(`/api/parcels/${pc}/sort`).send({ finalfacilitycode: 'HCM01' }));
  const trip = ok(await dispatch.post('/api/trips').send({ routecode: 'RT004', vehiclecode: 'XE003',
    scheduleddeparture:'2027-01-02T09:00', scheduledarrival:'2027-01-03T19:00' }), 201);
  ok(await dispatch.post(`/api/trips/${trip.tripcode}/parcels`).send({ parcelcode: pc }));
  ok(await dispatch.post(`/api/trips/${trip.tripcode}/ready`));
  ok(await khoHn.post(`/api/trips/${trip.tripcode}/load`).send({ parcelcode: pc }));
  ok(await khoHn.post(`/api/trips/${trip.tripcode}/depart`));
  assert.equal(await parcelStatus(pc), 'IN_TRANSIT');
  ok(await khoHcm.post(`/api/trips/${trip.tripcode}/arrive`));
  ok(await khoHcm.post(`/api/trips/${trip.tripcode}/receive`).send({ parcelcode: pc }));
  assert.equal(await parcelStatus(pc), 'AT_DESTINATION');

  const request = {parcelcode:pc, returnfacilitycode:'HN01', returnreason:'Đổi ý', returnaddress:'Hà Nội', returnfee:42000};
  const cancelled = ok(await dispatch.post('/api/returns').send(request),201);
  ok(await dispatch.post('/api/returns/'+cancelled.returnrequestcode+'/cancel').send({reason:'Giao tiếp'}));
  const rejected = ok(await dispatch.post('/api/returns').send(request),201);
  ok(await mgr.post('/api/returns/'+rejected.returnrequestcode+'/decide').send({decision:'REJECTED'}));

  const task = ok(await dispatch.post('/api/delivery-tasks').send({ parcelcode: pc, shipperusercode: 'U007' }), 201);
  assert.equal(await parcelStatus(pc), 'OUT_FOR_DELIVERY');
  const delivered = ok(await shipper.post(`/api/delivery-tasks/${task.deliverytaskcode}/attempts`)
    .send({ deliveryresult: 'SUCCESS', deliveryproof: 'Ảnh ký nhận', amountcollected: 200000 }), 201);
  assert.equal(await parcelStatus(pc), 'DELIVERED');
  const cod = delivered.codTransaction;
  assert.equal(cod.amountcollected, 200000);

  const cash = ok(await shipper.post('/api/cash-handovers').send({ codtransactioncode: cod.codtransactioncode, amountsubmitted: 200000 }), 201);
  assert.equal(ok(await acc.post(`/api/cash-handovers/${cash.cashhandovercode}/confirm`)).handoverstatus, 'CONFIRMED');

  const settlement = ok(await acc.post('/api/settlements').send({ shopcode: 'SHOP001', shipmentcodes: [sc] }), 201);
  assert.equal(shipment.estimatedshippingfee, 30000);
  assert.equal(settlement.amountpayable, 170000);
  assert.equal(settlement.returnfeedeductions, 0);
  ok(await acc.post(`/api/settlements/${settlement.settlementcode}/submit`));
  assert.equal(ok(await mgr.post(`/api/settlements/${settlement.settlementcode}/approve`)).settlementstatus, 'APPROVED');
  const paid = ok(await acc.post(`/api/settlements/${settlement.settlementcode}/paid`));
  assert.equal(paid.settlementstatus, 'PAID');
  assert.equal(paid.amountpaid, 170000);
  assert.equal(paid.payout.provider, 'sandbox');
  assert.equal(paid.payout.status, 'SUCCEEDED');

  const tracking = ok(await api().post('/api/public/tracking').send({ code: sc, receiverphone: NEW_SHIPMENT.receiverphone }));
  assert.equal(tracking.shipmentstatus, 'DELIVERED');
  assert.ok(tracking.events.length >= 7, `only ${tracking.events.length} public events`);
});
