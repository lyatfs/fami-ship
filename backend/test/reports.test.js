import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';
import { createSeed } from '../seed/demo-data.js';

const s = createSeed();
before(() => resetDb());
after(() => pool.end());

test('manager dashboard counts every shipment', async () => {
  const res = await (await as('quanly')).get('/api/dashboard');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.metrics.total, 21);
  assert.ok(res.body.data.finance);
  assert.ok(Array.isArray(res.body.data.queue));
  assert.equal('parcels' in res.body.data, false);
});

test('shop dashboard is limited to the shop and hides finance', async () => {
  const res = await (await as('shop.an')).get('/api/dashboard');
  assert.equal(res.body.data.metrics.total, s.shipments.filter(x => x.shopcode === 'SHOP001').length);
  assert.equal(res.body.data.finance, null);
});

test('accountant summary totals collected COD', async () => {
  const res = await (await as('ketoan')).get('/api/reports/summary');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.codCollected, s.codTransactions.reduce((n, c) => n + c.amountcollected, 0));
  assert.equal(res.body.data.shipments, 21);
});

test('dispatcher summary has no finance figures', async () => {
  const res = await (await as('dieuphoi')).get('/api/reports/summary');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.codCollected, null);
});

test('public tracking hides private events and personal data', async () => {
  const res = await api().post('/api/public/tracking').send({ code: 'VD20261208017', receiverphone: '0910000017' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.shipmentcode, 'VD20261208017');
  const text = JSON.stringify(res.body);
  assert.equal(text.includes('receiverphone'), false);
  assert.equal(text.includes('091000'), false);
  assert.ok(res.body.data.events.every(e => e.newstatus !== 'LOST'));
});

test('public tracking accepts a parcel code', async () => {
  const res = await api().post('/api/public/tracking').send({ code: 'K20261208009', receiverphone: '0910000009' });
  assert.equal(res.body.data.shipmentcode, 'VD20261208009');
});

test('public tracking of an unknown code is 404', async () => {
  const res = await api().post('/api/public/tracking').send({ code: 'KHONGCO', receiverphone: '0910000009' });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.message, 'Không tìm thấy vận đơn.');
});

test('public tracking requires the matching receiver phone', async () => {
  const res = await api().post('/api/public/tracking').send({ code: 'VD20261208009', receiverphone: '0910000017' });
  assert.equal(res.status, 404);
  assert.equal((await api().get('/api/public/tracking/VD20261208009')).status, 404);
});
