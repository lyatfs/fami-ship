import assert from 'node:assert/strict';
import { serializeCSV } from './src/domain/csv.js';
import { createSeed } from './src/domain/fixtures/test-seed.js';
import { perform, shipmentStatus, visibleShipments, settlementTotals, cashBalanceRemaining } from './src/domain/core.js';

let state=createSeed();
assert.equal(serializeCSV(['Tên','Ghi chú'],[['An, Bình','Dòng "một"\nDòng hai']]),'\ufeff"Tên","Ghi chú"\r\n"An, Bình","Dòng ""một""\nDòng hai"');
assert(serializeCSV(['Giá trị'],[[' =1+1']]).includes('"\' =1+1"'));
const as = code => state.users.find(u=>u.usercode===code);
const act=(code,action,payload)=>{state=perform(state,as(code),action,payload).state};
const rejects=(code,action,payload)=>assert.throws(()=>perform(state,as(code),action,payload));

assert(state.shipments.length >= 20 && state.cashHandovers.length >= 2 && state.settlements.length >= 2);
for (const settlement of state.settlements) {
  for (const detail of settlement.details) {
    const shipment = state.shipments.find(s => s.shipmentcode === detail.shipmentcode);
    assert.equal(shipment.shopcode, settlement.shopcode);
    assert.equal(detail.shippingfeededuction, shipment.shippingfeepayer === 'SHOP' ? shipment.actualshippingfee : 0);
  }
}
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
rejects('U007','deliveryResult',{deliverytaskcode:finalParcelTask.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:100000});
rejects('U008','deliveryResult',{deliverytaskcode:finalParcelTask.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:99999});
act('U008','deliveryResult',{deliverytaskcode:finalParcelTask.deliverytaskcode,deliveryresult:'SUCCESS',deliveryproof:'Biên nhận',amountcollected:100000});
assert.equal(shipmentStatus(state,'VD20261208020'),'DELIVERED');
assert.equal(state.codTransactions.filter(c=>c.shipmentcode==='VD20261208020').length,1);
assert.equal(state.codTransactions.find(c=>c.shipmentcode==='VD20261208020').amountcollected,100000);

act('U001','createShipment',{sendername:'Người gửi mẫu',senderphone:'0000000000',senderaddress:'Hà Nội',receivername:'Người nhận mẫu',receiverphone:'0010009999',receiveraddress:'TP.HCM',pickupaddress:'Hà Nội',deliveryaddress:'TP.HCM',parceldescription:'Kiện thử',weight:1,length:20,width:20,height:20,codamount:0,declaredvalue:100000});
assert.equal(new Set(state.parcels.map(p=>p.parcelcode)).size,state.parcels.length);
const created = state.shipments.at(-1);
const dateStamp = created.createddate.slice(0, 10).replaceAll('-', '');
assert.equal(created.shipmentcode, `VD${dateStamp}022`);
assert.equal(state.parcels.at(-1).parcelcode, `K${dateStamp}023`);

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
rejects('U004','receiveFailedDelivery',{parcelcode:'K20261208007'});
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

const shipperCOD = state.codTransactions.find(c => c.shipmentcode === 'VD20261208007');
const otherShipperCOD = state.codTransactions.find(c => c.shipmentcode === 'VD20261208020');
const selected = ['COD018', shipperCOD.codtransactioncode];
rejects('U007', 'createCash', { codtransactioncodes: [], amountsubmitted: 1 });
rejects('U007', 'createCash', { codtransactioncodes: ['COD018', 'COD018'], amountsubmitted: 30000 });
rejects('U007', 'createCash', { codtransactioncodes: ['COD018', otherShipperCOD.codtransactioncode], amountsubmitted: 30000 });
const handoverRequest = { codtransactioncodes: selected, amountsubmitted: 50000, requestkey: 'test-handover' };
act('U007', 'createCash', handoverRequest);
const shortHandover = state.cashHandovers.at(-1);
assert.equal(shortHandover.amountrequired, 395000);
assert.deepEqual(shortHandover.details, [
  { codtransactioncode: 'COD018', allocatedamount: 20000 },
  { codtransactioncode: shipperCOD.codtransactioncode, allocatedamount: 30000 },
]);
assert.equal(cashBalanceRemaining(state, shipperCOD), 345000);
const handoverCount = state.cashHandovers.length;
act('U007', 'createCash', handoverRequest);
assert.equal(state.cashHandovers.length, handoverCount);
rejects('U007', 'createCash', { ...handoverRequest, amountsubmitted: 51000 });
rejects('U007', 'createCash', { codtransactioncodes: selected, amountsubmitted: 50000 });
rejects('U010', 'confirmCash', { cashhandovercode: shortHandover.cashhandovercode });
act('U009', 'confirmCash', { cashhandovercode: shortHandover.cashhandovercode });
assert.equal(state.cashHandovers.at(-1).handoverstatus, 'DISCREPANCY');
assert.equal(state.cashHandovers.at(-1).confirmedbyusercode, 'U009');
rejects('U009', 'confirmCash', { cashhandovercode: shortHandover.cashhandovercode });
act('U007', 'createCash', { codtransactioncode: shipperCOD.codtransactioncode, amountsubmitted: 350000 });
assert.equal(state.cashHandovers.at(-1).details[0].allocatedamount, 345000);
assert.equal(state.cashHandovers.at(-1).discrepancyamount, 5000);
assert.equal(cashBalanceRemaining(state, shipperCOD), 0);
act('U008', 'createCash', { codtransactioncode: otherShipperCOD.codtransactioncode, amountsubmitted: 100000 });
act('U009', 'confirmCash', { cashhandovercode: state.cashHandovers.at(-1).cashhandovercode });
assert.equal(state.cashHandovers.at(-1).handoverstatus, 'CONFIRMED');

assert.equal(settlementTotals(state.settlements.find(s => s.settlementcode === 'DS001')).shippingfeedeductions, 0);
const zeroPayload = { shopcode: 'SHOP001', shipmentcodes: 'VD20261208021', settlementperiod: '12/2026' };
act('U009', 'createSettlement', zeroPayload);
const duplicate = state.settlements.at(-1);
act('U009', 'submitSettlement', { settlementcode: zero.settlementcode });
act('U009', 'submitSettlement', { settlementcode: duplicate.settlementcode });
rejects('U009', 'approveSettlement', { settlementcode: zero.settlementcode });
act('U010', 'approveSettlement', { settlementcode: zero.settlementcode });
rejects('U002', 'disputeSettlement', { settlementcode: zero.settlementcode, reason: 'Sai Shop' });
act('U001', 'disputeSettlement', { settlementcode: zero.settlementcode, reason: 'Cần kiểm tra lại phí' });
rejects('U010', 'approveSettlement', { settlementcode: duplicate.settlementcode });
rejects('U009', 'createSettlement', zeroPayload);
rejects('U009', 'markSettlementPaid', { settlementcode: zero.settlementcode });
console.log('FAMI Ship core flow checks passed');
