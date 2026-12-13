import assert from 'node:assert/strict';
import { serializeCSV } from './dist/csv.js';
import { createSeed } from './dist/data.js';
import { perform, shipmentStatus, visibleShipments, settlementTotals } from './dist/core.js';

let state=createSeed();
assert.equal(serializeCSV(['Tên','Ghi chú'],[['An, Bình','Dòng "một"\nDòng hai']]),'\ufeff"Tên","Ghi chú"\r\n"An, Bình","Dòng ""một""\nDòng hai"');
assert(serializeCSV(['Giá trị'],[[' =1+1']]).includes('"\' =1+1"'));
const as = code => state.users.find(u=>u.usercode===code);
const act=(code,action,payload)=>{state=perform(state,as(code),action,payload).state};
const rejects=(code,action,payload)=>assert.throws(()=>perform(state,as(code),action,payload));

assert.equal(new Set(state.parcels.map(p=>p.parcelcode)).size,state.parcels.length);
assert.equal(shipmentStatus(state,'VD20261208020'),'PARTIALLY_DELIVERED');
assert.equal(shipmentStatus(state,'VD20261208021'),'DELIVERED');
assert.equal(state.codTransactions.some(c=>c.shipmentcode==='VD20261208021'),false);
assert(visibleShipments(state,as('U001')).every(s=>s.shopcode==='SHOP001'));
rejects('U006','assignDelivery',{parcelcode:'K20261208011',shipperusercode:'U007'});

// A multi-parcel order creates one COD record only after its final parcel is delivered.
state.shipments.find(s=>s.shipmentcode==='VD20261208020').codamount=100000;
act('U006','assignDelivery',{parcelcode:'K20261208021',shipperusercode:'U008'});
const finalParcelTask=state.deliveryTasks.at(-1);
rejects('U008','deliveryResult',{deliverytaskcode:finalParcelTask.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:99999});
act('U008','deliveryResult',{deliverytaskcode:finalParcelTask.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:100000});
assert.equal(shipmentStatus(state,'VD20261208020'),'DELIVERED');
assert.equal(state.codTransactions.filter(c=>c.shipmentcode==='VD20261208020').length,1);
assert.equal(state.codTransactions.find(c=>c.shipmentcode==='VD20261208020').amountcollected,100000);

const datePrefix = new Date().toISOString().slice(0, 10).replaceAll('-', '');
act('U001','createShipment',{sendername:'Người gửi mẫu',senderphone:'0900000000',senderaddress:'Hà Nội',receivername:'Người nhận mẫu',receiverphone:'0910009999',receiveraddress:'TP.HCM',pickupaddress:'Hà Nội',deliveryaddress:'TP.HCM',parceldescription:'Kiện thử',weight:1,length:20,width:20,height:20,codamount:0,declaredvalue:100000});
assert.equal(new Set(state.parcels.map(p=>p.parcelcode)).size,state.parcels.length);
assert.equal(state.shipments.at(-1).shipmentcode,`VD${datePrefix}022`);
assert.equal(state.parcels.at(-1).parcelcode,`K${datePrefix}023`);

act('U006','createPickup',{shipmentcode:'VD20261208001',assignedusercode:'U003',sourcefacilitycode:'HN01'});
const pickup=state.pickupTasks.at(-1);
act('U003','pickupResult',{pickuptaskcode:pickup.pickuptaskcode,pickupresult:'SUCCESS'});
assert.equal(state.parcels[0].parcelstatus,'PICKED_UP');
rejects('U004','receiptConfirm',{parcelcode:'K20261208001',facilitycode:'HN01',reconciliationresult:'MATCHED'});
act('U003','pickupHandover',{pickuptaskcode:pickup.pickuptaskcode});
act('U004','receiptConfirm',{parcelcode:'K20261208001',facilitycode:'HN01',reconciliationresult:'MATCHED'});
assert.equal(state.parcels[0].parcelstatus,'AT_SOURCE_FACILITY');

act('U006','assignDelivery',{parcelcode:'K20261208007',shipperusercode:'U007'});
const task=state.deliveryTasks.at(-1);
act('U007','deliveryResult',{deliverytaskcode:task.deliverytaskcode,deliveryresult:'FAILED',failurereason:'Không gặp người nhận',amountcollected:0});
assert.equal(state.parcels.find(p=>p.parcelcode==='K20261208007').parcelstatus,'DELIVERY_FAILED');
rejects('U006','assignDelivery',{parcelcode:'K20261208007',shipperusercode:'U007'});
act('U005','receiveFailedDelivery',{parcelcode:'K20261208007'});
act('U006','assignDelivery',{parcelcode:'K20261208007',shipperusercode:'U007'});
const retry=state.deliveryTasks.at(-1);
rejects('U007','deliveryResult',{deliverytaskcode:retry.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:0});
act('U007','deliveryResult',{deliverytaskcode:retry.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận mẫu',amountcollected:375000});
assert.equal(state.codTransactions.filter(c=>c.shipmentcode==='VD20261208007').length,1);

rejects('U011','decideReturn',{returnrequestcode:'HH001',decision:'APPROVED'});
act('U010','decideReturn',{returnrequestcode:'HH001',decision:'APPROVED'});
act('U006','departReturn',{returnrequestcode:'HH001'});
act('U004','receiveReturn',{returnrequestcode:'HH001'});
act('U004','handoverReturn',{returnrequestcode:'HH001',handoverstatus:'REJECTED',receivedbyname:'Đại diện Shop'});
assert.equal(state.returns[0].returnstatus,'AT_RETURN_FACILITY');
act('U004','handoverReturn',{returnrequestcode:'HH001',handoverstatus:'CONFIRMED',receivedbyname:'Đại diện Shop'});
assert.equal(state.returns[0].returnstatus,'COMPLETED');
assert.equal(state.parcels.find(p=>p.parcelcode==='K20261208011').parcelstatus,'RETURNED');

act('U009','createSettlement',{shopcode:'SHOP001',shipmentcodes:'VD20261208021',settlementperiod:'12/2026'});
const zero=state.settlements.at(-1);
assert.equal(zero.details[0].codtransactioncode,null);
assert.equal(settlementTotals(zero).totalcod,0);
assert.equal(settlementTotals(zero).shopreceivable,25000);
rejects('U007','createCash',{codtransactioncode:'COD009',amountsubmitted:1000});

console.log('FAMI Ship core flow checks passed');
