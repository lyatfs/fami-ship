import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyShipmentDraft} from '../dist/shipment-draft.js';
import {apiRequest} from '../dist/api.js';
const form=values=>({elements:{namedItem:key=>values[key]}});
test('applying drafts preserves user edits including dependent area/address fields',()=>{
 const values=Object.fromEntries(Object.entries({receivername:'Đã sửa',receiverprovincecode:'HN',receiverdistrictcode:'BD',receiveraddress:'Nhà mới',deliveryaddress:'Nhà mới',codamount:'420000',weight:''}).map(([key,value])=>[key,{value}]));
 const result=applyShipmentDraft(form(values),{receivername:'An',receiverprovincecode:'HCM',receiverdistrictcode:'Q1',receiveraddress:'Cũ',deliveryaddress:'Cũ',codamount:450000,weight:.5,sendername:'forged'},new Set(['receivername','receiverdistrictcode','receiveraddress','codamount']));
 assert.equal(values.receivername.value,'Đã sửa');assert.equal(values.receiverprovincecode.value,'HN');assert.equal(values.receiverdistrictcode.value,'BD');assert.equal(values.deliveryaddress.value,'Nhà mới');assert.equal(values.codamount.value,'420000');assert.equal(values.weight.value,'0.5');assert.deepEqual(result.applied,['weight']);
});
test('changing an untouched province clears a stale district if no replacement was resolved',()=>{
 const values={receiverprovincecode:{value:'HN'},receiverdistrictcode:{value:'BD'}};
 applyShipmentDraft(form(values),{receiverprovincecode:'HCM'},new Set());assert.equal(values.receiverdistrictcode.value,'');
});
test('API forwards cancellation and exposes quota metadata',async t=>{
 const controller=new AbortController();
 t.mock.method(globalThis,'fetch',async(_,options)=>{assert.equal(options.signal,controller.signal);return Response.json({error:{code:'AI_QUOTA_EXHAUSTED',message:'Wait',retryAt:'2027-01-01T08:00:00Z',manualEntryAllowed:true,traceId:'test'}},{status:429,headers:{'Retry-After':'60'}});});
 await assert.rejects(apiRequest('/ai/shipment-draft',{token:'test',signal:controller.signal}),e=>e.code==='AI_QUOTA_EXHAUSTED'&&e.retryAfter==='60'&&e.manualEntryAllowed);
});
import {applyShopSenderDefaults} from '../dist/shipment-draft.js';
const senderForm=()=>{const values=Object.fromEntries(['ordersource','externalordercode','sendername','senderphone','senderprovincecode','senderdistrictcode','senderaddress','pickupaddress'].map(k=>[k,{value:''}]));return {values,form:form(values)};};
const shopProfile={shopcode:'S1',cooperationstatus:'ACTIVE',shopname:'Shop A',contactname:'Chị An',contactphone:'0987654321',defaultpickupaddress:'Địa chỉ A',defaultpickupprovincecode:'HN',defaultpickupdistrictcode:'BD',defaultordersource:'SHOP_WEB'};
test('sender defaults use only the logged-in shop and never invent an external order code',()=>{
 const f=senderForm();const result=applyShopSenderDefaults(f.form,{role:'SHOP',shops:['S1']},[{...shopProfile,shopcode:'S2',contactname:'Other'},shopProfile]);
 assert.equal(f.values.sendername.value,'Chị An');assert.equal(f.values.senderphone.value,'0987654321');assert.equal(f.values.ordersource.value,'SHOP_WEB');assert.equal(f.values.senderprovincecode.value,'HN');assert.equal(f.values.senderdistrictcode.value,'BD');assert.equal(f.values.pickupaddress.value,'Địa chỉ A');assert.equal(f.values.externalordercode.value,'');assert.deepEqual(result.missing,[]);
});
test('sender defaults preserve manual edits and address consistency',()=>{
 const f=senderForm();f.values.sendername.value='Tên sửa';f.values.senderprovincecode.value='HCM';f.values.ordersource.value='SHOPEE';
 applyShopSenderDefaults(f.form,{role:'SHOP',shops:['S1']},[shopProfile],new Set(['sendername','senderprovincecode','ordersource']));
 assert.equal(f.values.sendername.value,'Tên sửa');assert.equal(f.values.ordersource.value,'SHOPEE');assert.equal(f.values.senderprovincecode.value,'HCM');assert.equal(f.values.senderdistrictcode.value,'');assert.equal(f.values.senderaddress.value,'');
});
test('incomplete shop profiles report missing data without borrowing another shop details',()=>{
 const f=senderForm();const result=applyShopSenderDefaults(f.form,{role:'SHOP',shops:['S1']},[{shopcode:'S1',shopname:'Shop A',cooperationstatus:'ACTIVE'},{...shopProfile,shopcode:'S2'}]);
 assert.equal(f.values.sendername.value,'Shop A');assert.equal(f.values.ordersource.value,'MANUAL');assert.equal(f.values.senderphone.value,'');assert.ok(result.missing.includes('điện thoại người gửi'));
 const other=senderForm();applyShopSenderDefaults(other.form,{role:'MANAGER',shops:['S1']},[shopProfile]);assert.equal(other.values.sendername.value,'');
});
