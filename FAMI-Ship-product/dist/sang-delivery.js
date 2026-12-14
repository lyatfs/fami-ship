import { assertSangParcelTransition } from './sang-status.js';

// Delivery domain owned by Sang. The caller clones state before invoking this module.
// Warehouse handover/receipt actions are integration adapters until Hieu's API is connected.
const ACTIVE_TASKS = ['ASSIGNED', 'IN_PROGRESS'];
const ACTIVE_RETURNS = ['REQUESTED', 'APPROVED', 'IN_TRANSIT', 'AT_RETURN_FACILITY', 'COMPLETED'];
const stamp = () => new Date().toISOString();
const nextCode = (rows, field, prefix) => prefix + String(rows.reduce((max, row) => Math.max(max, Number(String(row[field] || '').replace(/\D/g, '').slice(-3)) || 0), 0) + 1).padStart(3, '0');
const get = (rows, field, value, name) => {
  const row = rows.find(item => item[field] === value);
  if (!row) throw new Error(`${name} không tồn tại.`);
  return row;
};
const role = (user, allowed) => {
  if (!user || user.accountstatus !== 'ACTIVE' || !allowed.includes(user.role)) throw new Error('Bạn không có quyền thực hiện thao tác này.');
};
const shipmentFor = (state, parcel) => get(state.shipments, 'shipmentcode', parcel.shipmentcode, 'Vận đơn');
const scope = (user, parcel) => {
  if (!user.facilities?.includes(parcel.currentfacilitycode) && !user.facilities?.includes(parcel.finalfacilitycode)) throw new Error('Kiện ngoài phạm vi kho được phân công.');
};
const activeIncident = (state, parcelcode) => state.incidents.some(i => i.parcelcode === parcelcode && i.blocksflow && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus));
const activeReturn = (state, parcelcode) => state.returns.some(r => r.parcelcode === parcelcode && ACTIVE_RETURNS.includes(r.returnstatus));
const destinationReceipt = (state, parcel) => state.receipts.some(r => r.parcelcode === parcel.parcelcode && r.facilitycode === parcel.finalfacilitycode && r.reconciliationresult === 'MATCHED');
const activeTask = (state, parcelcode) => state.deliveryTasks.some(t => t.parcelcode === parcelcode && ACTIVE_TASKS.includes(t.taskstatus));
const attemptsFor = (state, parcelcode) => state.deliveryAttempts.filter(a => state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode && t.parcelcode === parcelcode));
const number = (value, name) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} phải là số không âm.`);
  return n;
};
const validTime = (value, name) => {
  if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Date.parse(value)))
    throw new Error(`${name} không hợp lệ.`);
  return value;
};
const event = (state, parcel, status, user, note, ispublic = true) => {
  assertSangParcelTransition(parcel.parcelstatus, status);
  state.tracking.push({ trackingeventcode: nextCode(state.tracking, 'trackingeventcode', 'TE'), shipmentcode: parcel.shipmentcode,
    parcelcode: parcel.parcelcode, eventtype: status, previousstatus: parcel.parcelstatus, newstatus: status,
    occurredat: stamp(), performedbyusercode: user.usercode, facilitycode: parcel.currentfacilitycode,
    tripcode: null, ispublic, note });
  parcel.parcelstatus = status;
};
const eventId = () => globalThis.crypto?.randomUUID?.() || `delivery-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const requestKey = p => String(p.idempotencyKey || p.idempotencykey || '').trim();
function cached(state, user, action, p) {
  const key = requestKey(p);
  if (!key) return null;
  const fingerprint = JSON.stringify({action, payload: Object.fromEntries(Object.entries(p).filter(([k]) => !['idempotencyKey', 'idempotencykey'].includes(k)))});
  const previous = state.sangIdempotency?.find(x => x.key === key);
  if (previous && (previous.fingerprint !== fingerprint || previous.usercode !== user.usercode))
    throw new Error('Idempotency-Key đã được dùng với nội dung hoặc người dùng khác.');
  return previous ? {result: previous.result} : {key, fingerprint, usercode: user.usercode};
}
function remember(state, cache, result) {
  if (cache?.key) (state.sangIdempotency ||= []).push({key: cache.key, fingerprint: cache.fingerprint, usercode: cache.usercode, result});
  return result;
}
export function eligibleParcels(state, user) {
  role(user, ['DISPATCH']);
  return state.parcels.filter(p => user.facilities.includes(p.finalfacilitycode) && p.parcelstatus === 'AT_DESTINATION'
    && p.currentfacilitycode === p.finalfacilitycode && destinationReceipt(state, p) && !activeTask(state, p.parcelcode)
    && !activeIncident(state, p.parcelcode) && !activeReturn(state, p.parcelcode)
    && attemptsFor(state, p.parcelcode).length < Number(state.sangConfig?.maxDeliveryAttempts ?? 3)
    && !attemptsFor(state, p.parcelcode).some(a => a.deliveryresult === 'FAILED' && Number(a.amountcollected) > 0));
}
export function eligibleShippers(state, parcelcode) {
  const parcel = get(state.parcels, 'parcelcode', parcelcode, 'Kiện');
  const shipment = shipmentFor(state, parcel);
  return state.users.filter(u => u.role === 'SHIPPER' && u.accountstatus === 'ACTIVE'
    && u.facilities?.includes(parcel.finalfacilitycode) && u.areas?.includes(shipment.deliveryprovincecode))
    .map(u => ({...u, openTasks: state.deliveryTasks.filter(t => t.shipperusercode === u.usercode && ACTIVE_TASKS.includes(t.taskstatus)).length}))
    .sort((a, b) => a.openTasks - b.openTasks || a.usercode.localeCompare(b.usercode));
}
function requireAssignable(state, user, parcel) {
  scope(user, parcel);
  if (parcel.parcelstatus !== 'AT_DESTINATION' || parcel.currentfacilitycode !== parcel.finalfacilitycode || !destinationReceipt(state, parcel))
    throw new Error('Kho đích chưa xác nhận nhận kiện hợp lệ.');
  if (activeIncident(state, parcel.parcelcode)) throw new Error('Kiện có sự cố đang chặn luồng.');
  if (activeReturn(state, parcel.parcelcode)) throw new Error('Kiện đang trong luồng hoàn hàng.');
  if (activeTask(state, parcel.parcelcode)) throw new Error('Kiện đã có nhiệm vụ giao đang hoạt động.');
  if (attemptsFor(state, parcel.parcelcode).length >= Number(state.sangConfig?.maxDeliveryAttempts ?? 3)) throw new Error('Đã vượt giới hạn số lần giao.');
  if (attemptsFor(state, parcel.parcelcode).some(a => a.deliveryresult === 'FAILED' && Number(a.amountcollected) > 0))
    throw new Error('Khoản thu thiếu trước đó cần được Hùng đối soát trước khi giao lại.');
}
function appendCompletion(state, shipment) {
  const parcels = state.parcels.filter(p => p.shipmentcode === shipment.shipmentcode);
  if (!parcels.length || !parcels.every(p => p.parcelstatus === 'DELIVERED')) return;
  state.sangOutbox ||= [];
  if (state.sangOutbox.some(e => e.shipmentCode === shipment.shipmentcode && e.eventType === 'DELIVERY_COMPLETED')) return;
  const parcelCodes = new Set(parcels.map(p => p.parcelcode));
  const tasks = state.deliveryTasks.filter(t => parcelCodes.has(t.parcelcode));
  const collections = state.deliveryAttempts.filter(a => a.deliveryresult === 'SUCCESS' && Number(a.amountcollected) > 0)
    .flatMap(a => { const t = tasks.find(x => x.deliverytaskcode === a.deliverytaskcode); return t ? [{deliveryTaskCode: t.deliverytaskcode,
      deliveryAttemptCode: a.deliveryattemptcode, shipperUserCode: t.shipperusercode, amountCollected: Number(a.amountcollected),
      collectionMethod: a.collectionmethod, collectedAt: a.collectedat}] : []; });
  const total = collections.reduce((sum, c) => sum + c.amountCollected, 0);
  if (total !== Number(shipment.codamount)) throw new Error('Số COD thực thu không khớp vận đơn.');
  const finalAttempt = [...state.deliveryAttempts].reverse().find(a => a.deliveryresult === 'SUCCESS' && tasks.some(t => t.deliverytaskcode === a.deliverytaskcode));
  const finalTask = tasks.find(t => t.deliverytaskcode === finalAttempt?.deliverytaskcode);
  const last = collections.at(-1);
  state.sangOutbox.push({eventId: eventId(), eventType: 'DELIVERY_COMPLETED', schemaVersion: 1, occurredAt: stamp(),
    shipmentCode: shipment.shipmentcode, triggerParcelCode: finalTask?.parcelcode || null,
    codAmountRequired: Number(shipment.codamount), amountCollected: total,
    deliveryTaskCode: last?.deliveryTaskCode || finalTask?.deliverytaskcode || null,
    deliveryAttemptCode: last?.deliveryAttemptCode || finalAttempt?.deliveryattemptcode || null,
    shipperUserCode: last?.shipperUserCode || finalTask?.shipperusercode || null, collectionMethod: last?.collectionMethod || null,
    collectedAt: last?.collectedAt || null, collections, dispatchStatus: 'PENDING'});
}

export function performSangDelivery(state, user, action, p = {}) {
  const own = ['assignDelivery', 'reassignDelivery', 'cancelDelivery', 'confirmDeliveryHandover', 'deliveryResult', 'receiveFailedDelivery'];
  if (!own.includes(action)) return undefined;
  role(user, ['assignDelivery', 'reassignDelivery', 'cancelDelivery'].includes(action) ? ['DISPATCH']
    : ['confirmDeliveryHandover', 'receiveFailedDelivery'].includes(action) ? ['WAREHOUSE'] : ['SHIPPER']);
  const cache = cached(state, user, action, p);
  if (cache?.result) return cache.result;
  let result;
  if (action === 'assignDelivery') {
    role(user, ['DISPATCH']);
    const parcel = get(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
    requireAssignable(state, user, parcel);
    const worker = eligibleShippers(state, parcel.parcelcode).find(u => u.usercode === p.shipperusercode);
    if (!worker) throw new Error('Shipper không hoạt động hoặc ngoài khu vực/kho giao.');
    const task = {deliverytaskcode: nextCode(state.deliveryTasks, 'deliverytaskcode', 'GH'), parcelcode: parcel.parcelcode,
      shipperusercode: worker.usercode, assignedbyusercode: user.usercode, assigneddate: stamp(),
      deliveryorder: Number(p.deliveryorder) > 0 ? Number(p.deliveryorder) : state.deliveryTasks.length + 1, taskstatus: 'ASSIGNED'};
    state.deliveryTasks.push(task);
    result = {message: `Đã phân công ${task.deliverytaskcode}; chờ bàn giao kiện.`, go: '#deliveries'};
  } else if (action === 'cancelDelivery' || action === 'reassignDelivery') {
    role(user, ['DISPATCH']);
    const task = get(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode, 'Nhiệm vụ');
    const parcel = get(state.parcels, 'parcelcode', task.parcelcode, 'Kiện');
    scope(user, parcel);
    if (task.taskstatus !== 'ASSIGNED') throw new Error('Chỉ thu hồi hoặc đổi nhiệm vụ trước khi Shipper nhận kiện.');
    if (action === 'cancelDelivery') {
      task.taskstatus = 'CANCELLED'; task.cancelledat = stamp(); task.cancelledbyusercode = user.usercode;
      task.cancelreason = String(p.reason || 'Điều phối thu hồi').trim();
      result = {message: 'Đã thu hồi phân công.'};
    } else {
      const worker = eligibleShippers(state, parcel.parcelcode).find(u => u.usercode === p.shipperusercode);
      if (!worker) throw new Error('Shipper mới không phù hợp khu vực/kho.');
      if (worker.usercode === task.shipperusercode) throw new Error('Shipper mới trùng người đang được giao.');
      task.taskstatus = 'CANCELLED'; task.cancelledat = stamp(); task.cancelledbyusercode = user.usercode;
      task.cancelreason = 'Đổi Shipper trước khi bàn giao';
      const replacement = {...task, deliverytaskcode: nextCode(state.deliveryTasks, 'deliverytaskcode', 'GH'),
        shipperusercode: worker.usercode, assigneddate: stamp(), assignedbyusercode: user.usercode,
        taskstatus: 'ASSIGNED', cancelledat: undefined, cancelledbyusercode: undefined, cancelreason: undefined};
      state.deliveryTasks.push(replacement);
      result = {message: `Đã đổi Shipper, tạo nhiệm vụ ${replacement.deliverytaskcode}.`};
    }
  } else if (action === 'confirmDeliveryHandover') {
    role(user, ['WAREHOUSE']);
    const task = get(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode, 'Nhiệm vụ');
    const parcel = get(state.parcels, 'parcelcode', task.parcelcode, 'Kiện');
    if (task.taskstatus !== 'ASSIGNED' || parcel.parcelstatus !== 'AT_DESTINATION' || !user.facilities.includes(parcel.finalfacilitycode))
      throw new Error('Nhiệm vụ hoặc kiện chưa sẵn sàng bàn giao tại kho đích.');
    if (p.shipperusercode && p.shipperusercode !== task.shipperusercode) throw new Error('Shipper nhận kiện không khớp phân công.');
    if (activeIncident(state, parcel.parcelcode) || activeReturn(state, parcel.parcelcode)) throw new Error('Kiện đang bị chặn hoặc thuộc luồng hoàn.');
    task.taskstatus = 'IN_PROGRESS'; task.handedoverat = stamp(); task.handedoverbyusercode = user.usercode;
    event(state, parcel, 'OUT_FOR_DELIVERY', user, `Kho bàn giao kiện cho Shipper ${task.shipperusercode}`);
    result = {message: 'Đã xác nhận bàn giao thực tế cho Shipper.'};
  } else if (action === 'deliveryResult') {
    role(user, ['SHIPPER']);
    const task = get(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode, 'Nhiệm vụ');
    const parcel = get(state.parcels, 'parcelcode', task.parcelcode, 'Kiện');
    if (task.shipperusercode !== user.usercode || task.taskstatus !== 'IN_PROGRESS' || parcel.parcelstatus !== 'OUT_FOR_DELIVERY')
      throw new Error('Nhiệm vụ không thuộc bạn hoặc chưa bắt đầu giao.');
    if (activeIncident(state, parcel.parcelcode) || activeReturn(state, parcel.parcelcode)) throw new Error('Kiện đang bị chặn hoặc thuộc luồng hoàn.');
    const shipment = shipmentFor(state, parcel);
    const deliveryresult = p.deliveryresult;
    if (!['SUCCESS', 'FAILED'].includes(deliveryresult)) throw new Error('Kết quả giao không hợp lệ.');
    const amount = number(p.amountcollected ?? 0, 'Tiền thực thu');
    const priorAttempts = state.deliveryAttempts.filter(a => a.deliveryresult === 'SUCCESS' && state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode
      && state.parcels.some(q => q.parcelcode === t.parcelcode && q.shipmentcode === shipment.shipmentcode)));
    if (priorAttempts.some(a => !Number.isFinite(Number(a.amountcollected)) || Number(a.amountcollected) < 0))
      throw new Error('Số COD thực thu trước đó không hợp lệ.');
    const prior = priorAttempts.reduce((sum, a) => sum + Number(a.amountcollected), 0);
    const required = number(shipment.codamount, 'COD phải thu');
    if (prior + amount > required) throw new Error('Tiền thực thu vượt COD phải thu của vận đơn.');
    if (deliveryresult === 'SUCCESS' && !String(p.deliveryproof || '').trim()) throw new Error('Giao thành công cần bằng chứng.');
    if (deliveryresult === 'FAILED' && !String(p.failurereason || '').trim()) throw new Error('Giao thất bại cần lý do.');
    if (amount > 0) {
      if (!String(p.collectionmethod || '').trim()) throw new Error('Khoản đã thu cần phương thức thu.');
      validTime(p.collectedat, 'Thời điểm thu');
    }
    if (p.deliverytime) validTime(p.deliverytime, 'Thời điểm giao');
    if (deliveryresult === 'SUCCESS' && state.parcels.filter(q => q.shipmentcode === shipment.shipmentcode && q.parcelcode !== parcel.parcelcode)
      .every(q => q.parcelstatus === 'DELIVERED') && prior + amount !== required)
      throw new Error('Chưa thu đủ COD của vận đơn, không thể xác nhận giao thành công.');
    const attempt = {deliveryattemptcode: nextCode(state.deliveryAttempts, 'deliveryattemptcode', 'LG'), deliverytaskcode: task.deliverytaskcode,
      deliverytime: p.deliverytime || stamp(), deliveryresult, failurereason: deliveryresult === 'FAILED' ? String(p.failurereason).trim() : '',
      deliveryproof: deliveryresult === 'SUCCESS' ? String(p.deliveryproof).trim() : '', note: p.note || '', amountcollected: amount,
      collectionmethod: amount ? p.collectionmethod : null, collectedat: amount ? p.collectedat : null, updatedbyusercode: user.usercode};
    state.deliveryAttempts.push(attempt);
    task.taskstatus = deliveryresult === 'SUCCESS' ? 'COMPLETED' : 'FAILED';
    event(state, parcel, deliveryresult === 'SUCCESS' ? 'DELIVERED' : 'DELIVERY_FAILED', user,
      deliveryresult === 'SUCCESS' ? 'Giao thành công' : `Giao thất bại: ${attempt.failurereason}`);
    if (deliveryresult === 'SUCCESS') appendCompletion(state, shipment);
    result = {message: deliveryresult === 'SUCCESS' ? 'Đã ghi nhận giao thành công.' : 'Đã ghi nhận giao thất bại; chờ kho nhận lại kiện.'};
  } else if (action === 'receiveFailedDelivery') {
    role(user, ['WAREHOUSE']);
    const parcel = get(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
    if (parcel.parcelstatus !== 'DELIVERY_FAILED' || !user.facilities.includes(parcel.finalfacilitycode))
      throw new Error('Chỉ kho đích được xác nhận nhận lại kiện giao thất bại.');
    const task = [...state.deliveryTasks].reverse().find(t => t.parcelcode === parcel.parcelcode && t.taskstatus === 'FAILED');
    if (!task) throw new Error('Không tìm thấy nhiệm vụ giao thất bại.');
    task.returnedtofacilityat = stamp(); task.returnedtofacilitybyusercode = user.usercode;
    parcel.currentfacilitycode = parcel.finalfacilitycode;
    state.receipts.push({warehousereceiptcode: nextCode(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode,
      facilitycode: parcel.finalfacilitycode, pickuptaskcode: null, tripcode: null, confirmedbyusercode: user.usercode,
      receivedat: task.returnedtofacilityat, parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED',
      discrepancydescription: 'Nhận lại sau giao thất bại'});
    event(state, parcel, 'AT_DESTINATION', user, 'Kho đích nhận lại kiện sau giao thất bại');
    result = {message: 'Kho đích đã nhận lại kiện.'};
  }
  return remember(state, cache, result);
}
