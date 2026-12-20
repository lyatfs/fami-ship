import { test } from 'node:test';
import assert from 'node:assert/strict';
import { financialRequest, fetchOperations } from '../dist/api.js';

test('finance deduplicates concurrent sends and retries uncertain results with the original key', async () => {
  const previous={fetch:globalThis.fetch, storage:globalThis.sessionStorage};
  const storage=new Map(), calls=[];
  globalThis.sessionStorage={getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)};
  globalThis.fetch=async (path,opts)=>{
    calls.push(opts.headers['Idempotency-Key']);
    if(calls.length===1) throw new Error('Response lost');
    return Response.json({data:{ok:true}});
  };
  try {
    const send=()=>financialRequest('acct','/settlements/DS01/paid',{settlementcode:'DS01'});
    const first=send();
    assert.equal(first,send());
    await assert.rejects(first);
    assert.deepEqual(await send(),{ok:true});
    assert.ok(calls[0]);assert.equal(calls[0],calls[1]);
    await send();
    assert.notEqual(calls[1],calls[2]);
    assert.equal(storage.size,0);
  } finally {
    globalThis.fetch=previous.fetch;
    if(previous.storage===undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage=previous.storage;
  }
});

test('cursor pages reassemble shared trips and settlements without duplicate parents', async () => {
  const page=i=>({next:i===1?'VD01':null,users:[{usercode:'U1'}],cashHandovers:[],tracking:[],
    trips:[{tripcode:'T',parcels:[{position:3-i,parcelcode:'K'+i}]}],
    settlements:[{settlementcode:'D',details:[{shipmentcode:'V'+i}]}]});
  const data=await fetchOperations(async path=>page(path==='/workspace'?1:2));
  assert.equal(data.users.length,1);
  assert.equal(data.trips.length,1);
  assert.deepEqual(data.trips[0].parcels.map(p=>p.parcelcode),['K2','K1']);
  assert.equal(data.settlements[0].details.length,2);
});
