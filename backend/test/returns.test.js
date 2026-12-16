import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const parcelStatus = async code => (await pool.query('SELECT parcelstatus FROM parcels WHERE parcelcode=$1', [code])).rows[0].parcelstatus;
const returnStatus = async code => (await pool.query('SELECT returnstatus FROM return_requests WHERE returnrequestcode=$1', [code])).rows[0].returnstatus;

test('return flow from approval to confirmed handover', async () => {
  assert.equal((await (await as('quantri')).post('/api/returns/HH001/decide').send({ decision: 'APPROVED' })).status, 403);
  assert.equal((await (await as('quanly')).post('/api/returns/HH001/decide').send({ decision: 'APPROVED' })).status, 200);
  assert.equal(await parcelStatus('K20261208011'), 'RETURN_APPROVED');
  assert.equal((await (await as('dieuphoi')).post('/api/returns/HH001/depart')).status, 200);
  assert.equal(await parcelStatus('K20261208011'), 'RETURN_IN_TRANSIT');
  const kho = await as('kho.hn');
  assert.equal((await kho.post('/api/returns/HH001/receive')).status, 200);
  assert.equal(await parcelStatus('K20261208011'), 'AT_RETURN_FACILITY');

  assert.equal((await kho.post('/api/returns/HH001/handover').send({ handoverstatus: 'REJECTED', receivedbyname: 'Đại diện Shop' })).status, 200);
  assert.equal(await returnStatus('HH001'), 'AT_RETURN_FACILITY');
  const rejected = await pool.query(`SELECT handoverstatus FROM return_handovers WHERE returnrequestcode='HH001'`);
  assert.deepEqual(rejected.rows.map(r => r.handoverstatus), ['REJECTED']);

  assert.equal((await kho.post('/api/returns/HH001/handover').send({ handoverstatus: 'CONFIRMED', receivedbyname: 'Đại diện Shop' })).status, 200);
  assert.equal(await returnStatus('HH001'), 'COMPLETED');
  assert.equal(await parcelStatus('K20261208011'), 'RETURNED');
  const sh = (await pool.query(`SELECT shipmentstatus FROM shipments WHERE shipmentcode='VD20261208011'`)).rows[0];
  assert.equal(sh.shipmentstatus, 'RETURNED');
});

test('a return can only be requested at the destination warehouse', async () => {
  const res = await (await as('shop.an')).post('/api/returns').send({ parcelcode: 'K20261208006', returnreason: 'Đổi ý' });
  assert.equal(res.status, 409);
});

test('shop creates a return for a parcel at destination', async () => {
  const res = await (await as('dieuphoi')).post('/api/returns').send({ parcelcode: 'K20261208019', returnreason: 'Khách từ chối', returnfee: 15000 });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.returnstatus, 'REQUESTED');
});
