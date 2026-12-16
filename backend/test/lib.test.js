import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb } from './helpers.js';
import { pool, withTx } from '../src/db.js';
import { createSeed } from '../seed/demo-data.js';
import { nextCode } from '../src/lib/codes.js';
import { loadUserProfile } from '../src/lib/users.js';
import { parcelScope } from '../src/lib/scope.js';
import { canView } from '../src/lib/access.js';
import { setParcelStatus } from '../src/lib/events.js';
import { parseListQuery } from '../src/lib/list.js';

const s = createSeed();
before(() => resetDb());
after(() => pool.end());

test('nextCode continues the app numbering', async () => {
  await withTx(async c => {
    assert.equal(await nextCode(c, 'shipments', 'shipmentcode', 'VD20261216'), 'VD20261216022');
    assert.equal(await nextCode(c, 'parcels', 'parcelcode', 'K20261216'), 'K20261216023');
    const te = await nextCode(c, 'tracking_events', 'trackingeventcode', 'TE');
    assert.equal((await c.query('SELECT 1 FROM tracking_events WHERE trackingeventcode=$1', [te])).rowCount, 0);
  });
});

test('loadUserProfile returns the app user shape', async () => {
  const u = await loadUserProfile(pool, 'U006');
  assert.equal(u.role, 'DISPATCH');
  assert.deepEqual([...u.facilities].sort(), ['CT01', 'DN01', 'HCM01', 'HN01']);
  assert.equal('passwordhash' in u, false);
});

async function scopedParcels(usercode) {
  const user = await loadUserProfile(pool, usercode);
  const scope = parcelScope(user, 'p');
  const { rows } = await pool.query(`SELECT p.parcelcode FROM parcels p WHERE ${scope.sql}`, scope.params);
  return rows.map(r => r.parcelcode).sort();
}

test('parcelScope limits a shop account to its shop', async () => {
  const shop1 = new Set(s.shipments.filter(x => x.shopcode === 'SHOP001').map(x => x.shipmentcode));
  assert.deepEqual(await scopedParcels('U001'), s.parcels.filter(p => shop1.has(p.shipmentcode)).map(p => p.parcelcode).sort());
});

test('parcelScope limits warehouse staff to parcels held in their facility', async () => {
  assert.deepEqual(await scopedParcels('U004'), s.parcels.filter(p => p.currentfacilitycode === 'HN01').map(p => p.parcelcode).sort());
});

test('parcelScope limits a shipper to parcels on their delivery tasks', async () => {
  const mine = new Set(s.deliveryTasks.filter(t => t.shipperusercode === 'U007').map(t => t.parcelcode));
  assert.deepEqual(await scopedParcels('U007'), [...mine].sort());
});

test('canView follows the page matrix', async () => {
  assert.equal(await canView(pool, await loadUserProfile(pool, 'U011'), 'cod'), false);
  assert.equal(await canView(pool, await loadUserProfile(pool, 'U009'), 'cod'), true);
});

test('setParcelStatus records tracking and recomputes the shipment status', async () => {
  const before = (await pool.query('SELECT count(*)::int n FROM tracking_events')).rows[0].n;
  await withTx(async c => {
    const parcel = (await c.query(`SELECT * FROM parcels WHERE parcelcode='K20261208008'`)).rows[0];
    await setParcelStatus(c, { parcel, status: 'DELIVERED', user: { usercode: 'U007' }, note: 'test' });
  });
  const sh = (await pool.query(`SELECT shipmentstatus FROM shipments WHERE shipmentcode='VD20261208008'`)).rows[0];
  assert.equal(sh.shipmentstatus, 'DELIVERED');
  assert.equal((await pool.query('SELECT count(*)::int n FROM tracking_events')).rows[0].n, before + 2);
});

test('parseListQuery clamps paging', () => {
  assert.deepEqual([parseListQuery({ page: '0', pageSize: '100000' }).page, parseListQuery({ page: '0', pageSize: '100000' }).pageSize], [1, 100]);
  assert.equal(parseListQuery({}).pageSize, 20);
  assert.equal(parseListQuery({ page: 'abc' }).page, 1);
});

test('nextCode keeps counting past 999', async () => {
  await withTx(async c => {
    const copy = code => c.query(`INSERT INTO tracking_events SELECT (jsonb_populate_record(NULL::tracking_events,
      to_jsonb(t) || jsonb_build_object('trackingeventcode', $1::text))).* FROM tracking_events t LIMIT 1`, [code]);
    await copy('TE999');
    await copy('TE1000');
    const next = await nextCode(c, 'tracking_events', 'trackingeventcode', 'TE');
    assert.ok(Number(next.slice(2)) > 1000, next);
    assert.equal((await c.query('SELECT 1 FROM tracking_events WHERE trackingeventcode=$1', [next])).rowCount, 0);
    await c.query('ROLLBACK');
    await c.query('BEGIN');
  });
});
