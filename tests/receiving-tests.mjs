import assert from 'node:assert/strict';
import { performReceiving } from '../dist/warehouse/receiving-actions.js';

const user = {usercode:'U',role:'WAREHOUSE',facilities:['A','B','C'],accountstatus:'ACTIVE'};
const manager = {...user,role:'MANAGER'};
const measure = {actualweight:1,actuallength:10,actualwidth:10,actualheight:10};
function seed() {
  return {parcels:['P1','P2'].map(parcelcode=>({parcelcode,shipmentcode:'S',parcelstatus:'PICKED_UP',currentfacilitycode:null,finalfacilitycode:'C'})),
    pickupTasks:[{pickuptaskcode:'PK',sourcefacilitycode:'A',handoverstatus:'HANDED_OVER',parcelcodes:['P1','P2'],pickupresult:'SUCCESS'}],
    trips:[],routes:[],receipts:[],returns:[],incidents:[],tracking:[],audit:[]};
}
const receive=(s, p={})=>performReceiving(s,user,'receiptConfirm',{facilitycode:'A',pickuptaskcode:'PK',parcelcode:'P1',...measure,...p});
let s=seed();
assert.throws(()=>receive(s,{tripcode:'T'}));
assert.equal(s.receipts.length,0);
receive(s);
assert.equal(s.parcels[0].parcelstatus,'AT_SOURCE_FACILITY');
assert.equal(s.pickupTasks[0].handoverstatus,'HANDED_OVER');
receive(s,{parcelcode:'P2'});
assert.equal(s.pickupTasks[0].handoverstatus,'CONFIRMED');
assert.throws(()=>receive(s));

s=seed(); receive(s,{parcelcode:'UNKNOWN'});
assert.equal(s.parcels.length,2);
assert.equal(s.receipts[0].parcelcode,null);
assert.equal(s.receipts[0].scannedcode,'UNKNOWN');
assert.equal(s.incidents.length,0);
assert.equal(s.parcels[0].parcelstatus,'PICKED_UP');
receive(s,{reconciliationresult:'PENDING_REVIEW'});
const pending=s.receipts.at(-1);
assert.equal(s.incidents.length,0,'Pending review waits for a conclusion before creating an incident');
performReceiving(s,user,'resolveReceipt',{warehousereceiptcode:pending.warehousereceiptcode,resolution:'Đã kiểm lại',reconciliationresult:'MATCHED',...measure});
assert.equal(s.receipts.length,2);
assert.equal(pending.reconciliationresult,'MATCHED');
assert.equal(s.parcels[0].parcelstatus,'AT_SOURCE_FACILITY');

s=seed(); performReceiving(s,user,'closeReceivingSession',{facilitycode:'A',pickuptaskcode:'PK'});
assert.equal(s.receipts.length,2);
assert(s.receipts.every(r=>r.reconciliationresult==='MISSING'&&r.receivedat===null));
performReceiving(s,user,'closeReceivingSession',{facilitycode:'A',pickuptaskcode:'PK'});
assert.equal(s.receipts.length,2);
assert.throws(()=>performReceiving(s,manager,'resolveReceipt',{warehousereceiptcode:s.receipts[0].warehousereceiptcode,resolution:'Đã nhận',reconciliationresult:'MATCHED'}));
receive(s);
assert.equal(s.receipts.length,3);
assert.equal(s.receipts[0].reconciliationresult,'MISSING');

function tripSeed(isReturn=false) {
 const state=seed(); state.pickupTasks=[];
 state.parcels[0].parcelstatus=isReturn?'RETURN_IN_TRANSIT':'IN_TRANSIT';
 state.parcels[0].currentfacilitycode='A';
 state.routes=[{routecode:'R',sourcefacilitycode:'A',destinationfacilitycode:'C'}];
 state.trips=[{tripcode:'T',routecode:'R',tripstatus:'ARRIVED',parcels:[{parcelcode:'P1',parceltripstatus:'LOADED'}]}];
 if(isReturn)state.returns=[{returnrequestcode:'RET',parcelcode:'P1',returnfacilitycode:'C',returnstatus:'IN_TRANSIT'}];
 return state;
}
s=tripSeed(); performReceiving(s,user,'tripReceive',{tripcode:'T',parcelcode:'P1',reconciliationresult:'DAMAGED',...measure});
assert.equal(s.parcels[0].parcelstatus,'IN_TRANSIT');
assert.equal(s.parcels[0].currentfacilitycode,'C');
assert.equal(s.trips[0].parcels[0].parceltripstatus,'UNLOADED');
assert.equal(s.incidents[0].blocksflow,true);
assert.throws(()=>performReceiving(s,user,'releaseHeldParcel',{parcelcode:'P1',facilitycode:'C'}));
s.incidents[0].incidentstatus='RESOLVED';
s.incidents[0].resolution='Đã kiểm tra và cho kiện đi tiếp';
performReceiving(s,user,'releaseHeldParcel',{parcelcode:'P1',facilitycode:'C'});
assert.equal(s.parcels[0].parcelstatus,'AT_DESTINATION');

s=seed();receive(s,{reconciliationresult:'PENDING_REVIEW'});
let review=s.receipts[0];
const reviewHistory=s.tracking.length;
performReceiving(s,manager,'resolveReceipt',{warehousereceiptcode:review.warehousereceiptcode,reconciliationresult:'MISSING',resolution:'Kiểm đếm xác nhận kiện chưa có mặt'});
assert.equal(review.reconciliationresult,'MISSING');
assert.equal(review.receivedat,null);
assert.equal(s.incidents[0].incidenttype,'MISSING');
assert.equal(s.incidents[0].description,'Kiểm đếm xác nhận kiện chưa có mặt');
assert.equal(s.tracking.length,reviewHistory+1);
assert.equal(s.tracking.at(-1).eventtype,'RECEIPT_REVIEW_RESOLVED');
assert.equal(s.tracking.at(-1).ispublic,false);
assert.throws(()=>performReceiving(s,user,'resolveReceipt',{warehousereceiptcode:review.warehousereceiptcode,reconciliationresult:'WRONG_CODE',resolution:'Đổi kết luận đã chốt'}));
performReceiving(s,manager,'resolveReceipt',{warehousereceiptcode:review.warehousereceiptcode,resolution:'Ghi chú theo dõi bổ sung'});
assert.equal(review.reconciliationresult,'MISSING');

s=seed();receive(s,{parcelcode:'UNKNOWN',reconciliationresult:'PENDING_REVIEW'});
review=s.receipts[0];
const auditCount=s.audit.length;
performReceiving(s,manager,'resolveReceipt',{warehousereceiptcode:review.warehousereceiptcode,resolution:'Chờ bên bàn giao kiểm tra mã gốc'});
assert.equal(s.audit.length,auditCount+1);
assert.equal(s.audit.at(-1).action,'RECEIPT_REVIEW_NOTED');
assert.equal(s.audit.at(-1).entity,review.warehousereceiptcode);
assert.equal(s.parcels.length,2);
assert.equal(s.incidents.length,0);

s=seed(); receive(s,{parcelcode:'UNKNOWN',reconciliationresult:'PENDING_REVIEW'});
performReceiving(s,user,'resolveReceipt',{warehousereceiptcode:s.receipts[0].warehousereceiptcode,parcelcode:'P2',reconciliationresult:'EXTRA',resolution:'Đã đọc rõ mã kiện thừa'});
assert.equal(s.receipts[0].parcelcode,'P2');
assert.equal(s.incidents[0].parcelcode,'P2');
assert.equal(s.parcels[1].parcelstatus,'PICKED_UP');

s=tripSeed(true); s.routes[0].destinationfacilitycode='B';s.parcels[0].nextroutecode='R';s.parcels[0].nextfacilitycode='B';
performReceiving(s,user,'tripReceive',{tripcode:'T',parcelcode:'P1',...measure});
assert.equal(s.parcels[0].parcelstatus,'RETURN_IN_TRANSIT');
assert.equal(s.returns[0].returnstatus,'IN_TRANSIT');
assert.equal(s.parcels[0].finalfacilitycode,'C');
assert.equal(s.parcels[0].nextroutecode,undefined);
assert.equal(s.parcels[0].nextfacilitycode,undefined);
s=tripSeed(true); performReceiving(s,user,'tripReceive',{tripcode:'T',parcelcode:'P1',...measure});
assert.equal(s.parcels[0].parcelstatus,'AT_RETURN_FACILITY');
assert.equal(s.returns[0].returnstatus,'AT_RETURN_FACILITY');

s=tripSeed();s.parcels[0].currentfacilitycode='B';
assert.throws(()=>performReceiving(s,user,'tripReceive',{tripcode:'T',parcelcode:'P1',...measure}));
assert.equal(s.receipts.length,0);

s=seed(); assert.throws(()=>performReceiving(s,{...user,facilities:['B']},'receiptConfirm',{facilitycode:'A',pickuptaskcode:'PK',parcelcode:'P1'}));
assert.throws(()=>receive(s,{actualweight:-1}));
assert.equal(s.receipts.length,0);
assert.equal(performReceiving(s,user,'unrelated',{}),null);

s=seed(); receive(s,{reconciliationresult:'PENDING_REVIEW'});
performReceiving(s,user,'resolveReceipt',{warehousereceiptcode:s.receipts[0].warehousereceiptcode,resolution:'Phát hiện hư hỏng',reconciliationresult:'DAMAGED',...measure});
assert.equal(s.incidents[0].blocksflow,true);

s=seed(); s.parcels[0].parcelstatus='DELIVERY_FAILED';s.parcels[0].currentfacilitycode='C';
s.deliveryTasks=[{deliverytaskcode:'DEL',parcelcode:'P1',taskstatus:'FAILED'}];
performReceiving(s,user,'receiveFailedDelivery',{parcelcode:'P1'});
assert.equal(s.receipts.length,1);
assert.equal(s.receipts[0].deliverytaskcode,'DEL');
assert.equal(s.parcels[0].parcelstatus,'AT_DESTINATION');
assert.equal(s.deliveryTasks[0].returnedtofacilitybyusercode,'U');
console.log('Warehouse receiving checks passed');
