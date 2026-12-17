import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const count = async (sql, params) => (await pool.query(sql, params)).rowCount;

test('a fully allocated COD cannot be handed over again', async () => {
  const res = await (await as('shipper.hcm')).post('/api/cash-handovers').send({ codtransactioncode: 'COD009', amountsubmitted: 1000 });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.message, 'Giao dịch COD này đã được phân bổ đủ.');
});

test('a shipper cannot hand over another shipper COD', async () => {
  assert.equal((await (await as('shipper.hn')).post('/api/cash-handovers').send({ codtransactioncode: 'COD018', amountsubmitted: 1000 })).status, 404);
});

test('confirming a short handover records a discrepancy once', async () => {
  const acc = await as('ketoan');
  const res = await acc.post('/api/cash-handovers/NT002/confirm');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.handoverstatus, 'DISCREPANCY');
  assert.equal(res.body.data.confirmedbyusercode, 'U009');
  assert.equal((await acc.post('/api/cash-handovers/NT002/confirm')).status, 409);
});

test('concurrent requests with one Idempotency-Key record a single handover', async () => {
  const shipper = await as('shipper.hcm');
  const before = await count(`SELECT 1 FROM cash_handover_details WHERE codtransactioncode='COD018'`);
  const blocker = await pool.connect();
  await blocker.query('BEGIN');
  await blocker.query(`SELECT 1 FROM cod_transactions WHERE codtransactioncode='COD018' FOR UPDATE`);
  const send = () => shipper.post('/api/cash-handovers').set('Idempotency-Key', 'nop-race').send({ codtransactioncode: 'COD018', amountsubmitted: 1000 });
  const both = Promise.all([send(), send()]);
  await new Promise(r => setTimeout(r, 300));
  await blocker.query('COMMIT');
  blocker.release();
  const [a, b] = await both;
  assert.deepEqual([a.status, b.status], [201, 201], JSON.stringify([a.body, b.body]));
  assert.equal(a.body.data.cashhandovercode, b.body.data.cashhandovercode);
  assert.equal(await count(`SELECT 1 FROM cash_handover_details WHERE codtransactioncode='COD018'`), before + 1);
});

test('Idempotency-Key replays the same handover and rejects a different body', async () => {
  const shipper = await as('shipper.hcm');
  const send = body => shipper.post('/api/cash-handovers').set('Idempotency-Key', 'nop-1').send(body);
  const first = await send({ codtransactioncode: 'COD018', amountsubmitted: 20000 });
  assert.equal(first.status, 201);
  const again = await send({ codtransactioncode: 'COD018', amountsubmitted: 20000 });
  assert.equal(again.status, 201);
  assert.equal(again.body.data.cashhandovercode, first.body.data.cashhandovercode);
  assert.equal(await count(`SELECT 1 FROM cash_handover_details WHERE codtransactioncode='COD018'`), 3);
  assert.equal((await send({ codtransactioncode: 'COD018', amountsubmitted: 1 })).status, 409);
});

test('an over-long Idempotency-Key is rejected before anything is written', async () => {
  const res = await (await as('ketoan')).post('/api/cash-handovers/NT001/confirm').set('Idempotency-Key', 'k'.repeat(129));
  assert.equal(res.status, 422);
});

test('a zero-COD shipment still enters settlement for its shipping fee', async () => {
  const res = await (await as('ketoan')).post('/api/settlements').send({ shopcode: 'SHOP001', shipmentcodes: ['VD20261208021'], settlementperiod: '12/2026' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.details[0].codtransactioncode, null);
  assert.equal(res.body.data.totalcod, 0);
  assert.equal(res.body.data.shopreceivable, 25000);
});

test('an undelivered shipment cannot be settled', async () => {
  const res = await (await as('ketoan')).post('/api/settlements').send({ shopcode: 'SHOP001', shipmentcodes: 'VD20261208001' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.message, 'VD20261208001 chưa hoàn tất giao để đối soát.');
});

test('a shop cannot open another shop settlement', async () => {
  assert.equal((await (await as('shop.an')).get('/api/settlements/DS002')).status, 404);
});

test('approval locks shipments so a second batch cannot be approved', async () => {
  const acc = await as('ketoan');
  const mgr = await as('quanly');
  const second = await acc.post('/api/settlements').send({ shopcode: 'SHOP003', shipmentcodes: ['VD20261208018'] });
  assert.equal(second.status, 201);
  assert.equal((await acc.post('/api/settlements/DS002/submit')).status, 200);
  const approved = await mgr.post('/api/settlements/DS002/approve');
  assert.equal(approved.body.data.settlementstatus, 'APPROVED');
  assert.equal(await count(`SELECT 1 FROM settlement_locks WHERE settlementcode='DS002'`), 1);

  const code = second.body.data.settlementcode;
  await acc.post(`/api/settlements/${code}/submit`);
  const dup = await mgr.post(`/api/settlements/${code}/approve`);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.message, 'Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');

  const paid = await acc.post('/api/settlements/DS002/paid');
  assert.equal(paid.body.data.settlementstatus, 'PAID');
  assert.equal(paid.body.data.amountpaid, paid.body.data.amountpayable);
});

test('a shop can dispute its own settlement', async () => {
  const shop = await as('shop.an');
  const list = await shop.get('/api/settlements');
  const own = list.body.data.find(s => s.settlementstatus === 'DRAFT');
  assert.equal((await shop.post(`/api/settlements/${own.settlementcode}/dispute`).send({ reason: '' })).status, 422);
  const res = await shop.post(`/api/settlements/${own.settlementcode}/dispute`).send({ reason: 'Sai phí' });
  assert.equal(res.body.data.settlementstatus, 'DISPUTED');
});

test('COD list follows the role permission switch', async () => {
  const shipper = await as('shipper.hcm');
  const before = await shipper.get('/api/cod');
  assert.equal(before.status, 200);
  assert.ok(before.body.data.every(c => c.shipperusercode === 'U007'));
  await (await as('quantri')).put('/api/roles/SHIPPER/permissions').send({ page: 'cod', allowed: false });
  assert.equal((await shipper.get('/api/cod')).status, 403);
});
