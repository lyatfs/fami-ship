import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftValues, submitShipment } from '../dist/shipment-draft.js';

const draft = { version: 1, status: 'DRAFT', fields: {
  receivername: 'An', receiverprovincecode: 'HN', receiverdistrictcode: 'BD',
  weight: 0.5, codamount: 0, senderphone: 'fake', shopcode: 'OTHER',
}, issues: [] };

test('Only suggestions for untouched shipment fields can be applied', () => {
  const edits = new Set(['receivername', 'receiverprovincecode']);
  assert.deepEqual(draftValues(draft, edits, 'HCM'), { weight: 0.5, codamount: 0 });
  assert.equal(draftValues(draft, edits, 'HN').receiverdistrictcode, 'BD');
  assert.equal(draftValues(draft, new Set(['receiverdistrictcode']), 'DN').receiverprovincecode, 'DN');
});

test('Ambiguous COD requires manual confirmation and never overrides a manual amount', () => {
  const uncertain = { ...draft, fields: { weight: 1 }, issues: [{ field: 'codamount', code: 'COD_UNKNOWN' }] };
  assert.deepEqual(draftValues(uncertain, new Set(), ''), { weight: 1, codamount: '' });
  assert.deepEqual(draftValues(uncertain, new Set(['codamount']), ''), { weight: 1 });
});

test('Split, unsupported and unknown draft versions do not modify the form', () => {
  for (const change of [{ status: 'SPLIT_REQUIRED' }, { status: 'UNSUPPORTED' }, { version: 2 }]) {
    assert.equal(draftValues({ ...draft, ...change }, new Set(), ''), null);
  }
});

test('after a lost response even a changed COD recovers the earlier shipment without a second POST', async () => {
  const memory = new Map();
  const storage = {getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  let key;
  const actor=['U001','SHOP001'];
  const body={quoteid:'q',receivername:'private',codamount:450000};
  await assert.rejects(submitShipment(actor,body,async (path,options)=>{
    key=options.idempotencyKey;
    throw Error('connection lost');
  },storage),/connection lost/);
  assert.ok(key);
  assert.ok(!JSON.stringify([...memory]).includes('private'));
  const result=await submitShipment(actor,{...body,codamount:420000},async path=>{
    assert.equal(path,'/shipments/attempts/'+key);
    return {status:'CREATED',shipmentcode:'VD123'};
  },storage);
  assert.equal(result.shipmentcode,'VD123');
  assert.equal(result.recovered,true);
  assert.equal(memory.size,0);

});
