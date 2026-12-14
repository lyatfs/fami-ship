import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeed } from '../dist/data.js';
import { dashboardData } from '../dist/dashboard.js';
import { performReceiving } from '../dist/warehouse/receiving-actions.js';

const warehouse = {usercode:'WH',role:'WAREHOUSE',accountstatus:'ACTIVE',facilities:['HN01']};
const manager = {...warehouse,usercode:'MAN',role:'MANAGER'};
const measure = {actualweight:1,actuallength:10,actualwidth:10,actualheight:10};
function fixture(scannedcode = 'P1') {
  const state = createSeed();
  state.shipments = [{...state.shipments[0],shipmentcode:'S'}];
  state.parcels = [{parcelcode:'P1',shipmentcode:'S',parcelstatus:'PICKED_UP',currentfacilitycode:null,finalfacilitycode:'HCM01'}];
  state.pickupTasks = [{pickuptaskcode:'PK',shipmentcode:'S',sourcefacilitycode:'HN01',handoverstatus:'HANDED_OVER',parcelcodes:['P1'],pickupresult:'SUCCESS',taskstatus:'PICKED_UP'}];
  for (const key of ['trips','receipts','returns','incidents','tracking','audit','deliveryTasks','codTransactions','cashHandovers','settlements']) state[key] = [];
  performReceiving(state,warehouse,'receiptConfirm',{facilitycode:'HN01',pickuptaskcode:'PK',parcelcode:scannedcode,reconciliationresult:'PENDING_REVIEW'});
  return state;
}
function resolve(state, payload = {}, user = manager) {
  return performReceiving(state,user,'resolveReceipt',{warehousereceiptcode:state.receipts[0].warehousereceiptcode,resolution:'Chờ kiểm tra danh sách bàn giao',...payload});
}

test('R05: note keeps a pending receipt, parcel and source intact; history describes a note', () => {
  const state = fixture(), before = structuredClone(state.parcels);
  resolve(state);
  const receipt = state.receipts[0];
  assert.equal(receipt.reconciliationresult,'PENDING_REVIEW');
  for (const field of ['resolution','resolvedat','resolvedbyusercode']) assert.equal(receipt[field],undefined,field);
  assert.deepEqual(state.parcels,before);
  assert.equal(receipt.pickuptaskcode,'PK');
  assert.equal(receipt.tripcode,null);
  assert.equal(state.incidents.length,0);
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_NOTED');
  assert.match(state.tracking.at(-1).note,/Ghi chú phiếu.*Chờ kiểm tra danh sách bàn giao/);
  assert.equal(state.tracking.at(-1).ispublic,false);
  assert.equal(state.audit.at(-1).action,'RECEIPT_REVIEW_NOTED');
  assert(!state.tracking.some(row=>row.eventtype==='RECEIPT_REVIEW_RESOLVED'));
});

test('R05: retaining PENDING_REVIEW explicitly also records a note, not a conclusion', () => {
  const state = fixture();
  resolve(state,{reconciliationresult:'PENDING_REVIEW'});
  assert.equal(state.receipts[0].resolvedat,undefined);
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_NOTED');
});

test('R05: dashboard retains pending receipts with legacy resolution markers', () => {
  const state = fixture(), receipt = state.receipts[0];
  Object.assign(receipt,{resolution:'Ghi chú lưu từ phiên cũ',resolvedbyusercode:'MAN',resolvedat:'2026-12-01T00:00:00Z'});
  const before = structuredClone(state);
  assert(dashboardData(state,manager).queue.some(row=>row.id===receipt.warehousereceiptcode));
  assert(dashboardData(state,warehouse).queue.some(row=>row.id===receipt.warehousereceiptcode));
  assert(!dashboardData(state,{...warehouse,facilities:['DN01']}).queue.some(row=>row.id===receipt.warehousereceiptcode));
  assert.deepEqual(state,before,'Reading dashboard must not rewrite saved history');
  resolve(state,{resolution:'Ghi chú tiếp sau dữ liệu phiên cũ'});
  assert.deepEqual(receipt,before.receipts[0],'A legacy pending note keeps saved history without treating it as a conclusion');
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_NOTED');
  assert(dashboardData(state,manager).queue.some(row=>row.id===receipt.warehousereceiptcode));
});

test('R05: note on unknown scan has accurate audit and does not create Parcel', () => {
  const state = fixture('UNKNOWN');
  resolve(state);
  assert.equal(state.receipts[0].resolvedat,undefined);
  assert.equal(state.parcels.length,1);
  assert.equal(state.tracking.length,0);
  assert.equal(state.audit.at(-1).action,'RECEIPT_REVIEW_NOTED');
  assert.equal(state.audit.at(-1).note,'Chờ kiểm tra danh sách bàn giao');
});

test('R05: facility-scoped pending queue honors dashboard filters and unknown scans', () => {
  const state = fixture(), receipt = state.receipts[0], shipment = state.shipments[0];
  const queued = (user,filters) => dashboardData(state,user,filters).queue.some(row=>row.id===receipt.warehousereceiptcode);
  assert(queued(warehouse,{facility:'HN01',shop:shipment.shopcode,status:'IN_PROGRESS'}));
  for (const filters of [{facility:'DN01'},{shop:'OTHER'},{status:'DELIVERED'},{from:'2099-01-01'},{to:'2000-01-01'}]) assert(!queued(warehouse,filters),JSON.stringify(filters));
  const unknown = fixture('UNKNOWN'), unknownCode = unknown.receipts[0].warehousereceiptcode;
  assert(dashboardData(unknown,warehouse).queue.some(row=>row.id===unknownCode));
  assert(dashboardData(unknown,manager).queue.some(row=>row.id===unknownCode));
  assert(!dashboardData(unknown,{...warehouse,facilities:['DN01']}).queue.some(row=>row.id===unknownCode));
  assert(!dashboardData(unknown,manager,{shop:shipment.shopcode}).queue.some(row=>row.id===unknownCode));
});

test('R05/R06: manager can conclude MISSING on same row after notes; later notes preserve conclusion', () => {
  const state = fixture(), receipt = state.receipts[0], before = structuredClone(state.parcels);
  resolve(state);
  resolve(state,{reconciliationresult:'MISSING',resolution:'Đã xác minh thiếu kiện'});
  assert.equal(state.receipts.length,1);
  assert.equal(state.receipts[0],receipt);
  assert.equal(receipt.reconciliationresult,'MISSING');
  assert.equal(receipt.resolution,'Đã xác minh thiếu kiện');
  assert.equal(receipt.resolvedbyusercode,'MAN');
  assert(receipt.resolvedat);
  assert.equal(state.incidents[0].incidenttype,'MISSING');
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_RESOLVED');
  const concluded = structuredClone(receipt);
  receipt.resolvedat = concluded.resolvedat = '2026-12-01T00:00:00Z';
  resolve(state,{resolution:'Tiếp tục liên hệ bên bàn giao'},warehouse);
  assert.deepEqual(receipt,concluded);
  assert.deepEqual(state.parcels,before);
  assert.equal(state.tracking.at(-1).eventtype,'RECEIPT_REVIEW_NOTED');
  assert.equal(state.tracking.filter(row=>row.eventtype==='RECEIPT_REVIEW_RESOLVED').length,1);
});

test('R06: manager cannot physically accept MATCHED or DAMAGED', () => {
  for (const reconciliationresult of ['MATCHED','DAMAGED']) {
    const state = fixture(), before = structuredClone(state);
    assert.throws(()=>resolve(state,{reconciliationresult,...measure}),/nhân viên kho/);
    assert.deepEqual(state,before);
  }
});

test('R05: warehouse can physically accept the original row after a note', () => {
  const state = fixture(), code = state.receipts[0].warehousereceiptcode;
  resolve(state);
  resolve(state,{reconciliationresult:'MATCHED',resolution:'Đã kiểm đếm kiện thực nhận',...measure},warehouse);
  assert.equal(state.receipts.length,1);
  assert.equal(state.receipts[0].warehousereceiptcode,code);
  assert.equal(state.receipts[0].reconciliationresult,'MATCHED');
  assert(state.receipts[0].receivedat);
  assert.equal(state.parcels[0].parcelstatus,'AT_SOURCE_FACILITY');
  assert.equal(state.pickupTasks[0].handoverstatus,'CONFIRMED');
  assert(!dashboardData(state,warehouse).queue.some(row=>row.id===code));
});

test('source XOR remains enforced when concluding physical receipt', () => {
  const state = fixture(), before = structuredClone(state);
  assert.throws(()=>resolve(state,{reconciliationresult:'MATCHED',tripcode:'T',...measure},warehouse),/đúng một nguồn/);
  assert.deepEqual(state,before);
});

for (const result of ['MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY','DAMAGED']) {
  test(`I01: directly recorded ${result} can finish processing and later notes retain conclusion`, () => {
    const state = fixture();
    for (const key of ['receipts','tracking','audit','incidents']) state[key] = [];
    if (result === 'MISSING') performReceiving(state,warehouse,'closeReceivingSession',{facilitycode:'HN01',pickuptaskcode:'PK'});
    else {
      if (result === 'EXTRA') state.parcels.push({...state.parcels[0],parcelcode:'P2'});
      performReceiving(state,{...warehouse,facilities:['HN01','DN01']},'receiptConfirm',{
        pickuptaskcode:'PK',facilitycode:result === 'WRONG_FACILITY' ? 'DN01' : 'HN01',
        parcelcode:result === 'WRONG_CODE' ? 'UNKNOWN' : result === 'EXTRA' ? 'P2' : 'P1',
        reconciliationresult:result,discrepancydescription:'Sai lệch kiểm đếm ban đầu',...measure,
      });
    }
    const receipt = state.receipts[0], before = structuredClone(receipt);
    const parcels = structuredClone(state.parcels), incidents = structuredClone(state.incidents);
    assert.equal(receipt.reconciliationresult,result);
    assert(dashboardData(state,manager).queue.some(row=>row.id===receipt.warehousereceiptcode),'Unprocessed discrepancy is queued');
    const receivingWarehouse = {...warehouse,facilities:[receipt.facilitycode]};
    assert(dashboardData(state,receivingWarehouse,{facility:receipt.facilitycode}).queue.some(row=>row.id===receipt.warehousereceiptcode));
    assert(!dashboardData(state,{...warehouse,facilities:['CT01']}).queue.some(row=>row.id===receipt.warehousereceiptcode));
    assert(!dashboardData(state,manager,{facility:'CT01'}).queue.some(row=>row.id===receipt.warehousereceiptcode));
    resolve(state,{resolution:'Đã xử lý xong sai lệch'});
    assert.equal(receipt.resolution,'Đã xử lý xong sai lệch');
    assert.equal(receipt.resolvedbyusercode,'MAN');
    assert(Number.isFinite(Date.parse(receipt.resolvedat)));
    assert.equal(receipt.reconciliationresult,result);
    for (const field of ['parcelcode','pickuptaskcode','tripcode','receivedat','discrepancydescription']) assert.equal(receipt[field],before[field],field);
    assert.deepEqual(state.parcels,parcels);
    assert.deepEqual(state.incidents,incidents,'Receipt processing must not close or change Incident');
    const history = receipt.parcelcode ? state.tracking.at(-1) : state.audit.at(-1);
    assert.equal(history.eventtype || history.action,'RECEIPT_REVIEW_RESOLVED');
    assert(!dashboardData(state,manager).queue.some(row=>row.id===receipt.warehousereceiptcode),'Processed discrepancy leaves queue');
    assert(!dashboardData(state,receivingWarehouse).queue.some(row=>row.id===receipt.warehousereceiptcode));
    receipt.resolvedat = '2026-12-01T00:00:00Z';
    const concluded = structuredClone(receipt);
    resolve(state,{resolution:'Ghi chú theo dõi sau xử lý'});
    assert.deepEqual(receipt,concluded);
    const note = receipt.parcelcode ? state.tracking.at(-1) : state.audit.at(-1);
    assert.equal(note.eventtype || note.action,'RECEIPT_REVIEW_NOTED');
    assert(!dashboardData(state,manager).queue.some(row=>row.id===receipt.warehousereceiptcode));
  });
}
