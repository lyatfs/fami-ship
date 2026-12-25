import assert from 'node:assert/strict';
import test from 'node:test';
import {createSeed} from '../dist/data.js';
import {perform, shipmentStatus} from '../dist/core.js';
import {nextCode} from '../dist/warehouse/common.js';

const fixture=()=>{
  let state=createSeed();
  const run=(actor,action,payload)=>state=perform(state,state.users.find(u=>u.usercode===actor),action,payload).state;
  const reject=(actor,action,payload)=>{const before=structuredClone(state); assert.throws(()=>run(actor,action,payload)); assert.deepEqual(state,before);};
  return {get state(){return state;},run,reject};
};
const pickup={shipmentcode:'VD20261208001',assignedusercode:'U003',sourcefacilitycode:'HN01'};
const shipmentPayload={sendername:'Gửi',senderphone:'0900000000',senderaddress:'HN',receivername:'Nhận',receiverphone:'0910000000',receiveraddress:'HCM',pickupaddress:'HN',deliveryaddress:'HCM',senderprovincecode:'HN',senderdistrictcode:'BD',receiverprovincecode:'HCM',receiverdistrictcode:'Q1',parceldescription:'Kiện',weight:1,length:10,width:10,height:10,codamount:0,declaredvalue:0};
function twoParcels(f){f.state.parcels.push({...f.state.parcels[0],parcelcode:'KTEST002'});}
const shipmentEvents=f=>f.state.tracking.filter(e=>e.eventscope==='SHIPMENT');

test('R02 codes pass 999 and retain full sequence including date prefixes',()=>{
  assert.equal(nextCode([{id:'LH999'},{id:'LH1000'}],'id','LH'),'LH1001');
  assert.equal(nextCode([{id:'VD20261208999'},{id:'VD202612141000'}],'id','VD20261214'),'VD202612141001');
  const f=fixture();
  f.state.shipments.push({...f.state.shipments[0],shipmentcode:'VD20261208999'});
  f.state.parcels.push({...f.state.parcels[0],parcelcode:'K20261208999',shipmentcode:'VD20261208999'});
  f.state.tracking.push({trackingeventcode:'TE999'});
  f.run('U001','createShipment',shipmentPayload); f.run('U001','createShipment',shipmentPayload);
  for(const [rows,key] of [[f.state.shipments,'shipmentcode'],[f.state.parcels,'parcelcode'],[f.state.tracking,'trackingeventcode']]) assert.equal(new Set(rows.map(r=>r[key])).size,rows.length);
  assert.match(f.state.shipments.at(-1).shipmentcode,/1001$/);
  assert.match(f.state.parcels.at(-1).parcelcode,/1001$/);
});

test('R03 editing synchronizes receiver and delivery geography and validates service area',()=>{
  const f=fixture(); const edit={shipmentcode:pickup.shipmentcode,receivername:'Nhận',receiverphone:'0910000000',receiveraddress:'Ba Đình',deliveryaddress:'Ba Đình',receiverprovincecode:'HN',receiverdistrictcode:'BD'};
  f.run('U001','editShipment',edit);
  const s=f.state.shipments[0];
  assert.equal(s.receiverprovincecode,'HN'); assert.equal(s.deliveryprovincecode,'HN'); assert.equal(s.receiverdistrictcode,'BD'); assert.equal(s.deliverydistrictcode,'BD');
  f.reject('U001','editShipment',{...edit,receiverdistrictcode:'UNKNOWN'});
  f.run('U006','createPickup',pickup); f.run('U003','pickupResult',{pickuptaskcode:f.state.pickupTasks.at(-1).pickuptaskcode,pickupresult:'SUCCESS'});
  f.reject('U001','editShipment',edit);
});

test('R04 pickup checks active facility, active worker and actual pickup area at submit',()=>{
  for(const invalidate of [s=>s.users.find(u=>u.usercode==='U003').accountstatus='INACTIVE',s=>s.facilities[0].operatingstatus='INACTIVE',s=>s.users.find(u=>u.usercode==='U003').areas=['CT'],s=>Object.assign(s.shipments[0],{pickupprovincecode:'CT',pickupdistrictcode:'NK'}),s=>s.serviceAreas.filter(a=>a.provincecode==='HN').forEach(a=>a.serviceareastatus='INACTIVE')]){
    const f=fixture(); invalidate(f.state); f.reject('U006','createPickup',pickup);
  }
  const f=fixture(); f.run('U006','createPickup',pickup); assert.equal(f.state.pickupTasks.at(-1).taskstatus,'ASSIGNED');
});

test('R08 partial pickup keeps per-parcel results, receives success only and retries missing subset',()=>{
  const f=fixture(); twoParcels(f); f.run('U006','createPickup',pickup); const id=f.state.pickupTasks.at(-1).pickuptaskcode;
  f.run('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'K20261208001',pickupresult:'SUCCESS'},{parcelcode:'KTEST002',pickupresult:'FAILED',note:'Chưa đóng gói'}]});
  assert.equal(f.state.parcels[0].parcelstatus,'PICKED_UP'); assert.equal(f.state.parcels.at(-1).parcelstatus,'PICKUP_ASSIGNED');
  assert.deepEqual(f.state.pickupTaskParcels.filter(r=>r.pickuptaskcode===id).map(r=>r.pickupresult),['SUCCESS','FAILED']);
  assert.equal(f.state.pickupTasks.at(-1).taskstatus,'PICKED_UP');
  f.reject('U001','cancelShipment',{shipmentcode:pickup.shipmentcode});
  f.reject('U006','createPickup',{...pickup,parcelcodes:['K20261208001']});
  f.run('U006','createPickup',pickup); assert.deepEqual(f.state.pickupTasks.at(-1).parcelcodes,['KTEST002']);
  f.run('U003','pickupHandover',{pickuptaskcode:id});
  f.run('U004','closeReceivingSession',{pickuptaskcode:id,facilitycode:'HN01'});
  assert.deepEqual(f.state.receipts.filter(r=>r.pickuptaskcode===id).map(r=>r.parcelcode),['K20261208001']);
  const retry=f.state.pickupTasks.at(-1).pickuptaskcode;
  f.run('U003','pickupResult',{pickuptaskcode:retry,parcels:[{parcelcode:'KTEST002',pickupresult:'SUCCESS'}]});
  assert.equal(f.state.pickupTaskParcels.find(r=>r.pickuptaskcode===id&&r.parcelcode==='KTEST002').pickupresult,'FAILED');
});

test('R08 unfinished task blocks double assignment, rejects invalid rows atomically and supports later results',()=>{
  const f=fixture(); twoParcels(f); f.run('U006','createPickup',pickup); const id=f.state.pickupTasks.at(-1).pickuptaskcode;
  f.reject('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'K20261208001',pickupresult:'SUCCESS'},{parcelcode:'UNKNOWN',pickupresult:'FAILED'}]});
  f.run('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'K20261208001',pickupresult:'SUCCESS'}]});
  assert.equal(f.state.pickupTasks.at(-1).taskstatus,'IN_PROGRESS'); f.reject('U006','createPickup',pickup);
  f.reject('U003','pickupHandover',{pickuptaskcode:id});
  f.reject('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'K20261208001',pickupresult:'FAILED'}]});
  f.reject('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'KTEST002',pickupresult:'FAILED'}]});
  f.run('U003','pickupResult',{pickuptaskcode:id,parcels:[{parcelcode:'KTEST002',pickupresult:'FAILED',note:'Chưa có hàng'}]});
  assert.equal(f.state.pickupTasks.at(-1).taskstatus,'PICKED_UP');
});

test('R09 core records aggregate changes only and assigns scope to parcel events',()=>{
  const f=fixture(); f.run('U006','createPickup',pickup);
  assert.deepEqual(shipmentEvents(f).map(e=>[e.previousstatus,e.newstatus]),[['CREATED','IN_PROGRESS']]);
  assert.equal(f.state.tracking.at(-2).eventscope,'PARCEL');
  const count=shipmentEvents(f).length; const id=f.state.pickupTasks.at(-1).pickuptaskcode;
  f.run('U003','pickupResult',{pickuptaskcode:id,pickupresult:'SUCCESS'}); assert.equal(shipmentEvents(f).length,count);
  f.reject('U006','createPickup',pickup); assert.equal(shipmentEvents(f).length,count);
});

test('R09 warehouse completion records aggregate transition on its early-return branch',()=>{
  const f=fixture(); const ret=f.state.returns.find(r=>r.returnstatus==='AT_RETURN_FACILITY');
  f.run('U004','handoverReturn',{returnrequestcode:ret.returnrequestcode,handoverstatus:'CONFIRMED',receivedbyname:'Người nhận'});
  const event=shipmentEvents(f).at(-1); assert.equal(event.shipmentcode,ret.shipmentcode); assert.equal(event.newstatus,shipmentStatus(f.state,ret.shipmentcode)); assert.equal(event.newstatus,'RETURNED');
});

test('R10 return recipient is SHOP or SENDER and malformed recipient is rejected atomically',()=>{
  const f=fixture(); const payload={parcelcode:'K20261208007',returnreason:'Gửi trả',returnfacilitycode:'HN01',returnrecipienttype:'SENDER',returnaddress:'Địa chỉ gửi'};
  f.reject('U006','createReturn',{...payload,returnrecipienttype:'OTHER'});
  f.run('U006','createReturn',payload); assert.equal(f.state.returns.at(-1).returnrecipienttype,'SENDER');
});

test('R11 pickup handover timestamp persists through warehouse confirmation and repeated handover rejects',()=>{
  const f=fixture(); f.run('U006','createPickup',pickup); const id=f.state.pickupTasks.at(-1).pickuptaskcode;
  f.run('U003','pickupResult',{pickuptaskcode:id,pickupresult:'SUCCESS'}); f.run('U003','pickupHandover',{pickuptaskcode:id});
  const at=f.state.pickupTasks.at(-1).handoverat; assert.ok(Number.isFinite(Date.parse(at)));
  f.reject('U003','pickupHandover',{pickuptaskcode:id});
  f.run('U004','receiptConfirm',{pickuptaskcode:id,parcelcode:'K20261208001',facilitycode:'HN01',reconciliationresult:'MATCHED'});
  assert.equal(f.state.pickupTasks.at(-1).handoverstatus,'CONFIRMED'); assert.equal(f.state.pickupTasks.at(-1).handoverat,at);
});

test('R02 PickupTask and TrackingEvent remain unique through 1000, 1001 and gaps',()=>{
  const f=fixture();
  f.state.pickupTasks.push({pickuptaskcode:'LH999',parcelcodes:[],taskstatus:'CANCELLED'},{pickuptaskcode:'LH1000',parcelcodes:[],taskstatus:'CANCELLED'});
  f.state.tracking=[{trackingeventcode:'TE999'},{trackingeventcode:'TE1007'}];
  f.run('U006','createPickup',pickup);
  assert.equal(f.state.pickupTasks.at(-1).pickuptaskcode,'LH1001');
  assert.deepEqual(f.state.tracking.slice(-2).map(e=>e.trackingeventcode),['TE1008','TE1009']);
});

test('R08 legacy active tasks without detail links accept actual result and all-failed tasks can retry',()=>{
  const f=fixture(); const task=f.state.pickupTasks.find(t=>t.taskstatus==='ASSIGNED');
  f.run('U003','pickupResult',{pickuptaskcode:task.pickuptaskcode,pickupresult:'FAILED',note:'Không gặp người gửi'});
  assert.equal(f.state.pickupTasks.find(t=>t.pickuptaskcode===task.pickuptaskcode).taskstatus,'FAILED');
  f.run('U006','createPickup',{...pickup,shipmentcode:task.shipmentcode});
  assert.deepEqual(f.state.pickupTasks.at(-1).parcelcodes,task.parcelcodes);
});

test('R09 partial delivery and full delivery create matching aggregate history',()=>{
  const f=fixture(); twoParcels(f);
  const codes=['K20261208001','KTEST002'];
  f.state.shipments[0].codamount=0;
  for(const code of codes) Object.assign(f.state.parcels.find(p=>p.parcelcode===code),{parcelstatus:'AT_DESTINATION',currentfacilitycode:'HCM01',finalfacilitycode:'HCM01'});
  for(const code of codes){
    f.run('U006','assignDelivery',{parcelcode:code,shipperusercode:'U007'});
    f.run('U007','deliveryResult',{deliverytaskcode:f.state.deliveryTasks.at(-1).deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:0});
  }
  assert.deepEqual(shipmentEvents(f).map(e=>[e.previousstatus,e.newstatus]),[['IN_PROGRESS','PARTIALLY_DELIVERED'],['PARTIALLY_DELIVERED','DELIVERED']]);
});

test('R09 warehouse partial return, full return and terminal mixed aggregation',()=>{
  for(const mixed of [false,true]){
    const f=fixture(); const ret=f.state.returns.find(r=>r.returnstatus==='AT_RETURN_FACILITY');
    const parcel=f.state.parcels.find(p=>p.parcelcode===ret.parcelcode);
    f.state.parcels.push({...parcel,parcelcode:'KRETURN2',parcelstatus:mixed?'CANCELLED':'AT_RETURN_FACILITY'});
    if(!mixed){
      f.state.returns.push({...ret,returnrequestcode:'HHSECOND',parcelcode:'KRETURN2'});
      f.state.receipts.push({...f.state.receipts.find(r=>r.parcelcode===ret.parcelcode),warehousereceiptcode:'PNSECOND',parcelcode:'KRETURN2'});
    }
    f.run('U004','handoverReturn',{returnrequestcode:ret.returnrequestcode,handoverstatus:'CONFIRMED',receivedbyname:'Người nhận'});
    assert.equal(shipmentEvents(f).at(-1).newstatus,mixed?'COMPLETED_MIXED':'PARTIALLY_RETURNED');
    if(!mixed){f.run('U004','handoverReturn',{returnrequestcode:'HHSECOND',handoverstatus:'CONFIRMED',receivedbyname:'Người nhận'}); assert.equal(shipmentEvents(f).at(-1).newstatus,'RETURNED');}
  }
});

test('R09 trip events carry TRIP scope, null parcel/status and are internal',()=>{
  const f=fixture(); f.run('U006','createTrip',{routecode:'RT001',vehiclecode:'XE003',scheduleddeparture:'2026-12-20T08:00:00+07:00',scheduledarrival:'2026-12-21T08:00:00+07:00'});
  const event=f.state.tracking.at(-1); assert.equal(event.eventscope,'TRIP'); assert.equal(event.parcelcode,null); assert.equal(event.newstatus,null); assert.equal(event.ispublic,false);
  assert.equal(shipmentEvents(f).length,0);
});
