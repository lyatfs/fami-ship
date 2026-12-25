import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { resetDb } from './helpers.js';
import { pool } from '../src/db.js';
import { createSeed } from '../seed/demo-data.js';

const s = createSeed();
before(() => resetDb());
after(() => pool.end());

const count = async table => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];

test('row counts match createSeed()', async () => {
  const expected = {
    shops: 5, facilities: 4, routes: 5, vehicles: 3, users: 11,
    shipments: s.shipments.length, parcels: s.parcels.length, tracking_events: s.tracking.length,
    pickup_tasks: s.pickupTasks.length, warehouse_receipts: s.receipts.length, trips: 3,
    delivery_tasks: s.deliveryTasks.length, delivery_attempts: s.deliveryAttempts.length,
    return_requests: 5, return_handovers: 1, incidents: 2, cod_transactions: 2, cash_handovers: 2, settlements: 2,
  };
  assert.equal(expected.shipments, 21);
  assert.equal(expected.parcels, 22);
  for (const [table, n] of Object.entries(expected)) assert.equal(await count(table), n, table);
});

test('stock has a receipt at its actual warehouse and transit follows the last unloaded trip', async () => {
  assert.equal(await count(`parcels p WHERE parcelstatus IN ('AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','AT_DESTINATION')
    AND NOT EXISTS (SELECT FROM warehouse_receipts r WHERE r.parcelcode=p.parcelcode AND r.facilitycode=p.currentfacilitycode AND r.receivedat IS NOT NULL)`),0);
  assert.equal((await one("SELECT currentfacilitycode FROM parcels WHERE parcelcode='K20261208006'")).currentfacilitycode,'DN01');
});

test('shop An Nhiên is seeded', async () => {
  assert.equal((await one(`SELECT shopname FROM shops WHERE shopcode='SHOP001'`)).shopname, 'Cửa hàng An Nhiên');
});

test('shipment status is derived from parcel statuses', async () => {
  assert.equal((await one(`SELECT shipmentstatus FROM shipments WHERE shipmentcode='VD20261208020'`)).shipmentstatus, 'PARTIALLY_DELIVERED');
  assert.equal((await one(`SELECT shipmentstatus FROM shipments WHERE shipmentcode='VD20261208021'`)).shipmentstatus, 'DELIVERED');
});

test('settlement totals are stored', async () => {
  const d = await one(`SELECT codincludedamount FROM settlement_details WHERE settlementcode='DS001'`);
  const st = await one(`SELECT amountpayable FROM settlements WHERE settlementcode='DS001'`);
  assert.equal(st.amountpayable, d.codincludedamount - 25000);
  assert.equal(await count(`settlement_locks WHERE settlementcode='DS001'`), 1);
});

test('demo password is demo123', async () => {
  const u = await one(`SELECT passwordhash FROM users WHERE username='shop.an'`);
  assert.equal(await bcrypt.compare('demo123', u.passwordhash), true);
});

test('status transitions follow the failed-delivery rule', async () => {
  const has = async (from, to) => (await count(`status_transitions WHERE objecttype='Parcel' AND fromstatuscode='${from}' AND tostatuscode='${to}'`)) === 1;
  assert.equal(await has('DELIVERY_FAILED', 'AT_DESTINATION'), true);
  assert.equal(await has('AT_SOURCE_FACILITY', 'AT_DESTINATION'), true);
  assert.equal(await has('DELIVERY_FAILED', 'OUT_FOR_DELIVERY'), false);
});

test('user scopes are linked', async () => {
  assert.equal(await count(`user_facilities WHERE usercode='U006'`), 4);
  assert.equal(await count(`user_shops WHERE usercode='U001' AND shopcode='SHOP001'`), 1);
  assert.equal(await count(`user_service_areas WHERE usercode='U007' AND serviceareacode='HCM'`), 1);
  assert.equal(await count(`role_permissions WHERE rolecode='SHIPPER' AND permissioncode='page:cod'`), 1);
});
