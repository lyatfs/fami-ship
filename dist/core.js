import { createSeed } from './data.js';
import { initializeWarehouseState } from './warehouse/master-data.js';
import { performReceiving } from './warehouse/receiving-actions.js';
import { performTransport } from './warehouse/transport-actions.js';
import { performSorting } from './warehouse/sorting-actions.js';
import { performHandover } from './warehouse/handover-actions.js';
import { nextCode as code } from './warehouse/common.js';

const KEY = 'nelms-demo-v2';
export const ROLES = ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'ACCOUNTANT', 'MANAGER', 'ADMIN'];

export const PAGE_ACCESS = {
  overview: ROLES, shipments: ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'ACCOUNTANT', 'MANAGER', 'ADMIN'],
  pickups: ['PICKUP', 'SHIPPER', 'WAREHOUSE', 'DISPATCH', 'MANAGER'], warehouse: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  inventory: ['WAREHOUSE', 'DISPATCH', 'MANAGER'], trips: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  deliveries: ['SHIPPER', 'DISPATCH', 'MANAGER'], returns: ['SHOP', 'WAREHOUSE', 'DISPATCH', 'MANAGER'],
  incidents: ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER'],
  cod: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'], cash: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'],
  settlements: ['SHOP', 'ACCOUNTANT', 'MANAGER'], reports: ['SHOP', 'DISPATCH', 'ACCOUNTANT', 'MANAGER'],
  users: ['ADMIN'], permissions: ['ADMIN'], scopes: ['ADMIN'], tracking: ROLES,
};

export const LABELS = {
  CREATED: 'Mới tạo', PICKUP_ASSIGNED: 'Đã phân công lấy', PICKED_UP: 'Đã lấy hàng',
  AT_SOURCE_FACILITY: 'Đã nhập kho nguồn', IN_TRANSIT: 'Đang vận chuyển',
  AT_TRANSIT_FACILITY: 'Đã đến kho trung chuyển', AT_DESTINATION: 'Đã đến kho đích',
  OUT_FOR_DELIVERY: 'Đang giao', DELIVERY_FAILED: 'Giao không thành công', DELIVERED: 'Đã giao thành công',
  RETURN_APPROVED: 'Đã duyệt hoàn', RETURN_IN_TRANSIT: 'Đang vận chuyển hoàn',
  AT_RETURN_FACILITY: 'Đã đến kho nhận hoàn', RETURNED: 'Đã hoàn hàng', CANCELLED: 'Đã hủy', LOST: 'Thất lạc',
  IN_PROGRESS: 'Đang xử lý', PARTIALLY_DELIVERED: 'Giao một phần', PARTIALLY_RETURNED: 'Hoàn một phần', COMPLETED_MIXED: 'Hoàn tất hỗn hợp',
  ASSIGNED: 'Đã phân công', FAILED: 'Thất bại', PLANNED: 'Đã lập', READY: 'Sẵn sàng', DEPARTED: 'Đã xuất phát', ARRIVED: 'Đã đến',
  LOADED: 'Đã xếp', UNLOADED: 'Đã dỡ', REMOVED: 'Đã bỏ', MATCHED: 'Khớp', MISSING: 'Thiếu', EXTRA: 'Thừa', WRONG_CODE: 'Sai mã', WRONG_FACILITY: 'Sai kho', DAMAGED: 'Hư hỏng', PENDING_REVIEW: 'Chờ xử lý',
  REQUESTED: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Đã từ chối', COMPLETED: 'Hoàn tất',
  OPEN: 'Mới báo', RESOLVED: 'Đã xử lý', CLOSED: 'Đã đóng',
  PENDING: 'Chờ xử lý', COLLECTED: 'Đã thu', PARTIALLY_COLLECTED: 'Thu thiếu', NOT_COLLECTED: 'Chưa thu',
  SUBMITTED: 'Đã nộp', CONFIRMED: 'Đã xác nhận', DISCREPANCY: 'Chênh lệch',
  DRAFT: 'Bản nháp', PENDING_APPROVAL: 'Chờ phê duyệt', PAID: 'Đã thanh toán', DISPUTED: 'Tranh chấp',
  ACTIVE: 'Hoạt động', INACTIVE: 'Ngừng hoạt động', HANDED_OVER: 'Đã bàn giao',
  SHOP: 'Shop trả', RECEIVER: 'Người nhận trả', SUCCESS: 'Thành công', NORMAL: 'Bình thường',
};

export function loadState() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    if (value?.version === 2 && Array.isArray(value.shipments)) return initializeWarehouseState(value);
  } catch { /* corrupt demo storage falls back to a fresh seed */ }
  return createSeed();
}
export function saveState(state) { localStorage.setItem(KEY, JSON.stringify(state)); }
export function resetState() { localStorage.removeItem(KEY); return createSeed(); }
export function now() { return new Date().toISOString(); }
export function money(value) { return value == null ? 'Chưa chốt' : `${Number(value).toLocaleString('vi-VN')} ₫`; }
export function date(value) { return value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—'; }
export function label(value) { return LABELS[value] || value || '—'; }
export function shipmentStatus(state, shipmentcode) {
  const statuses = state.parcels.filter(p => p.shipmentcode === shipmentcode).map(p => p.parcelstatus);
  if (!statuses.length) return 'CREATED';
  if (statuses.every(x => x === 'DELIVERED')) return 'DELIVERED';
  if (statuses.every(x => x === 'RETURNED')) return 'RETURNED';
  if (statuses.every(x => x === 'CANCELLED')) return 'CANCELLED';
  if (statuses.every(x => x === 'LOST')) return 'LOST';
  if (statuses.every(x => ['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'].includes(x))) return 'COMPLETED_MIXED';
  if (statuses.some(x => x === 'DELIVERED')) return 'PARTIALLY_DELIVERED';
  if (statuses.some(x => x === 'RETURNED')) return 'PARTIALLY_RETURNED';
  if (statuses.every(x => x === 'CREATED')) return 'CREATED';
  return 'IN_PROGRESS';
}
export function canView(user, page, state) {
  if (!user || user.accountstatus !== 'ACTIVE') return false;
  if (!PAGE_ACCESS[page]?.includes(user.role)) return false;
  if (Array.isArray(user.permissions)) return user.permissions.includes(page);
  const overrides = state?.rolePermissions?.[user.role];
  return overrides && page in overrides ? !!overrides[page] : true;
}
export function shipmentOf(state, parcel) { return state.shipments.find(s => s.shipmentcode === parcel.shipmentcode); }
export function inScope(state, user, parcel) {
  if (!parcel || !user) return false;
  const shipment = shipmentOf(state, parcel);
  if (user.role === 'SHOP') return user.shops.includes(shipment?.shopcode);
  if (user.role === 'PICKUP') return state.pickupTasks.some(t => t.parcelcodes.includes(parcel.parcelcode) && t.assignedusercode === user.usercode);
  if (user.role === 'SHIPPER' && user.pickupenabled && state.pickupTasks.some(t => t.assignedusercode === user.usercode && t.parcelcodes.includes(parcel.parcelcode))) return true;
  if (user.role === 'SHIPPER') return state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && t.shipperusercode === user.usercode);
  if (user.role === 'WAREHOUSE') return user.facilities.includes(parcel.currentfacilitycode);
  if (user.role === 'DISPATCH') return user.facilities.includes(parcel.currentfacilitycode) || user.facilities.includes(parcel.finalfacilitycode)
    || (!parcel.currentfacilitycode && user.areas?.includes(shipment?.pickupprovincecode));
  return ['ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role);
}
export function visibleShipments(state, user) {
  return state.shipments.filter(s => state.parcels.some(p => p.shipmentcode === s.shipmentcode && inScope(state, user, p)));
}
export function visibleParcels(state, user) { return state.parcels.filter(p => inScope(state, user, p)); }
export function visibleByParcel(state, user, rows, key = 'parcelcode') { return rows.filter(row => inScope(state, user, state.parcels.find(p => p.parcelcode === row[key]))); }
export function blockingIncident(state, parcelcode) { return state.incidents.find(i => i.parcelcode === parcelcode && i.blocksflow && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus)); }
export function settlementTotals(settlement) {
  const totalcod = settlement.details.reduce((n, d) => n + Number(d.codincludedamount || 0), 0);
  const shippingfeedeductions = settlement.details.reduce((n, d) => n + Number(d.shippingfeededuction || 0), 0);
  const returnfeedeductions = settlement.details.reduce((n, d) => n + Number(d.returnfeededuction || 0), 0);
  const otherdeductions = settlement.details.reduce((n, d) => n + Number(d.otherdeduction || 0), 0);
  const feesdeductions = shippingfeedeductions + returnfeedeductions + otherdeductions;
  return { totalcod, shippingfeedeductions, returnfeedeductions, otherdeductions, feesdeductions, amountpayable: Math.max(totalcod - feesdeductions, 0), shopreceivable: Math.max(feesdeductions - totalcod, 0) };
}

const find = (rows, key, value, what = 'Bản ghi') => { const row = rows.find(x => x[key] === value); if (!row) throw new Error(`${what} không tồn tại hoặc ngoài phạm vi.`); return row; };
const requireRole = (user, roles) => { if (!roles.includes(user.role)) throw new Error('Bạn không có quyền thực hiện thao tác này.'); };
const requireScope = (state, user, parcel) => { if (!inScope(state, user, parcel)) throw new Error('Dữ liệu nằm ngoài phạm vi được phân công.'); };
const requireActive = (state, parcel) => { if (blockingIncident(state, parcel.parcelcode)) throw new Error('Kiện đang có sự cố chặn luồng. Hãy xử lý sự cố trước.'); };
const positive = (v, name, zero = false) => { const n = Number(v); if (!Number.isFinite(n) || (zero ? n < 0 : n <= 0)) throw new Error(`${name} phải là số ${zero ? 'không âm' : 'lớn hơn 0'}.`); return n; };
function event(state, parcel, status, user, note, ispublic = true, extra = {}) {
  const previousstatus = parcel.parcelstatus;
  parcel.parcelstatus = status;
  state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, eventscope: 'PARCEL', eventtype: extra.eventtype || status, previousstatus, newstatus: status, occurredat: now(), performedbyusercode: user.usercode, facilitycode: parcel.currentfacilitycode, tripcode: extra.tripcode || null, ispublic, note });
}

function finishTransaction(current, state, user, result) {
  for (const shipment of state.shipments) {
    const shipmentcode = shipment.shipmentcode;
    const previousstatus = current.shipments.some(row => row.shipmentcode === shipmentcode) ? shipmentStatus(current, shipmentcode) : null;
    const newstatus = shipmentStatus(state, shipmentcode);
    if (previousstatus === newstatus) continue;
    state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode, parcelcode: null, eventscope: 'SHIPMENT', eventtype: newstatus, previousstatus, newstatus, occurredat: now(), performedbyusercode: user.usercode, facilitycode: null, tripcode: null, ispublic: true, note: 'Hệ thống tổng hợp trạng thái từ các kiện' });
  }
  return { state, ...result };
}
export const MAX_DELIVERY_ATTEMPTS = 3;

export const activeDelivery = (task) => ['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus);

export const incidentTransitions = {
  OPEN: ['OPEN', 'IN_PROGRESS'],
  IN_PROGRESS: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['CLOSED'],
  CLOSED: [],
};

export function attemptsForParcel(state, parcelcode) {
  const codes = new Set(
    state.deliveryTasks
      .filter((t) => t.parcelcode === parcelcode)
      .map((t) => t.deliverytaskcode),
  );
  return state.deliveryAttempts.filter((a) => codes.has(a.deliverytaskcode));
}

export function deliveryBlock(state, parcel) {
  if (blockingIncident(state, parcel.parcelcode)) return 'Kiện đang có sự cố chặn luồng.';
  if (state.trips.some(trip => trip.tripstatus !== 'CANCELLED' && trip.parcels?.some(item => item.parcelcode === parcel.parcelcode && ['ASSIGNED', 'LOADED'].includes(item.parceltripstatus))))
    return 'Kiện còn thuộc chuyến vận tải; kho cần dỡ và điều phối bỏ khỏi chuyến trước khi phân công giao.';
  if (state.deliveryTasks.some((t) => t.parcelcode === parcel.parcelcode && activeDelivery(t)))
    return 'Kiện đã có nhiệm vụ giao đang hoạt động.';
  if (
    parcel.parcelstatus !== 'AT_DESTINATION' ||
    !parcel.finalfacilitycode ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    return 'Chỉ phân công sau khi kho đích đã xác nhận nhận thực tế.';
  if (attemptsForParcel(state, parcel.parcelcode).length >= MAX_DELIVERY_ATTEMPTS)
    return `Kiện đã đạt giới hạn ${MAX_DELIVERY_ATTEMPTS} lần giao của demo. Cần xem xét chuyển hoàn.`;
  if (
    state.returns.some(
      (r) =>
        r.parcelcode === parcel.parcelcode &&
        !['REJECTED', 'CANCELLED'].includes(r.returnstatus),
    )
  )
    return 'Kiện đang trong luồng hoàn hàng.';
  return '';
}

export function deliveryShipperMatches(state, user, parcel) {
  const shipment = shipmentOf(state, parcel);
  return (
    user.accountstatus === 'ACTIVE' &&
    user.role === 'SHIPPER' &&
    user.areas.includes(shipment?.deliveryprovincecode) &&
    user.facilities.includes(parcel.finalfacilitycode)
  );
}

export function successfulDeliveryAttempts(state, shipmentcode) {
  const parcels = new Set(
    state.parcels.filter((p) => p.shipmentcode === shipmentcode).map((p) => p.parcelcode),
  );
  const tasks = new Set(
    state.deliveryTasks.filter((t) => parcels.has(t.parcelcode)).map((t) => t.deliverytaskcode),
  );
  return state.deliveryAttempts.filter(
    (a) => a.deliveryresult === 'SUCCESS' && tasks.has(a.deliverytaskcode),
  );
}
function completeShipmentDelivery(state, shipment, finalAttempt) {
  const shipmentcode = shipment.shipmentcode;
  if (shipmentStatus(state, shipmentcode) !== 'DELIVERED') return;
  const attempts = successfulDeliveryAttempts(state, shipmentcode);
  const collection = attempts.findLast((a) => Number(a.amountcollected) > 0) || finalAttempt;
  const task = find(state.deliveryTasks, 'deliverytaskcode', collection.deliverytaskcode);
  const completed = {
    eventid: `DELIVERY_COMPLETED:${shipmentcode}`,
    eventtype: 'DELIVERY_COMPLETED',
    shipmentcode,
    deliverytaskcode: collection.deliverytaskcode,
    deliveryattemptcode: collection.deliveryattemptcode,
    shipperusercode: task.shipperusercode,
    codamount: Number(shipment.codamount),
    amountcollected: attempts.reduce((total, a) => total + Number(a.amountcollected), 0),
    collectionmethod: collection.collectionmethod,
    collectedat: collection.collectedat,
  };
  state.deliveryEvents ??= [];
  if (!state.deliveryEvents.some((e) => e.eventid === completed.eventid))
    state.deliveryEvents.push(completed);
  recordCompletedDeliveryCOD(state, completed);
}

function recordCompletedDeliveryCOD(state, completion) {
  const {
    shipmentcode,
    deliverytaskcode,
    deliveryattemptcode,
    shipperusercode,
    codamount,
    amountcollected,
    collectionmethod,
    collectedat,
  } = completion;
  if (
    codamount <= 0 ||
    state.codTransactions.some(
      (c) => c.shipmentcode === shipmentcode || c.deliveryattemptcode === deliveryattemptcode,
    )
  )
    return;
  state.codTransactions.push({
    codtransactioncode: code(state.codTransactions, 'codtransactioncode', 'COD'),
    shipmentcode,
    deliverytaskcode,
    deliveryattemptcode,
    shipperusercode,
    amountrequired: codamount,
    amountcollected,
    collectionmethod,
    collectedat,
    collectionstatus: 'COLLECTED',
  });
}

function assignDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
  requireScope(state, user, parcel);
  const problem = deliveryBlock(state, parcel);
  if (problem) throw new Error(problem);
  const worker = find(state.users, 'usercode', p.shipperusercode, 'Shipper');
  if (!deliveryShipperMatches(state, worker, parcel))
    throw new Error('Shipper không hoạt động hoặc không thuộc khu vực và kho giao.');
  const task = {
    deliverytaskcode: code(state.deliveryTasks, 'deliverytaskcode', 'GH'),
    parcelcode: parcel.parcelcode,
    shipperusercode: worker.usercode,
    assignedbyusercode: user.usercode,
    assigneddate: now(),
    deliveryorder: state.deliveryTasks.length + 1,
    taskstatus: 'ASSIGNED',
  };
  state.deliveryTasks.push(task);
  event(state, parcel, 'OUT_FOR_DELIVERY', user, `Phân công giao ${task.deliverytaskcode}`);
  const message = `Đã phân công ${task.deliverytaskcode}.`;
  const go = `#deliveries/${task.deliverytaskcode}`;
  return { message, go };
}

function reassignDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  if (task.taskstatus !== 'ASSIGNED')
    throw new Error('Chỉ đổi Shipper trước khi nhiệm vụ bắt đầu.');
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireScope(state, user, parcel);
  requireActive(state, parcel);
  const worker = find(state.users, 'usercode', p.shipperusercode);
  if (!deliveryShipperMatches(state, worker, parcel))
    throw new Error('Shipper không hoạt động hoặc ngoài khu vực/kho.');
  task.shipperusercode = worker.usercode;
  event(
    state,
    parcel,
    parcel.parcelstatus,
    user,
    `Đổi Shipper cho ${task.deliverytaskcode}`,
    false,
    { eventtype: 'DELIVERY_REASSIGNED' },
  );
  const message = 'Đã đổi Shipper.';
  return { message };
}

function cancelDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireScope(state, user, parcel);
  if (task.taskstatus !== 'ASSIGNED' || parcel.parcelstatus !== 'OUT_FOR_DELIVERY')
    throw new Error('Chỉ thu hồi nhiệm vụ chưa bắt đầu để kiện về hàng chờ giao.');
  task.taskstatus = 'CANCELLED';
  event(
    state,
    parcel,
    'AT_DESTINATION',
    user,
    `Thu hồi nhiệm vụ ${task.deliverytaskcode}`,
    false,
  );
  const message = 'Đã thu hồi nhiệm vụ.';
  return { message };
}

function startDelivery(state, user, p) {
  requireRole(user, ['SHIPPER']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireActive(state, parcel);
  if (
    task.shipperusercode !== user.usercode ||
    task.taskstatus !== 'ASSIGNED' ||
    parcel.parcelstatus !== 'OUT_FOR_DELIVERY' ||
    !deliveryShipperMatches(state, user, parcel)
  )
    throw new Error('Nhiệm vụ không thuộc phạm vi hoặc đã bắt đầu.');
  task.taskstatus = 'IN_PROGRESS';
  const message = 'Đã bắt đầu giao.';
  return { message };
}

function deliveryResult(state, user, p) {
  requireRole(user, ['SHIPPER']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  if (
    task.shipperusercode !== user.usercode ||
    !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)
  )
    throw new Error('Nhiệm vụ không thuộc bạn hoặc đã kết thúc.');
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  if (parcel.parcelstatus !== 'OUT_FOR_DELIVERY')
    throw new Error('Kiện chưa ở trạng thái đang giao.');
  requireActive(state, parcel);
  if (!deliveryShipperMatches(state, user, parcel))
    throw new Error('Shipper ngoài khu vực hoặc kho giao.');
  if (attemptsForParcel(state, parcel.parcelcode).length >= MAX_DELIVERY_ATTEMPTS)
    throw new Error('Đã đạt giới hạn số lần giao demo.');
  if (!['SUCCESS', 'FAILED'].includes(p.deliveryresult))
    throw new Error('Kết quả giao không hợp lệ.');
  const shipment = shipmentOf(state, parcel);
  const result = p.deliveryresult;
  const collected = positive(p.amountcollected || 0, 'Tiền thực thu', true);
  if (!Number.isSafeInteger(collected))
    throw new Error('Tiền thực thu phải là số nguyên đồng.');
  if (result === 'SUCCESS' && !String(p.deliveryproof || '').trim())
    throw new Error('Giao thành công cần bằng chứng giao.');
  const alreadyCollected = successfulDeliveryAttempts(state, shipment.shipmentcode).reduce(
    (n, a) => n + Number(a.amountcollected),
    0,
  );
  if (alreadyCollected + collected > Number(shipment.codamount))
    throw new Error('Tiền thực thu vượt số COD còn lại.');
  const remainingParcels = state.parcels.filter(
    (x) =>
      x.shipmentcode === shipment.shipmentcode &&
      x.parcelcode !== parcel.parcelcode &&
      x.parcelstatus !== 'DELIVERED',
  );
  if (
    result === 'SUCCESS' &&
    remainingParcels.length === 0 &&
    alreadyCollected + collected < Number(shipment.codamount)
  )
    throw new Error('Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.');
  if (result === 'FAILED' && !String(p.failurereason || '').trim())
    throw new Error('Giao thất bại cần lý do.');
  if (result === 'FAILED' && collected !== 0) throw new Error('Giao thất bại không được ghi nhận tiền thu.');
  const row = {
    deliveryattemptcode: code(state.deliveryAttempts, 'deliveryattemptcode', 'LG'),
    deliverytaskcode: task.deliverytaskcode,
    deliverytime: now(),
    deliveryresult: result,
    failurereason: result === 'FAILED' ? String(p.failurereason).trim() : '',
    deliveryproof: p.deliveryproof || '',
    note: p.note || '',
    amountcollected: collected,
    collectionmethod: p.collectionmethod || 'CASH',
    collectedat: collected ? now() : null,
    updatedbyusercode: user.usercode,
  };
  state.deliveryAttempts.push(row);
  task.taskstatus = result === 'SUCCESS' ? 'COMPLETED' : 'FAILED';
  event(
    state,
    parcel,
    result === 'SUCCESS' ? 'DELIVERED' : 'DELIVERY_FAILED',
    user,
    result === 'SUCCESS' ? 'Giao thành công' : `Giao không thành công: ${row.failurereason}`,
  );
  if (result === 'SUCCESS') completeShipmentDelivery(state, shipment, row);
  const message =
    result === 'SUCCESS'
      ? 'Đã giao thành công; COD được ghi nhận theo vận đơn nếu đủ điều kiện.'
      : 'Đã lưu lần giao thất bại. Kho đích phải xác nhận nhận lại.';
  return { message };
}

export function cashBalanceRemaining(state, cod) {
  const allocated = state.cashHandovers
    .flatMap((h) => h.details)
    .filter((d) => d.codtransactioncode === cod.codtransactioncode)
    .reduce((total, d) => total + Number(d.allocatedamount), 0);
  return Number(cod.amountcollected) - allocated;
}

export function shipmentAlreadySettled(state, shipmentcode, currentSettlement) {
  return state.settlements.some(
    (settlement) =>
      settlement.settlementcode !== currentSettlement &&
      (['APPROVED', 'PAID'].includes(settlement.settlementstatus) ||
        (settlement.settlementstatus === 'DISPUTED' && settlement.approvedbyusercode)) &&
      settlement.details.some((detail) => detail.shipmentcode === shipmentcode),
  );
}

function createCash(state, user, p) {
  requireRole(user, ['SHIPPER']);
  const selected =
    p.codtransactioncodes ?? (p.codtransactioncode ? [p.codtransactioncode] : []);
  if (!Array.isArray(selected) || !selected.length)
    throw new Error('Chọn ít nhất một giao dịch COD.');
  if (new Set(selected).size !== selected.length)
    throw new Error('Danh sách giao dịch COD bị trùng.');
  const amount = positive(p.amountsubmitted, 'Số tiền nộp');
  if (!Number.isSafeInteger(amount))
    throw new Error('Số tiền nộp phải là số nguyên đồng hợp lệ.');
  const requestkey = String(p.requestkey || '').trim();
  const existing =
    requestkey &&
    state.cashHandovers.find(
      (h) => h.shipperusercode === user.usercode && h.requestkey === requestkey,
    );
  if (existing) {
    if (
      existing.amountsubmitted !== amount ||
      JSON.stringify(existing.requestedcodtransactioncodes) !== JSON.stringify(selected)
    ) {
      throw new Error('Lần gửi này đã được dùng cho dữ liệu nộp tiền khác.');
    }
    const message = `Lần nộp ${existing.cashhandovercode} đã được ghi nhận.`;
    const go = `#cash/${existing.cashhandovercode}`;
    return { message, go };
  }
  const balances = selected.map((codtransactioncode) => {
    const cod = find(
      state.codTransactions,
      'codtransactioncode',
      codtransactioncode,
      'Giao dịch COD',
    );
    if (cod.shipperusercode !== user.usercode) throw new Error('COD không thuộc bạn.');
    const outstanding = cashBalanceRemaining(state, cod);
    if (outstanding <= 0)
      throw new Error(`Giao dịch ${codtransactioncode} đã được phân bổ đủ.`);
    return { codtransactioncode, outstanding };
  });
  const amountrequired = balances.reduce((total, balance) => total + balance.outstanding, 0);
  const details = [];
  let remaining = amount;
  for (const { codtransactioncode, outstanding } of balances) {
    if (remaining <= 0) break;
    const allocatedamount = Math.min(remaining, outstanding);
    details.push({ codtransactioncode, allocatedamount });
    remaining -= allocatedamount;
  }
  const row = {
    cashhandovercode: code(state.cashHandovers, 'cashhandovercode', 'NT'),
    shipperusercode: user.usercode,
    amountrequired,
    amountsubmitted: amount,
    submittedat: now(),
    confirmedbyusercode: null,
    discrepancyamount: amount - amountrequired,
    handoverstatus: 'SUBMITTED',
    details,
  };
  if (requestkey) Object.assign(row, { requestkey, requestedcodtransactioncodes: selected });
  state.cashHandovers.push(row);
  const message = `Đã ghi nhận lần nộp ${row.cashhandovercode}.`;
  const go = `#cash/${row.cashhandovercode}`;
  return { message, go };
}

function updateIncident(state, user, p) {
  requireRole(user, ['DISPATCH', 'WAREHOUSE', 'MANAGER']);
  const row = find(state.incidents, 'incidentcode', p.incidentcode);
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  requireScope(state, user, parcel);
  if (!incidentTransitions[row.incidentstatus]?.includes(p.incidentstatus))
    throw new Error('Chuyển trạng thái sự cố không hợp lệ.');
  if (['OPEN', 'IN_PROGRESS'].includes(row.incidentstatus) && p.assignedusercode) {
    const handler = find(state.users, 'usercode', p.assignedusercode, 'Người xử lý');
    if (
      handler.accountstatus !== 'ACTIVE' ||
      !['DISPATCH', 'WAREHOUSE', 'MANAGER'].includes(handler.role) ||
      !inScope(state, handler, parcel)
    )
      throw new Error('Người xử lý nằm ngoài phạm vi của kiện.');
    row.assignedusercode = handler.usercode;
  }
  if (p.incidentstatus === 'IN_PROGRESS' && !row.assignedusercode)
    row.assignedusercode = user.usercode;
  const resolution = String(p.resolution || '').trim() || row.resolution;
  if (p.incidentstatus === 'RESOLVED' && !resolution)
    throw new Error('Cần nhập kết quả xử lý.');
  const confirmedLost = p.confirmlost === true || p.confirmlost === 'true';
  if (confirmedLost) {
    if (
      p.incidentstatus !== 'RESOLVED' ||
      row.incidenttype !== 'Mất kiện' ||
      user.role !== 'MANAGER' ||
      ['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'].includes(parcel.parcelstatus)
    )
      throw new Error('Chỉ Quản lý được xác nhận mất kiện đang xử lý.');
    state.deliveryTasks
      .filter((t) => t.parcelcode === parcel.parcelcode && activeDelivery(t))
      .forEach((t) => {
        t.taskstatus = 'CANCELLED';
      });
    event(state, parcel, 'LOST', user, 'Quản lý xác nhận mất kiện', false);
  }
  row.incidentstatus = p.incidentstatus;
  if (row.incidentstatus !== 'CLOSED') row.resolution = resolution;
  if (row.incidentstatus === 'RESOLVED') {
    row.resolvedbyusercode = user.usercode;
    row.resolvedat = now();
  }
  event(
    state,
    parcel,
    parcel.parcelstatus,
    user,
    `Sự cố ${row.incidentcode}: ${label(row.incidentstatus)}`,
    false,
    { eventtype: 'INCIDENT_UPDATED' },
  );
  const message = 'Đã cập nhật sự cố.';
  return { message };
}

function cancelReturn(state, user, p) {
  requireRole(user, ['MANAGER']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  if (
    row.returnstatus !== 'APPROVED' ||
    parcel.parcelstatus !== 'RETURN_APPROVED' ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    throw new Error('Chỉ hủy hoàn trước khi kiện rời kho đích.');
  if (
    state.trips.some(
      (t) =>
        ['PLANNED', 'READY', 'DEPARTED'].includes(t.tripstatus) &&
        t.parcels.some(
          (x) => x.parcelcode === parcel.parcelcode && x.parceltripstatus !== 'REMOVED',
        ),
    )
  )
    throw new Error('Cần gỡ kiện khỏi chuyến hoàn trước khi hủy.');
  row.returnstatus = 'CANCELLED';
  event(
    state,
    parcel,
    'AT_DESTINATION',
    user,
    'Quản lý hủy hoàn trước khi kiện rời kho đích',
    false,
  );
  const message = 'Đã hủy yêu cầu hoàn.';
  return { message };
}

function recordWarehouseReturn(state, parcel, receipt) {
  const task = state.deliveryTasks.findLast(
    (item) => item.parcelcode === parcel.parcelcode && item.taskstatus === 'FAILED',
  );
  if (!task || !state.deliveryAttempts.some(
    (attempt) => attempt.deliverytaskcode === task.deliverytaskcode && attempt.deliveryresult === 'FAILED',
  )) {
    throw new Error('Thiếu lần giao thất bại để xác nhận nhận lại.');
  }
  task.returnedtofacilityat = receipt.receivedat;
  task.returnedtofacilitybyusercode = receipt.confirmedbyusercode;
}

export function canViewReturn(state, user, request) {
  const parcel = state.parcels.find((item) => item.parcelcode === request.parcelcode);
  return inScope(state, user, parcel) ||
    (user.role === 'WAREHOUSE' && request.returnstatus === 'IN_TRANSIT' &&
      user.facilities.includes(request.returnfacilitycode));
}

export function perform(current, user, action, payload = {}) {
  if (!user || user.accountstatus !== 'ACTIVE') throw new Error('Phiên đăng nhập không hợp lệ.');
  const state = structuredClone(current);
  const p = payload;
  initializeWarehouseState(state);
  const warehouseResult = performReceiving(state, user, action, p) || performTransport(state, user, action, p) || performSorting(state, user, action, p) || performHandover(state, user, action, p);
  if (warehouseResult) return finishTransaction(current, state, user, { go: null, ...warehouseResult });
  let message = 'Đã lưu thay đổi.';
  let go = null;
  let parcel, shipment, task, row;
  switch (action) {
    case 'createShipment': {
      requireRole(user, ['SHOP']);
      const shopcode = user.shops[0];
      for (const field of ['sendername', 'senderphone', 'senderaddress', 'receivername', 'receiverphone', 'receiveraddress', 'pickupaddress', 'deliveryaddress', 'parceldescription']) if (!String(p[field] || '').trim()) throw new Error(`Vui lòng nhập ${field}.`);
      for (const field of ['senderphone', 'receiverphone']) if (!/^0\d{9}$/.test(String(p[field]))) throw new Error(`${field} phải có 10 chữ số và bắt đầu bằng 0.`);
      for (const field of ['weight', 'length', 'width', 'height']) positive(p[field], field);
      positive(p.codamount, 'COD', true); positive(p.declaredvalue, 'Giá trị khai báo', true);
      if (p.externalordercode && state.shipments.some(s => s.shopcode === shopcode && s.externalordercode === p.externalordercode)) throw new Error('Mã đơn ngoài đã tồn tại trong Shop này.');
      const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
      const shipmentcode = code(state.shipments, 'shipmentcode', `VD${stamp}`);
      const parcelcode = code(state.parcels, 'parcelcode', `K${stamp}`);
      shipment = { shipmentcode, shopcode, createddate: now(), sendercode: null, receivercode: null, ordersource: p.ordersource || 'DEMO', externalordercode: p.externalordercode || '', servicetype: null,
        sendername: p.sendername.trim(), senderphone: p.senderphone, senderaddress: p.senderaddress.trim(), senderprovincecode: p.senderprovincecode || 'HN', senderdistrictcode: p.senderdistrictcode || '',
        receivername: p.receivername.trim(), receiverphone: p.receiverphone, receiveraddress: p.receiveraddress.trim(), receiverprovincecode: p.receiverprovincecode || 'HCM', receiverdistrictcode: p.receiverdistrictcode || '',
        pickupaddress: p.pickupaddress.trim(), deliveryaddress: p.deliveryaddress.trim(), pickupprovincecode: p.senderprovincecode || 'HN', pickupdistrictcode: p.senderdistrictcode || '', deliveryprovincecode: p.receiverprovincecode || 'HCM', deliverydistrictcode: p.receiverdistrictcode || '',
        shippingfeepayer: p.shippingfeepayer === 'RECEIVER' ? 'RECEIVER' : 'SHOP', codamount: Number(p.codamount), declaredvalue: Number(p.declaredvalue), estimatedshippingfee: null, actualshippingfee: null };
      state.shipments.push(shipment);
      parcel = { parcelcode, shipmentcode, parceldescription: p.parceldescription.trim(), weight: Number(p.weight), length: Number(p.length), width: Number(p.width), height: Number(p.height), parcelcondition: 'NORMAL', parcelstatus: 'CREATED', currentfacilitycode: null, finalfacilitycode: null, actualweight: null };
      state.parcels.push(parcel);
      state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode, parcelcode, eventscope: 'PARCEL', eventtype: 'CREATED', previousstatus: null, newstatus: 'CREATED', occurredat: now(), performedbyusercode: user.usercode, facilitycode: null, tripcode: null, ispublic: true, note: 'Đã tạo vận đơn' });
      message = `Đã tạo vận đơn ${shipmentcode} (mã demo).`; go = `#shipments/${shipmentcode}`; break;
    }
    case 'editShipment': {
      requireRole(user, ['SHOP']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
      if (state.parcels.some(x => x.shipmentcode === shipment.shipmentcode && x.parcelstatus !== 'CREATED')) throw new Error('Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.');
      for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress']) if (!String(p[field] || '').trim()) throw new Error(`Vui lòng nhập ${field}.`);
      if (!/^0\d{9}$/.test(String(p.receiverphone))) throw new Error('Số điện thoại người nhận không hợp lệ.');
      const province = String(p.receiverprovincecode ?? p.deliveryprovincecode ?? shipment.receiverprovincecode).trim();
      const district = String(p.receiverdistrictcode ?? p.deliverydistrictcode ?? shipment.receiverdistrictcode).trim();
      if ((p.deliveryprovincecode !== undefined && p.deliveryprovincecode !== province) || (p.deliverydistrictcode !== undefined && p.deliverydistrictcode !== district)) throw new Error('Mã vùng người nhận và nơi giao phải đồng bộ.');
      if (!state.serviceAreas.some(a => a.serviceareastatus === 'ACTIVE' && ['DELIVERY', 'BOTH'].includes(a.serviceareatype) && a.provincecode === province && a.districtcode === district && state.facilities.some(f => f.facilitycode === a.facilitycode && f.operatingstatus === 'ACTIVE'))) throw new Error('Địa chỉ giao chưa thuộc vùng phục vụ đang hoạt động.');
      for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress']) shipment[field] = String(p[field]).trim();
      Object.assign(shipment, {receiverprovincecode: province, receiverdistrictcode: district, deliveryprovincecode: province, deliverydistrictcode: district});
      break;
    }
    case 'cancelShipment': {
      requireRole(user, ['SHOP']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
      const items = state.parcels.filter(x => x.shipmentcode === shipment.shipmentcode);
      if (items.some(x => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))) throw new Error('Không thể hủy sau khi kiện đã được lấy.');
      items.forEach(x => event(state, x, 'CANCELLED', user, 'Shop hủy vận đơn'));
      state.pickupTasks.filter(x => x.shipmentcode === shipment.shipmentcode && ['ASSIGNED', 'IN_PROGRESS'].includes(x.taskstatus)).forEach(x => x.taskstatus = 'CANCELLED');
      message = 'Đã hủy vận đơn.'; break;
    }
    case 'createPickup': {
      requireRole(user, ['DISPATCH']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      const blocked = parcelcode => state.pickupTasks.some(t => t.parcelcodes?.includes(parcelcode) && (['ASSIGNED', 'IN_PROGRESS'].includes(t.taskstatus) || t.taskstatus !== 'CANCELLED' && (state.pickupTaskParcels?.find(link => link.pickuptaskcode === t.pickuptaskcode && link.parcelcode === parcelcode)?.pickupresult ?? t.pickupresult) === 'SUCCESS'));
      const candidates = state.parcels.filter(x => x.shipmentcode === shipment.shipmentcode && ['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus) && !blocked(x.parcelcode));
      const selected = p.parcelcodes;
      if (selected !== undefined && (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length || selected.some(c => !candidates.some(x => x.parcelcode === c)))) throw new Error('Danh sách kiện lấy không hợp lệ hoặc đã có nhiệm vụ còn hiệu lực.');
      const items = selected ? candidates.filter(x => selected.includes(x.parcelcode)) : candidates;
      if (!items.length) throw new Error('Không có kiện chưa lấy và chưa có nhiệm vụ còn hiệu lực.');
      const worker = find(state.users, 'usercode', p.assignedusercode, 'Nhân viên');
      const facility = find(state.facilities, 'facilitycode', p.sourcefacilitycode, 'Kho nguồn');
      const area = state.serviceAreas.some(a => a.serviceareastatus === 'ACTIVE' && ['PICKUP', 'BOTH'].includes(a.serviceareatype) && a.provincecode === shipment.pickupprovincecode && a.districtcode === shipment.pickupdistrictcode && a.facilitycode === facility.facilitycode);
      if (facility.operatingstatus !== 'ACTIVE' || !area) throw new Error('Kho nguồn phải hoạt động và phụ trách đúng vùng lấy hàng.');
      if (worker.accountstatus !== 'ACTIVE' || (worker.role !== 'PICKUP' && !(worker.role === 'SHIPPER' && worker.pickupenabled)) || !worker.facilities.includes(p.sourcefacilitycode) || !worker.areas.includes(shipment.pickupprovincecode)) throw new Error('Nhân viên lấy không hoạt động hoặc ngoài kho/khu vực.');
      if (!user.facilities.includes(p.sourcefacilitycode)) throw new Error('Kho nguồn ngoài phạm vi điều phối.');
      task = { pickuptaskcode: code(state.pickupTasks, 'pickuptaskcode', 'LH'), shipmentcode: shipment.shipmentcode, parcelcodes: items.map(x => x.parcelcode), assignedusercode: worker.usercode, sourcefacilitycode: p.sourcefacilitycode, scheduledpickuptime: p.scheduledpickuptime || now(), actualpickuptime: null, pickupresult: null, taskstatus: 'ASSIGNED', handoverstatus: 'PENDING', handoverat: null };
      state.pickupTaskParcels ||= [];
      items.forEach(x => state.pickupTaskParcels.push({pickuptaskcode: task.pickuptaskcode, parcelcode: x.parcelcode, pickupresult: null}));
      state.pickupTasks.push(task); items.forEach(x => event(state, x, 'PICKUP_ASSIGNED', user, `Đã giao nhiệm vụ ${task.pickuptaskcode}`, false));
      message = `Đã phân công ${task.pickuptaskcode}.`; go = '#pickups'; break;
    }
    case 'pickupResult': {
      requireRole(user, user.pickupenabled ? ['PICKUP', 'SHIPPER'] : ['PICKUP']); task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode, 'Nhiệm vụ');
      if (task.assignedusercode !== user.usercode || !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw new Error('Nhiệm vụ không thể cập nhật.');
      state.pickupTaskParcels ||= [];
      for (const parcelcode of task.parcelcodes) if (!state.pickupTaskParcels.some(link => link.pickuptaskcode === task.pickuptaskcode && link.parcelcode === parcelcode)) state.pickupTaskParcels.push({pickuptaskcode: task.pickuptaskcode, parcelcode, pickupresult: null});
      const links = state.pickupTaskParcels.filter(link => link.pickuptaskcode === task.pickuptaskcode);
      const results = p.parcels ?? links.filter(link => link.pickupresult !== 'SUCCESS').map(link => ({parcelcode: link.parcelcode, pickupresult: p.pickupresult, note: p.note}));
      if (!Array.isArray(results) || !results.length || new Set(results.map(x => x.parcelcode)).size !== results.length) throw new Error('Cần chọn kết quả cho ít nhất một kiện, không trùng mã.');
      for (const result of results) {
        const link = links.find(x => x.parcelcode === result.parcelcode);
        if (result.pickupresult === 'FAILED' && !String(result.note || '').trim()) throw new Error('Cần ghi lý do không lấy được kiện.');
        if (!link || link.pickupresult === 'SUCCESS' || !['SUCCESS', 'FAILED'].includes(result.pickupresult)) throw new Error('Kiện hoặc kết quả lấy không hợp lệ; không cập nhật lại kiện đã lấy.');
        const item = find(state.parcels, 'parcelcode', result.parcelcode);
        if (!['CREATED', 'PICKUP_ASSIGNED'].includes(item.parcelstatus)) throw new Error('Kiện không còn ở trạng thái chờ lấy.');
        Object.assign(link, {pickupresult: result.pickupresult, note: String(result.note || '')});
        if (result.pickupresult === 'SUCCESS') event(state, item, 'PICKED_UP', user, 'Nhân viên lấy đã nhận kiện');
      }
      const complete = links.every(link => ['SUCCESS', 'FAILED'].includes(link.pickupresult));
      const success = links.some(link => link.pickupresult === 'SUCCESS');
      task.pickupresult = complete ? success ? 'SUCCESS' : 'FAILED' : null;
      task.actualpickuptime = now(); task.note = String(p.note || ''); task.taskstatus = complete ? success ? 'PICKED_UP' : 'FAILED' : 'IN_PROGRESS';
      message = success ? 'Đã ghi nhận các kiện thực lấy. Kho cần xác nhận nhận thực tế.' : 'Đã lưu kết quả lấy hàng.'; break;
    }
    case 'pickupHandover': {
      requireRole(user, user.pickupenabled ? ['PICKUP', 'SHIPPER'] : ['PICKUP']); task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode);
      if (task.assignedusercode !== user.usercode || task.taskstatus !== 'PICKED_UP' || task.handoverstatus !== 'PENDING') throw new Error('Chưa đủ điều kiện bàn giao.');
      task.handoverstatus = 'HANDED_OVER'; task.handoverat = now(); message = 'Đã bàn giao; chờ kho kiểm đếm.'; break;
    }
    case 'assignDelivery': ({ message, go } = assignDelivery(state, user, p)); break;
    case 'reassignDelivery': ({ message } = reassignDelivery(state, user, p)); break;
    case 'startDelivery': ({ message } = startDelivery(state, user, p)); break;
    case 'cancelDelivery': ({ message } = cancelDelivery(state, user, p)); break;
    case 'deliveryResult': ({ message } = deliveryResult(state, user, p)); break;
    case 'createReturn': {
      requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']); parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (parcel.parcelstatus !== 'AT_DESTINATION') throw new Error('Yêu cầu hoàn chỉ được tạo khi kiện ở kho đích.');
      if (state.returns.some(r => r.parcelcode === parcel.parcelcode && !['REJECTED', 'CANCELLED'].includes(r.returnstatus))) throw new Error('Kiện đã có yêu cầu hoàn đang hoạt động.');
      if (!String(p.returnreason || '').trim()) throw new Error('Cần nhập lý do hoàn.');
      if (!['SHOP', 'SENDER'].includes(p.returnrecipienttype || 'SHOP')) throw new Error('Loại người nhận hoàn phải là SHOP hoặc SENDER.');
      row = { returnrequestcode: code(state.returns, 'returnrequestcode', 'HH'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, deliveryattemptcode: state.deliveryAttempts.filter(a => state.deliveryTasks.find(t => t.deliverytaskcode === a.deliverytaskcode)?.parcelcode === parcel.parcelcode).at(-1)?.deliveryattemptcode || null,
        returnreason: p.returnreason.trim(), returnfacilitycode: p.returnfacilitycode || 'HN01', returnrecipienttype: p.returnrecipienttype || 'SHOP', returnaddress: p.returnaddress || '', returnfee: p.returnfee ? positive(p.returnfee, 'Phí hoàn', true) : null, returnfeepayer: p.returnfeepayer || 'SHOP', createdat: now(), createdbyusercode: user.usercode, returnstatus: 'REQUESTED' };
      state.returns.push(row); message = `Đã tạo yêu cầu ${row.returnrequestcode}; chờ Quản lý duyệt.`; go = '#returns'; break;
    }
    case 'decideReturn': {
      requireRole(user, ['MANAGER']); row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'REQUESTED') throw new Error('Yêu cầu đã được xử lý.');
      parcel = find(state.parcels, 'parcelcode', row.parcelcode);
      if (parcel.parcelstatus !== 'AT_DESTINATION') throw new Error('Kiện phải ở kho đích để duyệt hoàn.');
      row.returnstatus = p.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'; row.approvedbyusercode = user.usercode; row.approvedat = now();
      if (row.returnstatus === 'APPROVED') {
        for (const delivery of state.deliveryTasks.filter((item) => item.parcelcode === parcel.parcelcode && activeDelivery(item))) {
          delivery.taskstatus = 'CANCELLED';
        }
        event(state, parcel, 'RETURN_APPROVED', user, 'Quản lý đã duyệt yêu cầu hoàn', false);
      }
      message = row.returnstatus === 'APPROVED' ? 'Đã duyệt hoàn.' : 'Đã từ chối yêu cầu hoàn.'; break;
    }
    case 'createIncident': {
      requireRole(user, ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER']); parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (!String(p.description || '').trim()) throw new Error('Cần mô tả sự cố.');
      row = { incidentcode: code(state.incidents, 'incidentcode', 'SC'), parcelcode: parcel.parcelcode, incidenttype: p.incidenttype || 'Khác', description: p.description.trim(), reportedbyusercode: user.usercode, reportedat: now(), assignedusercode: p.assignedusercode || null, incidentstatus: 'OPEN', resolution: '', blocksflow: p.blocksflow === true || p.blocksflow === 'true' };
      state.incidents.push(row); message = `Đã báo sự cố ${row.incidentcode}.`; go = '#incidents'; break;
    }
    case 'updateIncident': ({ message } = updateIncident(state, user, p)); break;
    case 'createCash': ({ message, go } = createCash(state, user, p)); break;
    case 'confirmCash': {
      requireRole(user, ['ACCOUNTANT']); row = find(state.cashHandovers, 'cashhandovercode', p.cashhandovercode);
      if (row.handoverstatus !== 'SUBMITTED') throw new Error('Khoản nộp đã được xử lý.');
      row.confirmedbyusercode = user.usercode; row.confirmedat = now(); row.handoverstatus = row.discrepancyamount === 0 ? 'CONFIRMED' : 'DISCREPANCY';
      message = row.handoverstatus === 'CONFIRMED' ? 'Đã xác nhận nộp đủ.' : 'Đã ghi nhận chênh lệch để xử lý.'; break;
    }
    case 'createSettlement': {
      requireRole(user, ['ACCOUNTANT']); find(state.shops, 'shopcode', p.shopcode, 'Shop');
      const selected = String(p.shipmentcodes || '').split(',').map(x => x.trim()).filter(Boolean);
      if (!selected.length) throw new Error('Chọn ít nhất một vận đơn.');
      const details = selected.map(c => { const s = find(state.shipments, 'shipmentcode', c, 'Vận đơn');
        if (s.shopcode !== p.shopcode) throw new Error(`${c} không thuộc Shop đã chọn.`);
        if (shipmentAlreadySettled(state, c) || state.settlements.some(
          item => item.settlementstatus === 'PENDING_APPROVAL' &&
            item.details.some(detail => detail.shipmentcode === c),
        )) throw new Error(`${c} đã nằm trong đợt đối soát đã chốt.`);
        if (!['DELIVERED', 'COMPLETED_MIXED'].includes(shipmentStatus(state, c))) throw new Error(`${c} chưa hoàn tất giao để đối soát.`);
        const cod = state.codTransactions.find(x => x.shipmentcode === c);
        return { shipmentcode: c, codtransactioncode: cod?.codtransactioncode || null, codincludedamount: cod?.amountcollected || 0,
          shippingfeededuction: s.shippingfeepayer === 'SHOP' ? Number(s.actualshippingfee || 0) : 0,
          returnfeededuction: state.returns.filter(x => x.shipmentcode === c && x.returnfeepayer === 'SHOP' && x.returnstatus === 'COMPLETED').reduce((n, x) => n + Number(x.returnfee || 0), 0), otherdeduction: 0 }; });
      if (new Set(selected).size !== selected.length) throw new Error('Danh sách vận đơn bị trùng.');
      row = { settlementcode: code(state.settlements, 'settlementcode', 'DS'), shopcode: p.shopcode, settlementperiod: p.settlementperiod || '12/2026', details, settlementstatus: 'DRAFT', approvedbyusercode: null, amountpaid: 0 };
      state.settlements.push(row); message = `Đã tạo đợt đối soát ${row.settlementcode}.`; go = '#settlements'; break;
    }
    case 'submitSettlement': {
      requireRole(user, ['ACCOUNTANT']); row = find(state.settlements, 'settlementcode', p.settlementcode);
      if (row.settlementstatus !== 'DRAFT') throw new Error('Chỉ gửi duyệt bản nháp.');
      row.settlementstatus = 'PENDING_APPROVAL'; message = 'Đã gửi duyệt đối soát.'; break;
    }
    case 'approveSettlement': {
      requireRole(user, ['MANAGER']); row = find(state.settlements, 'settlementcode', p.settlementcode);
      if (row.settlementstatus !== 'PENDING_APPROVAL') throw new Error('Đợt này chưa chờ duyệt.');
      if (row.details.some(d => shipmentAlreadySettled(state, d.shipmentcode, row.settlementcode))) throw new Error('Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');
      row.settlementstatus = 'APPROVED'; row.approvedbyusercode = user.usercode; row.approvedat = now(); message = 'Đã duyệt đối soát.'; break;
    }
    case 'markSettlementPaid': {
      requireRole(user, ['ACCOUNTANT']); row = find(state.settlements, 'settlementcode', p.settlementcode);
      if (row.settlementstatus !== 'APPROVED') throw new Error('Đợt chưa được duyệt.');
      row.amountpaid = settlementTotals(row).amountpayable; row.settlementstatus = 'PAID'; message = 'Đã ghi nhận quyết toán mô phỏng.'; break;
    }
    case 'disputeSettlement': {
      requireRole(user, ['SHOP', 'ACCOUNTANT']); row = find(state.settlements, 'settlementcode', p.settlementcode);
      if (user.role === 'SHOP' && !user.shops.includes(row.shopcode)) throw new Error('Đợt đối soát ngoài phạm vi Shop.');
      if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(row.settlementstatus)) throw new Error('Không thể đánh dấu tranh chấp.');
      row.settlementstatus = 'DISPUTED'; row.disputereason = String(p.reason || '').trim(); if (!row.disputereason) throw new Error('Cần nhập lý do tranh chấp.');
      message = 'Đã ghi nhận tranh chấp.'; break;
    }
    case 'createUser': {
      requireRole(user, ['ADMIN']); if (!String(p.username || '').trim() || !String(p.fullname || '').trim()) throw new Error('Cần tên đăng nhập và họ tên.');
      if (state.users.some(x => x.username === p.username)) throw new Error('Tên đăng nhập đã tồn tại.');
      if (!ROLES.includes(p.role)) throw new Error('Nhóm người dùng không hợp lệ.');
      state.users.push({ usercode: code(state.users, 'usercode', 'U'), username: p.username.trim(), fullname: p.fullname.trim(), role: p.role, shops: [], facilities: [], areas: [], accountstatus: 'ACTIVE' });
      message = 'Đã tạo tài khoản demo. Mật khẩu demo chung: demo123.'; break;
    }
    case 'toggleUser': {
      requireRole(user, ['ADMIN']); row = find(state.users, 'usercode', p.usercode);
      if (row.usercode === user.usercode) throw new Error('Không thể tự khóa tài khoản đang sử dụng.');
      row.accountstatus = row.accountstatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'; message = 'Đã cập nhật trạng thái tài khoản.'; break;
    }
    case 'changeRole': {
      requireRole(user, ['ADMIN']); row = find(state.users, 'usercode', p.usercode);
      if (row.usercode === user.usercode) throw new Error('Không thể tự đổi vai trò.');
      if (!ROLES.includes(p.role)) throw new Error('Nhóm người dùng không hợp lệ.');
      row.role = p.role; message = 'Đã cập nhật nhóm người dùng demo.'; break;
    }
    case 'setScope': {
      requireRole(user, ['ADMIN']); row = find(state.users, 'usercode', p.usercode);
      const field = p.field;
      if (!['shops', 'facilities', 'areas'].includes(field)) throw new Error('Loại phạm vi không hợp lệ.');
      const allowed = field === 'shops' ? state.shops.map(x => x.shopcode) : field === 'facilities' ? state.facilities.map(x => x.facilitycode) : ['HN', 'DN', 'HCM', 'CT'];
      row[field] = String(p.values || '').split(',').map(x => x.trim()).filter(Boolean);
      if (row[field].some(x => !allowed.includes(x))) throw new Error('Có mã phạm vi không hợp lệ.');
      message = 'Đã cập nhật phạm vi demo.'; break;
    }
    case 'setPermission': {
      requireRole(user, ['ADMIN']); if (!ROLES.includes(p.role) || !PAGE_ACCESS[p.page]) throw new Error('Vai trò hoặc phân hệ không hợp lệ.');
      if (!PAGE_ACCESS[p.page].includes(p.role)) throw new Error('Không thể cấp quyền ngoài ma trận demo khi chưa có quy tắc Backend.');
      state.rolePermissions[p.role] ||= {}; state.rolePermissions[p.role][p.page] = p.allowed === true || p.allowed === 'true';
      message = 'Đã cập nhật ma trận xem phân hệ trong bản demo.'; break;
    }
    default: throw new Error('Thao tác chưa được hỗ trợ.');
  }
  state.audit.push({ action, usercode: user.usercode, at: now(), entity: p.shipmentcode || p.parcelcode || p.returnrequestcode || p.tripcode || '' });
  return finishTransaction(current, state, user, { message, go });
}
