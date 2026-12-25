import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, resetDb } from './helpers.js';
import { pool } from '../src/db.js';
import { quote, defaultPolicy } from '../src/lib/pricing.js';
import { NEW_SHIPMENT } from './fixtures.js';

before(() => resetDb());
after(() => pool.end());

function data(res, status=200) {
  assert.equal(res.status, status, JSON.stringify(res.body.error));
  return res.body.data;
}

test('tariff rounds up per parcel and supports a custom divisor and SLA', () => {
  const tariff = defaultPolicy({ FEE_LOCAL_VND:'10000', EXTRA_LOCAL_VND:'1000', SLA_LOCAL_HOURS:'10', VOLUME_DIVISOR:'8000' });
  const p = NEW_SHIPMENT;
  assert.deepEqual(quote(' HN','hn',[p,{...p,weight:1.01}],tariff), { zone:'local',billablekg:3,fee:12000,hours:10 });
  assert.throws(()=>defaultPolicy({ VOLUME_DIVISOR:'0' }));
  assert.throws(()=>quote('HN','HCM',[{...p,width:0}]));
});

test('preview, persisted tariff, address edit and measured weight reprice the same order', async () => {
  const shop = await as('shop.an');
  const preview = data(await shop.post('/api/shipments/quote').send({...NEW_SHIPMENT,actualweight:50}));
  assert.equal(preview.fee,30000);
  const s = data(await shop.post('/api/shipments').send({...NEW_SHIPMENT,estimatedshippingfee:1}),201);
  assert.equal(s.estimatedshippingfee,preview.fee);
  assert.equal(Date.parse(s.deliverydueat)-Date.parse(s.createddate),72*3600000);
  const path='/api/shipments/'+s.shipmentcode;
  const old=process.env.FEE_LOCAL_VND;
  process.env.FEE_LOCAL_VND='99000';
  try {
    const local=data(await shop.patch(path).send({...NEW_SHIPMENT,receiverprovincecode:'HN',receiverdistrictcode:'BD'}));
    assert.equal(local.actualshippingfee,18000);
    assert.equal(Date.parse(local.deliverydueat)-Date.parse(local.createddate),24*3600000);
  } finally {
    if(old===undefined) delete process.env.FEE_LOCAL_VND; else process.env.FEE_LOCAL_VND=old;
  }
  const pc=s.parcels[0].parcelcode;
  const pickup=data(await (await as('dieuphoi')).post('/api/pickup-tasks').send({ shipmentcode:s.shipmentcode, assignedusercode:'U003', sourcefacilitycode:'HN01' }),201);
  const picker=await as('layhang'), wh=await as('kho.hn');
  data(await picker.post('/api/pickup-tasks/'+pickup.pickuptaskcode+'/result').send({pickupresult:'SUCCESS'}));
  data(await picker.post('/api/pickup-tasks/'+pickup.pickuptaskcode+'/handover'));
  const receipt = {parcelcode:pc,facilitycode:'HN01',pickuptaskcode:pickup.pickuptaskcode};
  await wh.post('/api/receipts').send({...receipt,actualweight:3}).expect(422);
  data(await wh.post('/api/receipts').send({...receipt,actualweight:3,actuallength:10,actualwidth:10,actualheight:10}),201);
  assert.equal(data(await shop.get(path)).actualshippingfee,21000);
  data(await wh.post('/api/parcels/'+pc+'/measure').send({actualweight:4,actuallength:10,actualwidth:10,actualheight:10}));
  const final=data(await shop.get(path));
  assert.equal(final.estimatedshippingfee,18000);
  assert.equal(final.actualshippingfee,24000);
  const sorted = data(await wh.post('/api/parcels/'+pc+'/sort').send({}));
  assert.equal(sorted.parcelstatus,'AT_DESTINATION');
  assert.equal(sorted.nextroutecode,null);
  await wh.post('/api/parcels/'+pc+'/sort').send({}).expect(200);
  const transitions = await pool.query("SELECT * FROM tracking_events WHERE parcelcode=$1 AND newstatus='AT_DESTINATION' AND ispublic",[pc]);
  assert.equal(transitions.rowCount,1);
  await (await as('dieuphoi')).post('/api/delivery-tasks').send({parcelcode:pc,shipperusercode:'U008'}).expect(201);
});

test('keyset pages cover every visible shipment once and keep all its parcels', async () => {
  const shop=await as('shop.an');
  const full=data(await shop.get('/api/workspace'));
  assert.equal(data(await shop.get('/api/workspace?history=none')).tracking.length,0);
  const order=full.shipments[0].shipmentcode;
  const focused=data(await shop.get('/api/workspace?shipment='+order));
  assert.ok(focused.tracking.length>0 && focused.tracking.every(e=>e.shipmentcode===order));
  const ids=[], parts=[];
  let next='';
  do {
    const page=data(await shop.get('/api/workspace?limit=2&after='+encodeURIComponent(next)));
    assert.ok(page.shipments.length<=2);
    assert.ok(page.shipments.every(s=>s.shopcode==='SHOP001'));
    assert.ok(page.parcels.every(p=>page.shipments.some(s=>s.shipmentcode===p.shipmentcode)));
    assert.equal(page.codTransactions.length,0);
    ids.push(...page.shipments.map(s=>s.shipmentcode));
    parts.push(...page.parcels.map(p=>p.parcelcode));
    next=page.next;
    assert.ok(ids.length<=full.shipments.length);
  } while(next);
  assert.deepEqual(ids,full.shipments.map(s=>s.shipmentcode));
  assert.deepEqual(parts.sort(),full.parcels.map(p=>p.parcelcode).sort());
  data(await shop.get('/api/workspace?limit=-1'),422);
});

test('SQL dashboard and workspace support all roles, with owner-specific results', async () => {
  for (const name of ['shop.an','dieuphoi','layhang','kho.hn','shipper.hcm','ketoan','quanly','quantri']) {
    const actor=await as(name);
    const d=data(await actor.get('/api/dashboard?from=2026-12-01&to=2026-12-31'));
    const w=data(await actor.get('/api/workspace'));
    assert.ok(d.metrics.total<=w.shipments.length);
    assert.ok(d.activity.length<=6);
    assert.ok(d.queue.length<=100);
    assert.equal(d.metrics.total,d.series.reduce((n,x)=>n+x.count,0));
    if (name==='shipper.hcm') assert.ok(w.deliveryTasks.every(t=>t.shipperusercode==='U007'));
    if (name==='shop.an') assert.equal(d.finance,null);
  }
});

test('KPI uses Vietnam creation date, excludes cancellations and counts exact deadline as on time', async () => {
  const manager=await as('quanly');
  await pool.query(`UPDATE shipments SET createddate='2025-02-28T17:00:00Z',
    shipmentstatus=CASE right(shipmentcode,1) WHEN '1' THEN 'DELIVERED' WHEN '2' THEN 'DELIVERED'
      WHEN '3' THEN 'CANCELLED' WHEN '4' THEN 'RETURNED' ELSE 'IN_PROGRESS' END,
    deliverydueat='2025-03-01T17:00:00Z', deliveredat=CASE WHEN right(shipmentcode,1)='1'
    THEN '2025-03-01T17:00:00Z'::timestamptz ELSE '2025-03-01T17:00:01Z'::timestamptz END
    WHERE shipmentcode BETWEEN 'VD20261208001' AND 'VD20261208005'`);
  const filter='?from=2025-03-01&to=2025-03-01';
  const r=data(await manager.get('/api/reports/summary'+filter));
  const d=data(await manager.get('/api/dashboard'+filter));
  assert.deepEqual(d.metrics,r.kpi);
  assert.equal(r.kpi.deliveryRate,66.67);
  assert.equal(r.kpi.onTimeRate,50);
  assert.equal(r.kpi.overdue,1);
  assert.equal(data(await manager.get('/api/dashboard?to=2025-02-28')).metrics.deliveryRate,null);
  data(await manager.get('/api/reports/summary?from=2026-02-29'),422);
});

test('bank simulator preserves approval after failure and reconciles only one pending reference', async () => {
  const acc=await as('ketoan'), mgr=await as('quanly');
  const path='/api/settlements/DS002';
  data(await acc.post(path+'/submit'));
  const batch=data(await mgr.post(path+'/approve'));
  data(await mgr.post(path+'/paid'),403);
  try {
    process.env.PAYOUT_SANDBOX_RESULT='FAILED';
    const failed=data(await acc.post(path+'/paid').set('Idempotency-Key','fail'));
    assert.equal(failed.settlementstatus,'APPROVED');
    assert.equal(failed.payout.status,'FAILED');
    assert.equal(failed.amountpaid,0);
    process.env.PAYOUT_SANDBOX_RESULT='PENDING';
    const send=()=>acc.post(path+'/paid').set('Idempotency-Key','pending').send({amount:1});
    const [a,b]=await Promise.all([send(),send()]);
    const pending=data(a);
    assert.equal(pending.payout.reference,data(b).payout.reference);
    assert.equal(pending.payout.amount,batch.amountpayable);
    assert.equal(pending.settlementstatus,'APPROVED');
    data(await acc.post(path+'/paid'),409);
    data(await acc.post(path+'/dispute').send({reason:'hold'}),409);
    process.env.PAYOUT_SANDBOX_LOOKUP_RESULT='SUCCEEDED';
    const paid=data(await acc.post(path+'/payout-check'));
    assert.equal(paid.payout.reference,pending.payout.reference);
    assert.equal(paid.settlementstatus,'PAID');
    assert.equal(paid.amountpaid,batch.amountpayable);
    data(await acc.post(path+'/paid'),409);
    const history=await pool.query("SELECT status FROM payout_attempts WHERE settlementcode='DS002' ORDER BY requestedat");
    assert.deepEqual(history.rows.map(x=>x.status),['FAILED','SUCCEEDED']);
  } finally { process.env.PAYOUT_SANDBOX_RESULT='SUCCEEDED'; delete process.env.PAYOUT_SANDBOX_LOOKUP_RESULT; }
});
