import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../dist/data.js';
import { perform } from '../dist/core.js';
import { eligibleParcels, eligibleShippers } from '../dist/sang-delivery.js';

function fixture(cod = 120000, count = 1) {
  const state = createSeed();
  state.shipments.push({...state.shipments[0], shipmentcode: 'SHP-SANG', shopcode: 'SHOP001', codamount: cod,
    deliveryprovincecode: 'HCM', receiverphone: '0912345678'});
  for (let i = 1; i <= count; i++) {
    const parcelcode = `PCL-SANG-${i}`;
    state.parcels.push({parcelcode, shipmentcode: 'SHP-SANG', parceldescription: 'Test', weight: 1,
      parcelcondition: 'NORMAL', parcelstatus: 'AT_DESTINATION', currentfacilitycode: 'HCM01', finalfacilitycode: 'HCM01'});
    state.receipts.push({warehousereceiptcode: `PN-SANG-${i}`, parcelcode, facilitycode: 'HCM01',
      confirmedbyusercode: 'U005', receivedat: '2026-12-08T09:00:00Z', reconciliationresult: 'MATCHED'});
  }
  return state;
}
const user = (s, code) => s.users.find(u => u.usercode === code);
const run = (s, code, action, payload) => perform(s, user(s, code), action, payload).state;
const assign = (s, parcelcode = 'PCL-SANG-1', shipper = 'U007', key) =>
  run(s, 'U006', 'assignDelivery', {parcelcode, shipperusercode: shipper, ...(key ? {idempotencyKey: key} : {})});
const handover = (s, taskcode) => run(s, 'U005', 'confirmDeliveryHandover', {deliverytaskcode: taskcode, shipperusercode: 'U007'});
const result = (s, taskcode, amount, extra = {}) => run(s, 'U007', 'deliveryResult', {deliverytaskcode: taskcode,
  deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: amount,
  ...(amount ? {collectionmethod: 'CASH', collectedat: '2026-12-08T12:00:00Z'} : {}), ...extra});

test('assignment requires confirmed destination receipt and matching shipper', () => {
  const state = fixture();
  assert(eligibleParcels(state, user(state, 'U006')).some(p => p.parcelcode === 'PCL-SANG-1'));
  assert.equal(eligibleShippers(state, 'PCL-SANG-1')[0].usercode, 'U007');
  assert.throws(() => assign(state, 'PCL-SANG-1', 'U008'), /Shipper/);
  state.receipts.pop();
  assert.throws(() => assign(state), /Kho đích/);
  state.receipts.push({warehousereceiptcode: 'PNT', parcelcode: 'PCL-SANG-1', facilitycode: 'HCM01', reconciliationresult: 'MATCHED'});
  const next = assign(state);
  assert.equal(next.parcels.at(-1).parcelstatus, 'AT_DESTINATION');
  assert.equal(next.deliveryTasks.at(-1).taskstatus, 'ASSIGNED');
  assert.throws(() => assign(next), /nhiệm vụ giao/);
});

test('handover is warehouse owned; wrong actor and wrong shipper are rejected', () => {
  let state = assign(fixture());
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  assert.throws(() => run(state, 'U007', 'confirmDeliveryHandover', {deliverytaskcode: code}), /quyền/);
  assert.throws(() => run(state, 'U005', 'confirmDeliveryHandover', {deliverytaskcode: code, shipperusercode: 'U008'}), /không khớp/);
  assert.throws(() => result(state, code, 120000), /chưa bắt đầu/);
  state = handover(state, code);
  assert.equal(state.deliveryTasks.at(-1).taskstatus, 'IN_PROGRESS');
  assert.equal(state.parcels.at(-1).parcelstatus, 'OUT_FOR_DELIVERY');
});

test('successful COD delivery writes attempt, tracking and one outbox event, not COD transaction', () => {
  let state = assign(fixture());
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  const previousCod = state.codTransactions.length;
  const previousTracking = state.tracking.length;
  state = result(state, code, 120000);
  assert.equal(state.parcels.at(-1).parcelstatus, 'DELIVERED');
  assert.equal(state.deliveryTasks.at(-1).taskstatus, 'COMPLETED');
  assert.equal(state.deliveryAttempts.at(-1).amountcollected, 120000);
  assert.equal(state.tracking.length, previousTracking + 1);
  assert.equal(state.codTransactions.length, previousCod);
  assert.equal(state.sangOutbox.length, 1);
  assert.equal(state.sangOutbox[0].amountCollected, 120000);
  assert.equal(state.sangOutbox[0].collections[0].deliveryAttemptCode, state.deliveryAttempts.at(-1).deliveryattemptcode);
  assert.throws(() => result(state, code, 120000), /chưa bắt đầu/);
});

test('COD zero still emits completion with no collection evidence', () => {
  let state = assign(fixture(0));
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = result(handover(state, code), code, 0);
  assert.equal(state.sangOutbox.length, 1);
  assert.equal(state.sangOutbox[0].amountCollected, 0);
  assert.deepEqual(state.sangOutbox[0].collections, []);
  assert.equal(state.sangOutbox[0].deliveryAttemptCode, state.deliveryAttempts.at(-1).deliveryattemptcode);
});

test('invalid success, amount, and collection fields reject without mutating input', () => {
  let state = assign(fixture());
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  const before = structuredClone(state);
  assert.throws(() => result(state, code, 0), /thu đủ COD/);
  assert.throws(() => result(state, code, 120001), /vượt COD/);
  assert.throws(() => result(state, code, -1), /không âm/);
  assert.throws(() => result(state, code, 120000, {deliveryproof: ''}), /bằng chứng/);
  assert.throws(() => result(state, code, 120000, {collectedat: ''}), /[Tt]hời điểm thu/);
  assert.deepEqual(state, before);
});

test('partial collection on failed delivery is retained, without completion event or retry assignment', () => {
  let state = assign(fixture());
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  state = run(state, 'U007', 'deliveryResult', {deliverytaskcode: code, deliveryresult: 'FAILED', failurereason: 'Không đủ tiền',
    amountcollected: 20000, collectionmethod: 'CASH', collectedat: '2026-12-08T12:00:00Z'});
  assert.equal(state.deliveryAttempts.at(-1).amountcollected, 20000);
  assert.equal(state.parcels.at(-1).parcelstatus, 'DELIVERY_FAILED');
  assert.equal(state.sangOutbox?.length ?? 0, 0);
  assert.throws(() => assign(state), /Kho đích/);
  state = run(state, 'U005', 'receiveFailedDelivery', {parcelcode: 'PCL-SANG-1'});
  assert.equal(state.deliveryTasks.at(-1).returnedtofacilitybyusercode, 'U005');
  assert.throws(() => assign(state), /Hùng đối soát/);
});

test('two-parcel shipment waits for last parcel and identifies actual collection attempt', () => {
  let state = fixture(120000, 2);
  state = assign(state, 'PCL-SANG-1');
  const first = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, first);
  state = result(state, first, 120000);
  assert.equal(state.sangOutbox?.length ?? 0, 0);
  const collectedAttempt = state.deliveryAttempts.at(-1).deliveryattemptcode;
  state = assign(state, 'PCL-SANG-2');
  const second = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, second);
  state = result(state, second, 0);
  assert.equal(state.sangOutbox.length, 1);
  assert.equal(state.sangOutbox[0].collections.length, 1);
  assert.equal(state.sangOutbox[0].collections[0].deliveryAttemptCode, collectedAttempt);
  assert.equal(state.sangOutbox[0].triggerParcelCode, 'PCL-SANG-2');
});

test('idempotent assignment and result retries return prior state, while conflicting key is rejected', () => {
  let state = assign(fixture(), 'PCL-SANG-1', 'U007', 'assign-1');
  const taskcode = state.deliveryTasks.at(-1).deliverytaskcode;
  const retried = assign(state, 'PCL-SANG-1', 'U007', 'assign-1');
  assert.equal(retried.deliveryTasks.length, state.deliveryTasks.length);
  assert.throws(() => assign(state, 'PCL-SANG-1', 'U008', 'assign-1'), /Idempotency-Key/);
  state = handover(state, taskcode);
  const payload = {deliverytaskcode: taskcode, deliveryresult: 'SUCCESS', deliveryproof: 'Biên nhận', amountcollected: 120000,
    collectionmethod: 'CASH', collectedat: '2026-12-08T12:00:00Z', idempotencyKey: 'result-1'};
  state = run(state, 'U007', 'deliveryResult', payload);
  const eventId = state.sangOutbox[0].eventId;
  const retriedResult = run(state, 'U007', 'deliveryResult', payload);
  assert.equal(retriedResult.deliveryAttempts.length, state.deliveryAttempts.length);
  assert.equal(retriedResult.sangOutbox[0].eventId, eventId);
  assert.throws(() => run(state, 'U007', 'deliveryResult', {...payload, amountcollected: 100000}), /Idempotency-Key/);
});

test('a different actor cannot reuse a successful idempotency key', () => {
  const state = assign(fixture(), 'PCL-SANG-1', 'U007', 'shared-key');
  assert.throws(() => run(state, 'U001', 'assignDelivery', {parcelcode: 'PCL-SANG-1', shipperusercode: 'U007', idempotencyKey: 'shared-key'}), /quyền/);
});

test('collection and delivery times must be real timestamps', () => {
  let state = assign(fixture());
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  assert.throws(() => result(state, code, 120000, {collectedat: 'not-a-date'}), /[Tt]hời điểm thu/);
  assert.throws(() => result(state, code, 120000, {deliverytime: 'not-a-date'}), /[Tt]hời điểm giao/);
});

test('retry limit blocks a fourth assignment after three failed attempts', () => {
  let state = fixture(0);
  for (let n = 0; n < 3; n++) {
    state = assign(state);
    const code = state.deliveryTasks.at(-1).deliverytaskcode;
    state = handover(state, code);
    state = run(state, 'U007', 'deliveryResult', {deliverytaskcode: code, deliveryresult: 'FAILED', failurereason: 'Không gặp người nhận', amountcollected: 0});
    state = run(state, 'U005', 'receiveFailedDelivery', {parcelcode: 'PCL-SANG-1'});
  }
  assert.equal(state.deliveryAttempts.filter(a => a.deliverytaskcode.startsWith('GH')).length >= 3, true);
  assert.throws(() => assign(state), /giới hạn/);
});

test('cancel and reassign preserve task history and reject changes after handover', () => {
  let state = fixture();
  state.users.push({...user(state, 'U007'), usercode: 'U012', username: 'shipper.hcm.2'});
  state = assign(state);
  const first = state.deliveryTasks.at(-1).deliverytaskcode;
  state = run(state, 'U006', 'reassignDelivery', {deliverytaskcode: first, shipperusercode: 'U012'});
  const second = state.deliveryTasks.at(-1).deliverytaskcode;
  assert.notEqual(first, second);
  assert.equal(state.deliveryTasks.find(t => t.deliverytaskcode === first).taskstatus, 'CANCELLED');
  assert.equal(state.deliveryTasks.at(-1).shipperusercode, 'U012');
  state = run(state, 'U006', 'cancelDelivery', {deliverytaskcode: second, reason: 'Thay đổi lịch'});
  assert.equal(state.deliveryTasks.find(t => t.deliverytaskcode === second).taskstatus, 'CANCELLED');
  state = assign(state);
  const third = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, third);
  assert.throws(() => run(state, 'U006', 'cancelDelivery', {deliverytaskcode: third}), /trước khi Shipper nhận/);
  assert.throws(() => run(state, 'U006', 'reassignDelivery', {deliverytaskcode: third, shipperusercode: 'U012'}), /trước khi Shipper nhận/);
  assert.equal(state.deliveryTasks.filter(t => t.parcelcode === 'PCL-SANG-1').length, 3);
});

test('blocking incident and approved return prevent assignment; nonblocking incident does not', () => {
  const incident = {incidentcode: 'SC-SANG', parcelcode: 'PCL-SANG-1', incidenttype: 'Chậm giao', description: 'Test',
    reportedbyusercode: 'U006', reportedat: '2026-12-08T09:00:00Z', incidentstatus: 'OPEN', blocksflow: false};
  const state = fixture();
  state.incidents.push(incident);
  assert.equal(assign(state).deliveryTasks.at(-1).parcelcode, 'PCL-SANG-1');
  incident.blocksflow = true;
  assert.throws(() => assign(state), /sự cố/);
  incident.blocksflow = false;
  state.returns.push({returnrequestcode: 'HH-SANG', parcelcode: 'PCL-SANG-1', returnstatus: 'APPROVED'});
  assert.throws(() => assign(state), /hoàn/);
});

test('multi-parcel collections may be split across two successful attempts', () => {
  let state = fixture(120000, 2);
  state = assign(state, 'PCL-SANG-1');
  const first = state.deliveryTasks.at(-1).deliverytaskcode;
  state = result(handover(state, first), first, 50000);
  state = assign(state, 'PCL-SANG-2');
  const second = state.deliveryTasks.at(-1).deliverytaskcode;
  state = result(handover(state, second), second, 70000);
  assert.equal(state.sangOutbox.length, 1);
  assert.deepEqual(state.sangOutbox[0].collections.map(c => c.amountCollected), [50000, 70000]);
  assert.equal(state.sangOutbox[0].amountCollected, 120000);
});

test('COD zero rejects positive collection and wrong shipper cannot submit result', () => {
  let state = assign(fixture(0));
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  assert.throws(() => result(state, code, 1), /vượt COD/);
  assert.throws(() => run(state, 'U008', 'deliveryResult', {deliverytaskcode: code, deliveryresult: 'SUCCESS',
    deliveryproof: 'Biên nhận', amountcollected: 0}), /không thuộc bạn/);
  assert.equal(state.sangOutbox?.length ?? 0, 0);
});

test('inconsistent prior collection rejects final attempt without mutating state or outbox', () => {
  let state = fixture(120000, 2);
  state.parcels.find(p => p.parcelcode === 'PCL-SANG-1').parcelstatus = 'DELIVERED';
  state.deliveryTasks.push({deliverytaskcode: 'GH-SANG-PRIOR', parcelcode: 'PCL-SANG-1', shipperusercode: 'U007', taskstatus: 'COMPLETED'});
  state.deliveryAttempts.push({deliveryattemptcode: 'LG-SANG-PRIOR', deliverytaskcode: 'GH-SANG-PRIOR',
    deliveryresult: 'SUCCESS', amountcollected: 'invalid', collectionmethod: 'CASH', collectedat: '2026-12-08T10:00:00Z'});
  state = assign(state, 'PCL-SANG-2');
  const code = state.deliveryTasks.at(-1).deliverytaskcode;
  state = handover(state, code);
  const before = structuredClone(state);
  assert.throws(() => result(state, code, 120000), /Số COD thực thu trước đó không hợp lệ/);
  assert.deepEqual(state, before);
  assert.equal(state.sangOutbox?.length ?? 0, 0);
});
