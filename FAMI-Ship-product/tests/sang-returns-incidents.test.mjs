import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../dist/data.js';
import { perform as performCore } from '../dist/core.js';
import { performSangReturnsIncidents as perform } from '../dist/sang-returns-incidents.js';

const user = (state, code) => state.users.find(u => u.usercode === code);
const parcel = (state, code) => state.parcels.find(p => p.parcelcode === code);
const request = (state, code) => state.returns.find(r => r.returnrequestcode === code);
const invoke = (state, code, action, payload) => perform(state, user(state, code), action, payload);
const returnInput = parcelcode => ({ parcelcode, returnreason: 'Người nhận từ chối', returnfacilitycode: 'HN01', returnaddress: 'Kho Hà Nội', returnfee: 0 });
const throughCore = (state, code, action, payload) => performCore(state, code && user(state, code), action, payload);

test('return request may be prepared before warehouse receipt, but only manager approves after matched receipt', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208007');
  p.parcelstatus = 'DELIVERY_FAILED';
  invoke(state, 'U006', 'createReturn', returnInput(p.parcelcode));
  const r = state.returns.at(-1);
  assert.equal(r.returnstatus, 'REQUESTED');
  assert.throws(() => invoke(state, 'U011', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'APPROVED' }), /quyền/);
  assert.throws(() => invoke(state, 'U010', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'APPROVED' }), /kho đích/);
  p.parcelstatus = 'AT_DESTINATION';
  p.currentfacilitycode = p.finalfacilitycode;
  state.receipts = state.receipts.filter(x => x.parcelcode !== p.parcelcode || x.facilitycode !== p.finalfacilitycode);
  assert.throws(() => invoke(state, 'U010', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'APPROVED' }), /xác nhận/);
  state.receipts.push({ parcelcode: p.parcelcode, facilitycode: p.finalfacilitycode, reconciliationresult: 'MATCHED' });
  invoke(state, 'U010', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'APPROVED' });
  assert.equal(r.returnstatus, 'APPROVED');
  assert.equal(p.parcelstatus, 'RETURN_APPROVED');
  assert.equal(state.tracking.at(-1).previousstatus, 'AT_DESTINATION');
  assert.equal(state.tracking.at(-1).newstatus, 'RETURN_APPROVED');
  assert.throws(() => invoke(state, 'U006', 'createReturn', returnInput(p.parcelcode)), /Trạng thái|đã có/);
});

test('return rejection leaves parcel unchanged and permits new request', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208007');
  invoke(state, 'U006', 'createReturn', returnInput(p.parcelcode));
  const r = state.returns.at(-1);
  const before = p.parcelstatus;
  invoke(state, 'U010', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'REJECTED', reason: 'Có thể giao lại' });
  assert.equal(r.returnstatus, 'REJECTED');
  assert.equal(p.parcelstatus, before);
  invoke(state, 'U006', 'createReturn', returnInput(p.parcelcode));
  assert.notEqual(state.returns.at(-1).returnrequestcode, r.returnrequestcode);
});

test('cancel approved return ignores historical outbound trip but blocks departed return trip', () => {
  const state = createSeed();
  const r = request(state, 'HH002');
  const p = parcel(state, r.parcelcode);
  state.trips.push({ tripcode: 'CH900', tripstatus: 'DEPARTED', parcels: [{ parcelcode: p.parcelcode }] });
  invoke(state, 'U006', 'cancelReturn', { returnrequestcode: r.returnrequestcode, reason: 'Khách đổi ý' });
  assert.equal(r.returnstatus, 'CANCELLED');
  assert.equal(p.parcelstatus, 'AT_DESTINATION');

  const another = createSeed();
  const r2 = request(another, 'HH002');
  another.trips.push({ tripcode: 'CH901', returnrequestcode: r2.returnrequestcode, tripstatus: 'DEPARTED', parcels: [{ parcelcode: r2.parcelcode }] });
  assert.throws(() => invoke(another, 'U006', 'cancelReturn', { returnrequestcode: r2.returnrequestcode, reason: 'Khách đổi ý' }), /xuất phát/);
});

test('warehouse return milestones and handover only complete on confirmed receipt', () => {
  const state = createSeed();
  const r = request(state, 'HH002');
  assert.throws(() => invoke(state, 'U004', 'handoverReturn', { returnrequestcode: r.returnrequestcode, handoverstatus: 'CONFIRMED', receivedbyname: 'Shop' }), /kho nhận hoàn/);
  invoke(state, 'U006', 'departReturn', { returnrequestcode: r.returnrequestcode });
  assert.equal(r.returnstatus, 'IN_TRANSIT');
  assert.throws(() => invoke(state, 'U005', 'receiveReturn', { returnrequestcode: r.returnrequestcode }), /phạm vi/);
  invoke(state, 'U004', 'receiveReturn', { returnrequestcode: r.returnrequestcode });
  assert.equal(r.returnstatus, 'AT_RETURN_FACILITY');
  invoke(state, 'U004', 'handoverReturn', { returnrequestcode: r.returnrequestcode, handoverstatus: 'REJECTED', receivedbyname: 'Shop' });
  assert.equal(r.returnstatus, 'AT_RETURN_FACILITY');
  assert.equal(parcel(state, r.parcelcode).parcelstatus, 'AT_RETURN_FACILITY');
  invoke(state, 'U004', 'handoverReturn', { returnrequestcode: r.returnrequestcode, handoverstatus: 'CONFIRMED', receivedbyname: 'Shop' });
  assert.equal(r.returnstatus, 'COMPLETED');
  assert.equal(parcel(state, r.parcelcode).parcelstatus, 'RETURNED');
});

test('incident scope, transition order, resolution and history are enforced', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208007');
  state.deliveryTasks.push({ deliverytaskcode: 'GH900', parcelcode: p.parcelcode, shipperusercode: 'U007', taskstatus: 'FAILED' });
  assert.throws(() => invoke(state, 'U001', 'createIncident', { parcelcode: p.parcelcode, incidenttype: 'Hư hỏng', description: 'Rách' }), /quyền/);
  invoke(state, 'U007', 'createIncident', { parcelcode: p.parcelcode, incidenttype: 'Hư hỏng', description: 'Rách', blocksflow: true });
  const incident = state.incidents.at(-1);
  assert.equal(incident.blocksflow, true);
  assert.throws(() => invoke(state, 'U006', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'CLOSED', resolution: 'Đã xử lý' }), /trạng thái/);
  assert.throws(() => invoke(state, 'U006', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'IN_PROGRESS', blocksflow: false }), /bỏ chặn/);
  invoke(state, 'U006', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'IN_PROGRESS', assignedusercode: 'U006' });
  assert.throws(() => invoke(state, 'U006', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'RESOLVED' }), /kết quả/);
  invoke(state, 'U006', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'RESOLVED', resolution: 'Đã kiểm tra và xử lý', blocksflow: false });
  assert.equal(incident.resolvedbyusercode, 'U006');
  assert.ok(incident.resolvedat);
  invoke(state, 'U010', 'updateIncident', { incidentcode: incident.incidentcode, incidentstatus: 'CLOSED' });
  assert.equal(incident.incidentstatus, 'CLOSED');
  assert.equal(incident.resolution, 'Đã kiểm tra và xử lý');
  assert.ok(state.incidents.includes(incident));
});

test('suspected lost parcel requires manager confirmation before LOST transition', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208007');
  state.deliveryTasks.push({ deliverytaskcode: 'GH900', parcelcode: p.parcelcode, shipperusercode: 'U007', taskstatus: 'FAILED' });
  invoke(state, 'U007', 'createIncident', { parcelcode: p.parcelcode, incidenttype: 'Mất kiện', description: 'Không tìm thấy kiện' });
  const i = state.incidents.at(-1);
  assert.equal(i.blocksflow, true);
  assert.equal(p.parcelstatus, 'AT_DESTINATION');
  assert.throws(() => invoke(state, 'U006', 'confirmLostParcel', { incidentcode: i.incidentcode }), /quyền/);
  invoke(state, 'U010', 'confirmLostParcel', { incidentcode: i.incidentcode, resolution: 'Đã xác minh mất kiện' });
  assert.equal(p.parcelstatus, 'LOST');
  assert.equal(i.incidentstatus, 'RESOLVED');
  assert.equal(state.tracking.at(-1).newstatus, 'LOST');
});

test('core boundary rejects null and inactive users without changing state', () => {
  const state = createSeed();
  const before = structuredClone(state);
  assert.throws(() => throughCore(state, null, 'createReturn', returnInput('K20261208007')), /Phiên đăng nhập/);
  user(state, 'U006').accountstatus = 'INACTIVE';
  assert.throws(() => throughCore(state, 'U006', 'createReturn', returnInput('K20261208007')), /Phiên đăng nhập/);
  user(state, 'U006').accountstatus = 'ACTIVE';
  assert.deepEqual(state, before);
});

test('core boundary enforces Shop scope, foreign keys and nonnegative return fee', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208007');
  const shop = state.shipments.find(s => s.shipmentcode === p.shipmentcode).shopcode;
  const wrongShop = state.users.find(u => u.role === 'SHOP' && !u.shops.includes(shop));
  const owner = state.users.find(u => u.role === 'SHOP' && u.shops.includes(shop));
  const before = structuredClone(state);
  assert.throws(() => performCore(state, wrongShop, 'createReturn', returnInput(p.parcelcode)), /ngoài phạm vi/);
  assert.throws(() => throughCore(state, 'U006', 'createReturn', returnInput('K999999')), /không tồn tại/);
  assert.throws(() => performCore(state, owner, 'createReturn', { ...returnInput(p.parcelcode), returnfacilitycode: 'BAD' }), /Kho nhận hoàn/);
  assert.throws(() => performCore(state, owner, 'createReturn', { ...returnInput(p.parcelcode), returnfee: -1 }), /không âm/);
  assert.deepEqual(state, before);
  const result = performCore(state, owner, 'createReturn', returnInput(p.parcelcode));
  assert.equal(result.state.returns.at(-1).createdbyusercode, owner.usercode);
  assert.equal(result.state.audit.at(-1).action, 'createReturn');
  assert.deepEqual(state, before);
});

test('core rollback preserves source when return transition or incident update fails', () => {
  const state = createSeed();
  const r = request(state, 'HH001');
  const p = parcel(state, r.parcelcode);
  p.parcelstatus = 'OUT_FOR_DELIVERY';
  const before = structuredClone(state);
  // Receipt is present, but the parcel is not AT_DESTINATION.
  assert.throws(() => throughCore(state, 'U010', 'decideReturn', { returnrequestcode: r.returnrequestcode, decision: 'APPROVED' }), /kho đích/);
  assert.deepEqual(state, before);
  const i = state.incidents[0];
  assert.throws(() => throughCore(state, 'U010', 'updateIncident', { incidentcode: i.incidentcode, incidentstatus: 'RESOLVED', resolution: 'Xong' }), /trạng thái/);
  assert.deepEqual(state, before);
  assert.equal(p.parcelstatus, before.parcels.find(x => x.parcelcode === p.parcelcode).parcelstatus);
});

test('core keeps full return and incident history and records valid parcel transition', () => {
  let state = createSeed();
  const sourceReturnCount = state.returns.length;
  const sourceTrackingCount = state.tracking.length;
  const sourceIncidentCount = state.incidents.length;
  const p = parcel(state, 'K20261208007');
  const dispatch = user(state, 'U006');
  state = performCore(state, dispatch, 'createReturn', returnInput(p.parcelcode)).state;
  const newReturn = state.returns.at(-1);
  state = performCore(state, user(state, 'U010'), 'decideReturn', { returnrequestcode: newReturn.returnrequestcode, decision: 'REJECTED', reason: 'Thử giao lại' }).state;
  assert.equal(state.returns.length, sourceReturnCount + 1);
  assert.equal(state.returns.at(-1).returnstatus, 'REJECTED');
  assert.equal(state.tracking.length, sourceTrackingCount);

  state = performCore(state, user(state, 'U006'), 'createIncident', { parcelcode: p.parcelcode, incidenttype: 'Chậm giao', description: 'Chậm tuyến', blocksflow: false }).state;
  const incidentCode = state.incidents.at(-1).incidentcode;
  state = performCore(state, user(state, 'U006'), 'updateIncident', { incidentcode: incidentCode, incidentstatus: 'IN_PROGRESS' }).state;
  state = performCore(state, user(state, 'U006'), 'updateIncident', { incidentcode: incidentCode, incidentstatus: 'RESOLVED', resolution: 'Đã điều phối lại' }).state;
  state = performCore(state, user(state, 'U006'), 'updateIncident', { incidentcode: incidentCode, incidentstatus: 'CLOSED' }).state;
  assert.equal(state.incidents.length, sourceIncidentCount + 1);
  assert.equal(state.incidents.at(-1).resolution, 'Đã điều phối lại');
  assert.ok(state.incidents.at(-1).closedat);
  assert.equal(state.audit.filter(a => a.entity === p.parcelcode).length >= 2, true);
});

test('invalid parcel transition through core is rejected without partial return mutation', () => {
  const state = createSeed();
  const p = parcel(state, 'K20261208001');
  state.incidents.push({ incidentcode: 'SC900', parcelcode: p.parcelcode, incidenttype: 'Mất kiện', description: 'Không thấy kiện', reportedbyusercode: 'U004', reportedat: new Date().toISOString(), incidentstatus: 'OPEN', blocksflow: true });
  const before = structuredClone(state);
  assert.throws(() => throughCore(state, 'U010', 'confirmLostParcel', { incidentcode: 'SC900', resolution: 'Đã xác minh' }), /Chuyển trạng thái/);
  assert.deepEqual(state, before);
});

test('BR-GH-17 blocking incident prevents delivery assignment until resolved', () => {
  let state = createSeed();
  const parcelcode = 'K20261208007';
  state = throughCore(state, 'U006', 'createIncident', { parcelcode, incidenttype: 'Sai tuyến', description: 'Cần xác minh kho' }).state;
  const incidentcode = state.incidents.at(-1).incidentcode;
  assert.equal(state.incidents.at(-1).blocksflow, true);
  const before = structuredClone(state);
  assert.throws(() => throughCore(state, 'U006', 'assignDelivery', { parcelcode, shipperusercode: 'U007' }), /sự cố|chặn/i);
  assert.deepEqual(state, before);
  state = throughCore(state, 'U006', 'updateIncident', { incidentcode, incidentstatus: 'IN_PROGRESS' }).state;
  state = throughCore(state, 'U006', 'updateIncident', { incidentcode, incidentstatus: 'RESOLVED', resolution: 'Đã xác minh kho' }).state;
  assert.equal(state.incidents.at(-1).incidentstatus, 'RESOLVED');
});
