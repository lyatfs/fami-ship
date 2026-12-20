import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {as,resetDb} from './helpers.js';
import {pool} from '../src/db.js';
import {NEW_SHIPMENT} from './fixtures.js';
before(()=>resetDb());after(()=>pool.end());
test('T21: concurrent confirmation and retry after a lost response create exactly one shipment', async () => {
  const shop = await as('shop.an');
  const body = { ...NEW_SHIPMENT, weight: '0.50', codamount: '420000' };
  const send = () => shop.post('/api/shipments').set('Idempotency-Key', 'confirm-1').send(body);
  const [first, second] = await Promise.all([send(), send()]);
  const code = first.body.data.shipmentcode;
  for (const result of [first, second, await send()]) {
    assert.equal(result.status, 201);
    assert.equal(result.body.data.shipmentcode, code);
    assert.equal(result.body.data.codamount, 420000);
  }
  const { rows } = await pool.query(`SELECT
    (SELECT count(*) FROM shipments WHERE codamount=420000 AND shipmentcode=$1) AS shipments,
    (SELECT count(*) FROM parcels WHERE shipmentcode=$1 AND weight=0.5) AS parcels,
    (SELECT count(*) FROM tracking_events WHERE shipmentcode=$1) AS events,
    (SELECT count(*) FROM audit_logs WHERE entity=$1 AND action='createShipment') AS audits,
    (SELECT response FROM idempotency_keys WHERE key='confirm-1') AS stored`, [code]);
  assert.deepEqual(rows[0], { shipments: 1, parcels: 1, events: 1, audits: 1, stored: { shipmentcode: code } });
});

test('T22: conflict, revoked permission, inactive shop and changed scope block replay', async () => {
  const shop = await as('shop.an');
  const send = body => shop.post('/api/shipments').set('Idempotency-Key', 'confirm-2').send(body);
  await send(NEW_SHIPMENT).expect(201);
  await send({ ...NEW_SHIPMENT, codamount: 1 }).expect(409);
  try {
    await pool.query("DELETE FROM role_permissions WHERE rolecode='SHOP' AND permissioncode='page:shipments'");
    await send(NEW_SHIPMENT).expect(403);
    await pool.query("INSERT INTO role_permissions(rolecode,permissioncode) VALUES ('SHOP','page:shipments')");
    await pool.query("UPDATE shops SET cooperationstatus='INACTIVE' WHERE shopcode='SHOP001'");
    await send(NEW_SHIPMENT).expect(409);
    await pool.query("UPDATE user_shops SET shopcode='SHOP002' WHERE usercode='U001'");
    const res = await send(NEW_SHIPMENT).expect(404);
    assert.equal(res.body.data, undefined);
  } finally {
    await resetDb();
  }
});

test('confirmation requires valid form values and current pickup and delivery areas', async () => {
  const shop = await as('shop.an');
  const send = patch => shop.post('/api/shipments').send({ ...NEW_SHIPMENT, ...patch });
  for (const field of Object.keys(NEW_SHIPMENT)) await send({ [field]: undefined }).expect(422);
  for (const patch of [{ codamount: '' }, { codamount: 1.5 }, { declaredvalue: '1e3' }, { weight: 0.505 },
    { height: 1.5 }, { width: 1e8 }, { receiverprovincecode: 'NONE' }, { shippingfeepayer: 'OTHER' }]) {
    await send(patch).expect(422);
  }
  await pool.query("UPDATE service_areas SET districtcode='Q3' WHERE serviceareacode='HCM'");
  await send({}).expect(422);
  await send({ receiverdistrictcode: 'Q3' }).expect(201);
  await pool.query("UPDATE service_areas SET serviceareatype='DELIVERY' WHERE serviceareacode='HN'");
  await send({ receiverdistrictcode: 'Q3' }).expect(422);
});

