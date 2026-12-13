import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSeed } from './dist/data.js';
import { attemptsForParcel, MAX_DELIVERY_ATTEMPTS, perform } from './dist/core.js';

function demo() {
  let state = createSeed();
  const act = (usercode, action, payload) => {
    state = perform(state, state.users.find(u => u.usercode === usercode), action, payload).state;
  };
  return { act, get state() { return state; } };
}

const parcelcode = 'K20261208007';
const assign = { parcelcode, shipperusercode: 'U007' };
const failure = { deliveryresult: 'FAILED', failurereason: 'Không gặp người nhận', amountcollected: 0 };
const success = { deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận mẫu', amountcollected: 375000 };

function assigned(fixture) {
  fixture.act('U006', 'assignDelivery', assign);
  return fixture.state.deliveryTasks.at(-1).deliverytaskcode;
}

function findReturn(fixture, code = 'HH001') {
  return fixture.state.returns.find(r => r.returnrequestcode === code);
}

function openIncident(fixture, data = {}) {
  fixture.act('U006', 'createIncident', { parcelcode, incidenttype: 'Sai tuyến', description: 'Cần xác minh', blocksflow: true, ...data });
  return fixture.state.incidents.at(-1).incidentcode;
}

test('GH01: phân công đúng kho và vùng, Shipper bắt đầu giao', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  assert.equal(fixture.state.deliveryTasks.at(-1).taskstatus, 'ASSIGNED');
  fixture.act('U007', 'startDelivery', { deliverytaskcode });
  assert.equal(fixture.state.deliveryTasks.at(-1).taskstatus, 'IN_PROGRESS');
  assert.equal(fixture.state.parcels.find(p => p.parcelcode === parcelcode).parcelstatus, 'OUT_FOR_DELIVERY');
});

test('GH02: từ chối Shipper sai vùng và người cập nhật sai nhiệm vụ', () => {
  const fixture = demo();
  assert.throws(() => fixture.act('U006', 'assignDelivery', { ...assign, shipperusercode: 'U008' }), /khu vực/);
  const deliverytaskcode = assigned(fixture);
  assert.throws(() => fixture.act('U008', 'deliveryResult', { ...success, deliverytaskcode }), /không thuộc/);
});

test('GH03: chống nhiệm vụ trùng và thu hồi nhiệm vụ chưa bắt đầu', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  assert.throws(() => assigned(fixture), /đang hoạt động/);
  fixture.act('U006', 'reassignDelivery', { deliverytaskcode, shipperusercode: 'U007' });
  fixture.act('U006', 'cancelDelivery', { deliverytaskcode });
  assert.equal(fixture.state.deliveryTasks.at(-1).taskstatus, 'CANCELLED');
  assert.notEqual(assigned(fixture), deliverytaskcode);
});

test('GH04: giao đủ, tạo đúng một lần giao và sự kiện COD', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  fixture.act('U007', 'deliveryResult', { ...success, deliverytaskcode });
  const transaction = fixture.state.codTransactions.find(row => row.shipmentcode === 'VD20261208007');
  const event = fixture.state.deliveryEvents.at(-1);
  assert.equal(event.eventtype, 'DELIVERY_COMPLETED');
  assert.equal(event.shipmentcode, 'VD20261208007');
  assert.equal('parcelcode' in event, false);
  assert.equal(event.deliveryattemptcode, transaction.deliveryattemptcode);
  assert.equal(transaction.amountcollected, 375000);
  assert.throws(() => fixture.act('U007', 'deliveryResult', { ...success, deliverytaskcode }), /đã kết thúc/);
  assert.equal(fixture.state.deliveryEvents.length, 1);
});

test('GH05: thiếu bằng chứng, thu thiếu, chưa thu và thu vượt bị chặn', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  for (const [patch, error] of [
    [{ deliveryproof: '' }, /bằng chứng/],
    [{ amountcollected: 370000 }, /thiếu/],
    [{ amountcollected: 0 }, /thiếu/],
    [{ amountcollected: 380000 }, /vượt/],
  ]) {
    assert.throws(() => fixture.act('U007', 'deliveryResult', { ...success, ...patch, deliverytaskcode }), error);
  }
  assert.equal(attemptsForParcel(fixture.state, parcelcode).length, 0);
  assert.equal(fixture.state.deliveryEvents?.length ?? 0, 0);
});

test('GH06: lưu thất bại có lý do, kho đích xác nhận trước khi giao lại', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  assert.throws(() => fixture.act('U007', 'deliveryResult', { ...failure, failurereason: '', deliverytaskcode }), /lý do/);
  fixture.act('U007', 'deliveryResult', { ...failure, deliverytaskcode });
  assert.throws(() => assigned(fixture), /kho đích/);
  assert.throws(() => fixture.act('U004', 'receiveFailedDelivery', { parcelcode }), /kho đích/);
  fixture.act('U005', 'receiptConfirm', { parcelcode, facilitycode: 'HCM01', reconciliationresult: 'MATCHED' });
  const returned = fixture.state.deliveryTasks.find(t => t.deliverytaskcode === deliverytaskcode);
  assert.equal(returned.returnedtofacilitybyusercode, 'U005');
  assert(Number.isFinite(Date.parse(returned.returnedtofacilityat)));
  assert(fixture.state.receipts.some(r => r.parcelcode === parcelcode));
  const retry = assigned(fixture);
  fixture.act('U007', 'deliveryResult', { ...success, deliverytaskcode: retry });
  assert.deepEqual(attemptsForParcel(fixture.state, parcelcode).map(a => a.deliveryresult), ['FAILED', 'SUCCESS']);
});

test('GH07: giới hạn ba lần giao của demo', () => {
  const fixture = demo();
  for (let i = 0; i < MAX_DELIVERY_ATTEMPTS; i++) {
    const deliverytaskcode = assigned(fixture);
    fixture.act('U007', 'deliveryResult', { ...failure, deliverytaskcode });
    fixture.act('U005', 'receiveFailedDelivery', { parcelcode });
  }
  assert.throws(() => assigned(fixture), /giới hạn/);
  assert.equal(attemptsForParcel(fixture.state, parcelcode).length, 3);
});

test('GH08: chỉ tạo và duyệt hoàn khi kiện ở kho đích', () => {
  const fixture = demo();
  const deliverytaskcode = assigned(fixture);
  fixture.act('U007', 'deliveryResult', { ...failure, deliverytaskcode });
  const payload = { parcelcode, returnreason: 'Không thể giao', returnfacilitycode: 'HN01' };
  assert.throws(() => fixture.act('U006', 'createReturn', payload), /kho đích/);
  fixture.act('U005', 'receiveFailedDelivery', { parcelcode });
  fixture.act('U006', 'createReturn', payload);
  const returnrequestcode = fixture.state.returns.at(-1).returnrequestcode;
  assert.throws(() => fixture.act('U006', 'decideReturn', { returnrequestcode, decision: 'APPROVED' }), /không có quyền/);
  fixture.act('U010', 'decideReturn', { returnrequestcode, decision: 'APPROVED' });
  assert.equal(findReturn(fixture, returnrequestcode).returnstatus, 'APPROVED');
  assert.throws(() => assigned(fixture), /kho đích|hoàn hàng/);
});

test('GH09: hoàn bị từ chối giữ kiện tại kho đích', () => {
  const fixture = demo();
  fixture.act('U010', 'decideReturn', { returnrequestcode: 'HH001', decision: 'REJECTED' });
  assert.equal(findReturn(fixture).returnstatus, 'REJECTED');
  assert.equal(fixture.state.parcels.find(p => p.parcelcode === 'K20261208011').parcelstatus, 'AT_DESTINATION');
});

test('GH10: chỉ kết thúc hoàn sau bàn giao CONFIRMED', () => {
  const fixture = demo();
  const returnrequestcode = 'HH001';
  fixture.act('U010', 'decideReturn', { returnrequestcode, decision: 'APPROVED' });
  assert.throws(() => fixture.act('U004', 'handoverReturn', { returnrequestcode, handoverstatus:'CONFIRMED', receivedbyname:'Shop' }), /kho nhận hoàn/);
  fixture.act('U006', 'departReturn', { returnrequestcode });
  assert.throws(() => fixture.act('U010', 'cancelReturn', { returnrequestcode }), /trước khi/);
  fixture.act('U004', 'receiveReturn', { returnrequestcode });
  fixture.act('U004', 'handoverReturn', { returnrequestcode, handoverstatus:'REJECTED', receivedbyname:'Shop' });
  assert.equal(findReturn(fixture).returnstatus, 'AT_RETURN_FACILITY');
  fixture.act('U004', 'handoverReturn', { returnrequestcode, handoverstatus:'CONFIRMED', receivedbyname:'Shop' });
  assert.equal(findReturn(fixture).returnstatus, 'COMPLETED');
  assert.equal(fixture.state.returnHandovers.at(-1).handoverstatus, 'CONFIRMED');
});

test('GH11: sự cố chặn được phân công, xử lý và giữ lịch sử khi đóng', () => {
  const fixture = demo();
  const incidentcode = openIncident(fixture);
  assert.throws(() => assigned(fixture), /sự cố chặn/);
  assert.throws(() => fixture.act('U006', 'updateIncident', { incidentcode, incidentstatus:'CLOSED' }), /không hợp lệ/);
  fixture.act('U006', 'updateIncident', { incidentcode, incidentstatus:'IN_PROGRESS', assignedusercode:'U005' });
  fixture.act('U005', 'updateIncident', { incidentcode, incidentstatus:'RESOLVED', resolution:'Đã xác minh tuyến đúng' });
  fixture.act('U006', 'updateIncident', { incidentcode, incidentstatus:'CLOSED' });
  const incident = fixture.state.incidents.at(-1);
  assert.equal(incident.assignedusercode, 'U005');
  assert.equal(incident.resolvedbyusercode, 'U005');
  assert.equal(incident.resolution, 'Đã xác minh tuyến đúng');
  assert.equal(fixture.state.tracking.filter(e => e.note.includes(incidentcode)).length, 3);
  assigned(fixture);
});

test('GH12: sự cố không chặn và chỉ Quản lý xác nhận mất kiện', () => {
  const fixture = demo();
  openIncident(fixture, { blocksflow: false, incidenttype:'Chậm giao' });
  const deliverytaskcode = assigned(fixture);
  const incidentcode = openIncident(fixture, { incidenttype:'Mất kiện' });
  fixture.act('U006', 'updateIncident', { incidentcode, incidentstatus:'IN_PROGRESS' });
  assert.throws(() => fixture.act('U007', 'deliveryResult', { ...success, deliverytaskcode }), /sự cố chặn/);
  const resolution = { incidentcode, incidentstatus:'RESOLVED', resolution:'Đã xác minh thất lạc', confirmlost:true };
  assert.throws(() => fixture.act('U006', 'updateIncident', resolution), /Quản lý/);
  fixture.act('U010', 'updateIncident', resolution);
  assert.equal(fixture.state.parcels.find(p => p.parcelcode === parcelcode).parcelstatus, 'LOST');
  assert.equal(fixture.state.deliveryTasks.at(-1).taskstatus, 'CANCELLED');
});

test('GH13: bộ dữ liệu có đủ nhiệm vụ và giữ đúng mã liên kết', () => {
  const { state } = demo();
  assert(state.deliveryTasks.length > 0);
  assert.equal(new Set(state.deliveryTasks.map(t => t.deliverytaskcode)).size, state.deliveryTasks.length);
  assert(state.deliveryTasks.every(t => state.parcels.some(p => p.parcelcode === t.parcelcode) &&
    state.users.some(u => u.usercode === t.shipperusercode && u.role === 'SHIPPER')));
  assert(state.deliveryAttempts.every(a => state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode)));
  assert(state.returns.some(r => r.returnstatus === 'APPROVED'));
  assert(state.incidents.some(i => i.blocksflow) && state.incidents.some(i => !i.blocksflow));
});

test('GH14: sự kiện giao đủ trỏ đến lần thực thu nếu kiện cuối không thu thêm', () => {
  const fixture = demo();
  const shipmentcode = 'VD20261208020';
  fixture.state.shipments.find(s => s.shipmentcode === shipmentcode).codamount = 100000;
  const collection = attemptsForParcel(fixture.state, 'K20261208020')
    .find(a => a.deliveryresult === 'SUCCESS');
  collection.amountcollected = 100000;
  collection.collectedat = collection.deliverytime;
  fixture.act('U006', 'assignDelivery', { parcelcode: 'K20261208021', shipperusercode: 'U008' });
  assert.equal(fixture.state.deliveryEvents?.length ?? 0, 0);
  fixture.act('U008', 'deliveryResult', { ...success, amountcollected: 0, deliverytaskcode: fixture.state.deliveryTasks.at(-1).deliverytaskcode });
  const event = fixture.state.deliveryEvents.at(-1);
  assert.equal(event.deliveryattemptcode, collection.deliveryattemptcode);
  assert.equal(event.amountcollected, 100000);
  assert.equal(fixture.state.codTransactions.find(c => c.shipmentcode === shipmentcode).deliveryattemptcode, collection.deliveryattemptcode);
});

test('TC01: một phiếu phân bổ hai COD, chống gửi lại và ghi chênh lệch', () => {
  const fixture = demo();
  const task = assigned(fixture);
  fixture.act('U007', 'deliveryResult', { ...success, deliverytaskcode: task });
  const cod = fixture.state.codTransactions.find(row => row.shipmentcode === 'VD20261208007');
  const payload = {
    codtransactioncodes: ['COD018', cod.codtransactioncode],
    amountsubmitted: 50000,
    requestkey: 'test-multi-cod',
  };

  fixture.act('U007', 'createCash', payload);
  const handover = fixture.state.cashHandovers.at(-1);
  assert.equal(handover.discrepancyamount, -345000);
  assert.deepEqual(handover.details.map(row => row.allocatedamount), [20000, 30000]);
  const count = fixture.state.cashHandovers.length;
  fixture.act('U007', 'createCash', payload);
  assert.equal(fixture.state.cashHandovers.length, count);
  assert.throws(() => fixture.act('U007', 'createCash', {
    ...payload, amountsubmitted: 60000,
  }), /dữ liệu nộp tiền khác/);
  fixture.act('U009', 'confirmCash', { cashhandovercode: handover.cashhandovercode });
  assert.equal(fixture.state.cashHandovers.at(-1).handoverstatus, 'DISCREPANCY');
});

test('GH15: hủy yêu cầu đã duyệt khi kiện chưa rời kho đích', () => {
  const fixture = demo();
  const returnrequestcode = 'HH001';
  fixture.act('U010', 'decideReturn', { returnrequestcode, decision: 'APPROVED' });
  fixture.act('U010', 'cancelReturn', { returnrequestcode });
  assert.equal(findReturn(fixture).returnstatus, 'CANCELLED');
  assert.equal(fixture.state.parcels.find(p => p.parcelcode === 'K20261208011').parcelstatus, 'AT_DESTINATION');
});

test('TC02: đợt đã duyệt rồi tranh chấp vẫn giữ vận đơn', () => {
  const fixture = demo();
  fixture.act('U009', 'submitSettlement', { settlementcode: 'DS002' });
  fixture.act('U010', 'approveSettlement', { settlementcode: 'DS002' });
  fixture.act('U009', 'disputeSettlement', { settlementcode: 'DS002', reason: 'Kiểm tra phí' });
  const settlement = fixture.state.settlements.find(item => item.settlementcode === 'DS002');
  assert.throws(() => fixture.act('U009', 'createSettlement', {
    shopcode: settlement.shopcode,
    shipmentcodes: settlement.details[0].shipmentcode,
  }), /đã chốt/);
});
