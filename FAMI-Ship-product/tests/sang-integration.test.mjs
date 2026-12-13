import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../dist/data.js';
import { perform } from '../dist/core.js';

test('warehouse receipt UI path records failed delivery return confirmation',()=>{
  const state=createSeed();
  const task=state.deliveryTasks.find(t=>t.taskstatus==='FAILED'&&state.parcels.find(p=>p.parcelcode===t.parcelcode)?.parcelstatus==='DELIVERY_FAILED');
  const parcel=state.parcels.find(p=>p.parcelcode===task.parcelcode);
  const user=state.users.find(u=>u.role==='WAREHOUSE'&&u.facilities.includes(parcel.finalfacilitycode));
  const next=perform(state,user,'receiptConfirm',{parcelcode:parcel.parcelcode,facilitycode:parcel.finalfacilitycode,reconciliationresult:'MATCHED'}).state;
  const returned=next.deliveryTasks.find(t=>t.deliverytaskcode===task.deliverytaskcode);
  assert.equal(returned.returnedtofacilitybyusercode,user.usercode);
  assert.ok(returned.returnedtofacilityat);
  assert.equal(next.parcels.find(p=>p.parcelcode===parcel.parcelcode).parcelstatus,'AT_DESTINATION');
});

test('receipt mismatch must not release failed parcel for redelivery',()=>{
  const state=createSeed();
  const parcel=state.parcels.find(p=>p.parcelstatus==='DELIVERY_FAILED');
  const user=state.users.find(u=>u.role==='WAREHOUSE'&&u.facilities.includes(parcel.finalfacilitycode));
  const next=perform(state,user,'receiptConfirm',{parcelcode:parcel.parcelcode,facilitycode:parcel.finalfacilitycode,reconciliationresult:'MISSING'}).state;
  assert.equal(next.parcels.find(p=>p.parcelcode===parcel.parcelcode).parcelstatus,'DELIVERY_FAILED');
  const receipt=next.receipts.at(-1);
  const resolved=perform(next,user,'resolveReceipt',{warehousereceiptcode:receipt.warehousereceiptcode,resolution:'Đã tìm và kiểm đếm đủ'}).state;
  const task=[...resolved.deliveryTasks].reverse().find(t=>t.parcelcode===parcel.parcelcode&&t.taskstatus==='FAILED');
  assert.equal(task.returnedtofacilitybyusercode,user.usercode);
  assert.ok(task.returnedtofacilityat);
});
