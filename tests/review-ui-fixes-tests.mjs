import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createSeed, ROLE_NAMES } from '../dist/data.js';
import * as core from '../dist/core.js';
import { dashboardData } from '../dist/dashboard.js';
import { serializeCSV } from '../dist/csv.js';

const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/\binitialize\(\);\s*$/, '');
const decode=value=>String(value).replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
function controls(html,overrides={}) {
  const values=[];
  for(const match of html.matchAll(/<(input|select|textarea)\b([^>]*)(?:>([\s\S]*?)<\/\1>|>)/g)) {
    const [,tag,attrs,body='']=match,name=attrs.match(/\bname="([^"]*)"/)?.[1];
    if(!name||/\bdisabled\b/.test(attrs))continue;
    let value=attrs.match(/\bvalue="([^"]*)"/)?.[1]||'';
    if(tag==='select') {const choices=[...body.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)];value=(choices.find(x=>/\bselected\b/.test(x[1]))||choices[0])?.[1].match(/\bvalue="([^"]*)"/)?.[1]||'';}
    if(tag==='textarea')value=body;
    values.push([decode(name),Object.hasOwn(overrides,decode(name))?overrides[decode(name)]:decode(value)]);
  }
  return values;
}
function harness(state=createSeed(),usercode='U006') {
  const handlers={},node={addEventListener(){},innerHTML:'',dataset:{},querySelector:()=>null,close(){this.open=false}},storage={getItem:()=>null,setItem(){},removeItem(){}};
  class Form {constructor(entries){this.id='modal-form';this.entries=entries;}matches(){return false;}}
  class Data {constructor(form){this.entries=form.entries;}[Symbol.iterator](){return this.entries[Symbol.iterator]();}}
  let request;
  const context=vm.createContext({mountShipmentPet:()=>({update(){},attach(){},collapse(){}}),...core,apiRequest:(path,{body}={})=>{request={action:node.dataset.action,payload:body,path};return new Promise(()=>{});},ROLE_NAMES,dashboardData,serializeCSV,console,structuredClone,setTimeout:()=>0,clearTimeout,HTMLFormElement:Form,FormData:Data,sessionStorage:storage,localStorage:storage,location:{hash:'#login'},document:{querySelector:()=>node,addEventListener:(type,handler)=>handlers[type]=handler},window:{addEventListener(){}}});
  vm.runInContext(source+'\nthis.uiTest={set(s,u){state=s;user=u;accountUsers=s.users;clearList()},modalSpec,shipmentsPage,pickupsPage,warehousePage,inventoryPage,receivingSources};',context);
  const ui=context.uiTest;ui.set(state,state.users.find(u=>u.usercode===usercode));
  return {ui,change(type,id,updates){const spec=ui.modalSpec(type,id),fields={};for(const [name,value] of controls(spec.fields))fields[name]={value,set innerHTML(html){this.value=controls(`<select name="${name}">${html}</select>`)[0][1];}};node.open=true;node.dataset={action:spec.action,payload:JSON.stringify(spec.payload)};node.querySelector=selector=>fields[selector.match(/\[name=([^\]]+)\]/)?.[1]];for(const [name,value] of Object.entries(updates)){fields[name].value=value;handlers.change({target:{name,value}});}return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));},submit(type,id,overrides){const spec=ui.modalSpec(type,id);node.dataset={action:spec.action,payload:JSON.stringify(spec.payload)};handlers.submit({target:new Form(controls(spec.fields,overrides)),preventDefault(){}});const {action,payload}=request;return JSON.parse(JSON.stringify({action,payload}));}};
}
const select=(html,name)=>html.match(new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`))?.[1]||'';

test('R01: received return at transit can sort, then enter the next trip selector',()=>{
  let state=createSeed();const p=state.parcels[0];Object.assign(p,{parcelstatus:'RETURN_IN_TRANSIT',currentfacilitycode:'DN01',finalfacilitycode:'HCM01'});
  state.returns=[{returnrequestcode:'R-UI',parcelcode:p.parcelcode,returnstatus:'IN_TRANSIT',returnfacilitycode:'HN01'}];
  state.receipts.push({warehousereceiptcode:'PN-UI',parcelcode:p.parcelcode,facilitycode:'DN01',tripcode:'PREVIOUS',receivedat:'2026-12-14T01:00:00Z',reconciliationresult:'MATCHED'});
  state.routes.push({routecode:'DN-HN',sourcefacilitycode:'DN01',destinationfacilitycode:'HN01',routestatus:'ACTIVE',estimatedtraveltime:60});
  const warehouse={...state.users.find(u=>u.usercode==='U004'),facilities:['DN01']};
  const h=harness(state);h.ui.set(state,warehouse);
  assert.match(h.ui.inventoryPage(),/data-modal="sortParcel"/);
  assert.doesNotMatch(h.ui.inventoryPage(),/data-run="releaseHeldParcel"/);
  const sort=h.submit('sortParcel',p.parcelcode,{storagelocation:'A1'});state=core.perform(state,warehouse,sort.action,sort.payload).state;
  state.trips.push({tripcode:'NEXT-UI',routecode:'DN-HN',tripstatus:'PLANNED',parcels:[]});h.ui.set(state,state.users.find(u=>u.usercode==='U006'));
  assert.match(select(h.ui.modalSpec('addTripParcel','NEXT-UI').fields,'parcelcode'),new RegExp(p.parcelcode));
});
test('R03: editing recipient region submits matching receiver and delivery region',()=>{
  const state=createSeed(),s=state.shipments[0],h=harness(state,'U001');
  const result=h.submit('editShipment',s.shipmentcode,{receiverprovincecode:'HN',receiverdistrictcode:'BD',receiveraddress:'Ba Đình',deliveryaddress:'Ba Đình'});
  assert.equal(result.action,'editShipment');
  for(const key of ['receiverprovincecode','deliveryprovincecode'])assert.equal(result.payload[key],'HN');
  for(const key of ['receiverdistrictcode','deliverydistrictcode'])assert.equal(result.payload[key],'BD');
  const edited=core.perform(state,state.users.find(u=>u.usercode==='U001'),result.action,result.payload).state.shipments[0];assert.equal(edited.deliveryprovincecode,'HN');assert.equal(edited.deliverydistrictcode,'BD');
});
test('R04: pickup choices follow active coverage, source scope and worker area',()=>{
  const state=createSeed(),s=state.shipments[0];
  state.users.push({...state.users.find(u=>u.usercode==='U003'),usercode:'OFF',accountstatus:'INACTIVE'},{...state.users.find(u=>u.usercode==='U003'),usercode:'WRONG-AREA',areas:['HCM']});
  state.serviceAreas.push({...state.serviceAreas[0],serviceareacode:'OFF-SA',facilitycode:'DN01',serviceareastatus:'INACTIVE'});
  const fields=harness(state).ui.modalSpec('createPickup',s.shipmentcode).fields;
  assert.match(select(fields,'sourcefacilitycode'),/value="HN01"/);
  assert.doesNotMatch(select(fields,'sourcefacilitycode'),/value="(?:HCM01|DN01)"/);
  assert.doesNotMatch(select(fields,'assignedusercode'),/value="(?:OFF|WRONG-AREA)"/);
  state.facilities.find(f=>f.facilitycode==='HN01').operatingstatus='INACTIVE';
  assert.doesNotMatch(select(harness(state).ui.modalSpec('createPickup',s.shipmentcode).fields,'sourcefacilitycode'),/value="HN01"/);
});
test('R05/R06: pending legacy receipt remains reviewable by Manager without physical receipt options',()=>{
  const state=createSeed();state.receipts.push({warehousereceiptcode:'PENDING-UI',facilitycode:'HN01',reconciliationresult:'PENDING_REVIEW',resolvedat:'old-bug'});
  for(const code of ['U004','U010']) {
    const h=harness(state,code);assert.match(h.ui.warehousePage('PENDING-UI'),/data-modal="resolveReceipt"/);
    if(code==='U010') {const choices=select(h.ui.modalSpec('resolveReceipt','PENDING-UI').fields,'reconciliationresult');assert.match(choices,/value="MISSING"/);assert.doesNotMatch(choices,/value="(?:MATCHED|DAMAGED)"/);assert.doesNotMatch(h.ui.warehousePage(''),/data-modal="receiptConfirm"/);}
  }
});
test('R05: receipt detail displays retained review notes for that receipt only, including unknown scans',()=>{
  const state=createSeed(),p=state.parcels[0];state.receipts.push({warehousereceiptcode:'NOTE-UI',parcelcode:p.parcelcode,facilitycode:'HN01',reconciliationresult:'PENDING_REVIEW'},{warehousereceiptcode:'UNKNOWN-UI',facilitycode:'HN01',reconciliationresult:'PENDING_REVIEW'});
  state.tracking.push({eventtype:'RECEIPT_REVIEW_NOTED',parcelcode:p.parcelcode,note:'Ghi chú phiếu NOTE-UI: Đợi kiểm tra ảnh',occurredat:'2026-12-14T01:00:00Z'}, {eventtype:'RECEIPT_REVIEW_NOTED',parcelcode:p.parcelcode,note:'Ghi chú phiếu OTHER: Không được hiện',occurredat:'2026-12-14T02:00:00Z'});
  state.audit.push({action:'RECEIPT_REVIEW_NOTED',entity:'UNKNOWN-UI',note:'Đang xác minh mã quét',at:'2026-12-14T01:00:00Z'});
  const h=harness(state,'U010');assert.match(h.ui.warehousePage('NOTE-UI'),/Đợi kiểm tra ảnh/);assert.doesNotMatch(h.ui.warehousePage('NOTE-UI'),/Không được hiện/);assert.match(h.ui.warehousePage('UNKNOWN-UI'),/Đang xác minh mã quét/);
});
test('R04: changing assignment region refreshes warehouse and worker choices',()=>{
  const state=createSeed(),p=state.parcels[0];state.shipments.push({...state.shipments[0],shipmentcode:'UI-HCM',pickupprovincecode:'HCM',pickupdistrictcode:'Q1'});state.parcels.push({...p,parcelcode:'UI-HCM-P',shipmentcode:'UI-HCM'});
  state.users.push({...state.users.find(u=>u.usercode==='U003'),usercode:'PICK-HCM',facilities:['HCM01'],areas:['HCM']});
  const result=harness(state).change('createPickup','',{shipmentcode:'UI-HCM'});assert.equal(result.sourcefacilitycode,'HCM01');assert.equal(result.assignedusercode,'PICK-HCM');
  const delivered=state.parcels.find(p=>p.parcelstatus==='AT_DESTINATION'&&p.currentfacilitycode==='HCM01');const choices=select(harness(state).ui.modalSpec('assignDelivery',delivered.parcelcode).fields,'shipperusercode');assert.match(choices,/value="U007"/);assert.doesNotMatch(choices,/value="U008"/);
});
test('R07: Shop can cancel PICKUP_ASSIGNED but cannot edit or cancel picked parcels',()=>{
  const state=createSeed(),s=state.shipments[0],p=state.parcels[0],h=harness(state,'U001');p.parcelstatus='PICKUP_ASSIGNED';
  assert.match(h.ui.shipmentsPage(s.shipmentcode),/data-run="cancelShipment"/);assert.doesNotMatch(h.ui.shipmentsPage(s.shipmentcode),/data-modal="editShipment"/);
  p.parcelstatus='PICKED_UP';assert.doesNotMatch(h.ui.shipmentsPage(s.shipmentcode),/data-run="cancelShipment"/);
});
test('R08: actual modal submit encodes per-parcel results and omits already successful or unselected parcels',()=>{
  const state=createSeed(),p=state.parcels[0],codes=[p.parcelcode,'UI-P2','UI-P3'];state.parcels.push({...p,parcelcode:codes[1]},{...p,parcelcode:codes[2]});
  const task={pickuptaskcode:'LH-UI',shipmentcode:p.shipmentcode,parcelcodes:codes,assignedusercode:'U003',taskstatus:'IN_PROGRESS',sourcefacilitycode:'HN01'};state.pickupTasks.push(task);
  state.pickupTaskParcels=codes.map((parcelcode,i)=>({pickuptaskcode:task.pickuptaskcode,parcelcode,pickupresult:i===0?'SUCCESS':null}));
  const h=harness(state,'U003');const request=h.submit('pickupResult',task.pickuptaskcode,{[`pickupresult:${codes[1]}`]:'FAILED',[`pickupnote:${codes[1]}`]:'Vắng người gửi'});
  assert.deepEqual(request,{action:'pickupResult',payload:{pickuptaskcode:'LH-UI',parcels:[{parcelcode:'UI-P2',pickupresult:'FAILED',note:'Vắng người gửi'}]}});
  assert.match(h.ui.modalSpec('pickupResult',task.pickuptaskcode).fields,/UI-P3/);
  task.handoverstatus='HANDED_OVER';assert.deepEqual(JSON.parse(JSON.stringify(h.ui.receivingSources().find(s=>s.code==='LH-UI').parcelcodes)),[codes[0]]);
});
test('R08: retry shipment selector includes only the unfinished subset after partial pickup',()=>{
  const state=createSeed(),p=state.parcels[0];p.parcelstatus='PICKED_UP';state.parcels.push({...p,parcelcode:'UI-RETRY',parcelstatus:'PICKUP_ASSIGNED'});
  state.pickupTasks.push({pickuptaskcode:'PARTIAL',shipmentcode:p.shipmentcode,parcelcodes:[p.parcelcode,'UI-RETRY'],taskstatus:'PICKED_UP',handoverstatus:'PENDING'});
  state.pickupTaskParcels=[{pickuptaskcode:'PARTIAL',parcelcode:p.parcelcode,pickupresult:'SUCCESS'},{pickuptaskcode:'PARTIAL',parcelcode:'UI-RETRY',pickupresult:'FAILED'}];
  const h=harness(state);assert.match(select(h.ui.modalSpec('createPickup','').fields,'shipmentcode'),new RegExp(p.shipmentcode));assert.match(h.ui.shipmentsPage(p.shipmentcode),/data-modal="createPickup"/);
});
test('R08: two actual form results reach the handler and retry assigns only the failed parcel',()=>{
  let state=createSeed();const parcel=state.parcels[0],second='UI-SECOND';state.parcels.push({...parcel,parcelcode:second});
  const dispatch=state.users.find(u=>u.usercode==='U006'),pickup=state.users.find(u=>u.usercode==='U003');
  state=core.perform(state,dispatch,'createPickup',{shipmentcode:parcel.shipmentcode,sourcefacilitycode:'HN01',assignedusercode:'U003'}).state;
  const task=state.pickupTasks.at(-1),h=harness(state,'U003');
  const request=h.submit('pickupResult',task.pickuptaskcode,{[`pickupresult:${parcel.parcelcode}`]:'SUCCESS',[`pickupresult:${second}`]:'FAILED',[`pickupnote:${second}`]:'Chưa chuẩn bị kiện'});
  assert.equal(request.payload.parcels.length,2);state=core.perform(state,pickup,request.action,request.payload).state;
  assert.equal(state.parcels.find(p=>p.parcelcode===parcel.parcelcode).parcelstatus,'PICKED_UP');assert.equal(state.parcels.find(p=>p.parcelcode===second).parcelstatus,'PICKUP_ASSIGNED');
  const retry=harness(state).submit('createPickup',parcel.shipmentcode,{});state=core.perform(state,dispatch,retry.action,retry.payload).state;
  assert.deepEqual(state.pickupTasks.at(-1).parcelcodes,[second]);
  assert.equal(state.pickupTaskParcels.find(p=>p.pickuptaskcode===task.pickuptaskcode&&p.parcelcode===parcel.parcelcode).pickupresult,'SUCCESS');
});
test('R10: return recipient SENDER survives actual modal submit',()=>{
  const state=createSeed(),h=harness(state),request=h.submit('createReturn','',{returnrecipienttype:'SENDER',returnreason:'Yêu cầu của Shop',returnaddress:'Địa chỉ người gửi'});assert.equal(request.payload.returnrecipienttype,'SENDER');
  const result=core.perform(state,state.users.find(u=>u.usercode==='U006'),request.action,request.payload);assert.equal(result.state.returns.at(-1).returnrecipienttype,'SENDER');
});
test('R11: pickup detail displays handover timestamp',()=>{
  const state=createSeed(),t=state.pickupTasks[0];t.handoverat='2026-12-14T03:12:00.000Z';
  assert.match(harness(state,'U003').ui.pickupsPage(t.pickuptaskcode),new RegExp(core.date(t.handoverat)));
});

test('I01: actual non-pending resolution form completes directly recorded MISSING and preserves later notes',()=>{
  let state=createSeed();
  const run=(code,action,payload)=>state=core.perform(state,state.users.find(u=>u.usercode===code),action,payload).state;
  run('U006','createPickup',{shipmentcode:state.shipments[0].shipmentcode,assignedusercode:'U003',sourcefacilitycode:'HN01'});
  const task=state.pickupTasks.at(-1).pickuptaskcode;
  run('U003','pickupResult',{pickuptaskcode:task,pickupresult:'SUCCESS'});
  run('U003','pickupHandover',{pickuptaskcode:task});
  run('U004','closeReceivingSession',{pickuptaskcode:task,facilitycode:'HN01'});
  const id=state.receipts.at(-1).warehousereceiptcode, manager=state.users.find(u=>u.usercode==='U010');
  assert.equal(state.receipts.at(-1).reconciliationresult,'MISSING');
  const h=harness(state,'U010');
  assert.match(h.ui.warehousePage(id),/Ghi kết quả xử lý/);
  const request=h.submit('resolveReceipt',id,{resolution:'Đã kết thúc điều tra sai lệch'});
  assert.equal(request.payload.reconciliationresult,undefined);
  run('U010',request.action,request.payload);
  const receipt=state.receipts.find(r=>r.warehousereceiptcode===id);
  assert.equal(receipt.resolution,'Đã kết thúc điều tra sai lệch');assert(receipt.resolvedat);
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_RESOLVED');
  assert(!dashboardData(state,manager).queue.some(row=>row.id===id));
  const concluded=structuredClone(receipt);
  const after=harness(state,'U010').submit('resolveReceipt',id,{resolution:'Ghi chú bổ sung sau xử lý'});
  run('U010',after.action,after.payload);
  assert.deepEqual(state.receipts.find(r=>r.warehousereceiptcode===id),concluded);
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_NOTED');
});
