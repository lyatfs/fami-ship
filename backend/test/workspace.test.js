import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, resetDb } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

test('workspace contains persisted product data in the UI shape', async () => {
  const res = await (await as('quantri')).get('/api/workspace');
  assert.equal(res.status, 200);
  const state = res.body.data;
  assert.equal(state.version, 2);
  assert.equal(state.shipments.length, 21);
  assert.ok(state.parcels.length > 0);
  assert.ok(state.serviceAreas.length > 0);
  assert.ok(state.pickupTaskParcels.length > 0);
  assert.ok(state.trips.every(t => Array.isArray(t.parcels)));
  assert.ok(state.cashHandovers.every(h => Array.isArray(h.details)));
});

test('shop workspace excludes other shops and finance records', async () => {
  const res = await (await as('shop.an')).get('/api/workspace');
  assert.equal(res.status, 200);
  const state = res.body.data;
  assert.deepEqual(state.shops.map(s => s.shopcode), ['SHOP001']);
  assert.ok(state.shipments.length > 0);
  assert.ok(state.shipments.every(s => s.shopcode === 'SHOP001'));
  assert.ok(state.parcels.every(p => state.shipments.some(s => s.shipmentcode === p.shipmentcode)));
  assert.deepEqual(state.codTransactions, []);
  assert.deepEqual(state.cashHandovers, []);
  assert.ok(state.users.every(u => u.usercode === 'U001' || !('username' in u)));
});

test('shipper workspace contains only assigned parcels and their tasks', async () => {
  const res = await (await as('shipper.hcm')).get('/api/workspace');
  assert.equal(res.status, 200);
  const state = res.body.data;
  assert.ok(state.deliveryTasks.length > 0);
  assert.ok(state.deliveryTasks.every(t => t.shipperusercode === 'U007'));
  assert.ok(state.parcels.every(p => state.deliveryTasks.some(t => t.parcelcode === p.parcelcode)));
  assert.ok(state.codTransactions.every(c => c.shipperusercode === 'U007'));
});
