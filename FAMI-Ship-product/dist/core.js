import { createSeed } from './data.js';
import { performSangDelivery } from './sang-delivery.js';
import { performSangReturnsIncidents } from './sang-returns-incidents.js';

const KEY = 'nelms-demo-v2';
export const ROLES = ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'ACCOUNTANT', 'MANAGER', 'ADMIN'];

export const PAGE_ACCESS = {
  overview: ROLES, shipments: ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'ACCOUNTANT', 'MANAGER', 'ADMIN'],
  pickups: ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'MANAGER'], warehouse: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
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
    if (value?.version === 2 && Array.isArray(value.shipments)) return value;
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
  const overrides = state?.rolePermissions?.[user.role];
  return overrides && page in overrides ? !!overrides[page] : true;
}
export function shipmentOf(state, parcel) { return state.shipments.find(s => s.shipmentcode === parcel.shipmentcode); }
export function inScope(state, user, parcel) {
  if (!parcel || !user) return false;
  const shipment = shipmentOf(state, parcel);
  if (user.role === 'SHOP') return user.shops.includes(shipment?.shopcode);
  if (user.role === 'PICKUP') return state.pickupTasks.some(t => t.parcelcodes.includes(parcel.parcelcode) && t.assignedusercode === user.usercode);
  if (user.role === 'SHIPPER') return state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && t.shipperusercode === user.usercode);
  if (user.role === 'WAREHOUSE') return user.facilities.includes(parcel.currentfacilitycode);
  if (user.role === 'DISPATCH') return user.facilities.includes(parcel.currentfacilitycode) || user.facilities.includes(parcel.finalfacilitycode);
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
const code = (rows, key, prefix) => prefix + String(rows.reduce((n, row) => Math.max(n, Number(String(row[key]).replace(/\D/g, '').slice(-3)) || 0), 0) + 1).padStart(3, '0');
function recordFailedDeliveryReceipt(state, parcel, facilitycode, user) {
  if (parcel.parcelstatus !== 'DELIVERY_FAILED') return;
  if (facilitycode !== parcel.finalfacilitycode) throw new Error('Kiện giao thất bại phải về đúng kho đích.');
  const task = [...state.deliveryTasks].reverse().find(t => t.parcelcode === parcel.parcelcode && t.taskstatus === 'FAILED');
  if (!task) throw new Error('Không tìm thấy nhiệm vụ giao thất bại.');
  task.returnedtofacilityat = now();
  task.returnedtofacilitybyusercode = user.usercode;
}
function event(state, parcel, status, user, note, ispublic = true, extra = {}) {
  const previousstatus = parcel.parcelstatus;
  parcel.parcelstatus = status;
  state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, eventtype: status, previousstatus, newstatus: status, occurredat: now(), performedbyusercode: user.usercode, facilitycode: parcel.currentfacilitycode, tripcode: extra.tripcode || null, ispublic, note });
}
function codAfterDelivery(state, shipment, task, attempt) {
  if (shipmentStatus(state, shipment.shipmentcode) !== 'DELIVERED' || Number(shipment.codamount) <= 0 || state.codTransactions.some(c => c.shipmentcode === shipment.shipmentcode)) return;
  const collected = state.deliveryAttempts.filter(a => a.deliveryresult === 'SUCCESS' && state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode && state.parcels.some(p => p.parcelcode === t.parcelcode && p.shipmentcode === shipment.shipmentcode))).reduce((n,a) => n + Number(a.amountcollected), 0);
  state.codTransactions.push({ codtransactioncode: code(state.codTransactions, 'codtransactioncode', 'COD'), shipmentcode: shipment.shipmentcode, deliverytaskcode: task.deliverytaskcode, deliveryattemptcode: attempt.deliveryattemptcode, amountrequired: Number(shipment.codamount), amountcollected: collected, collectionmethod: attempt.collectionmethod, collectedat: attempt.collectedat, shipperusercode: task.shipperusercode, collectionstatus: collected >= Number(shipment.codamount) ? 'COLLECTED' : 'PARTIALLY_COLLECTED' });
}

export function perform(current, user, action, payload = {}) {
  if (!user || user.accountstatus !== 'ACTIVE') throw new Error('Phiên đăng nhập không hợp lệ.');
  const state = structuredClone(current);
  const p = payload;
  const sangAction = performSangDelivery(state, user, action, p) ?? performSangReturnsIncidents(state, user, action, p);
  if (sangAction) {
    state.audit ||= [];
    state.audit.push({ action, usercode: user.usercode, at: now(), entity: p.shipmentcode || p.parcelcode || p.deliverytaskcode || p.returnrequestcode || p.incidentcode || '' });
    return { state, message: sangAction.message || 'Đã lưu thay đổi.', go: sangAction.go || null };
  }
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
      state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode, parcelcode, eventtype: 'CREATED', previousstatus: null, newstatus: 'CREATED', occurredat: now(), performedbyusercode: user.usercode, facilitycode: null, tripcode: null, ispublic: true, note: 'Đã tạo vận đơn' });
      message = `Đã tạo vận đơn ${shipmentcode} (mã demo).`; go = `#shipments/${shipmentcode}`; break;
    }
    case 'editShipment': {
      requireRole(user, ['SHOP']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
      if (state.parcels.some(x => x.shipmentcode === shipment.shipmentcode && x.parcelstatus !== 'CREATED')) throw new Error('Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.');
      for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress']) if (!String(p[field] || '').trim()) throw new Error(`Vui lòng nhập ${field}.`);
      if (!/^0\d{9}$/.test(String(p.receiverphone))) throw new Error('Số điện thoại người nhận không hợp lệ.');
      for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress']) shipment[field] = String(p[field]).trim();
      break;
    }
    case 'cancelShipment': {
      requireRole(user, ['SHOP']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
      const items = state.parcels.filter(x => x.shipmentcode === shipment.shipmentcode);
      if (items.some(x => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))) throw new Error('Không thể hủy sau khi kiện đã được lấy.');
      items.forEach(x => event(state, x, 'CANCELLED', user, 'Shop hủy vận đơn'));
      state.pickupTasks.filter(x => x.shipmentcode === shipment.shipmentcode && x.taskstatus === 'ASSIGNED').forEach(x => x.taskstatus = 'CANCELLED');
      message = 'Đã hủy vận đơn.'; break;
    }
    case 'createPickup': {
      requireRole(user, ['DISPATCH']); shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
      const items = state.parcels.filter(x => x.shipmentcode === shipment.shipmentcode);
      if (!items.length || items.some(x => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))) throw new Error('Chỉ phân công các kiện chưa được lấy.');
      if (state.pickupTasks.some(t => t.shipmentcode === shipment.shipmentcode && !['FAILED', 'CANCELLED'].includes(t.taskstatus))) throw new Error('Đã có nhiệm vụ lấy đang hoạt động.');
      const worker = find(state.users, 'usercode', p.assignedusercode, 'Nhân viên');
      if (worker.role !== 'PICKUP' || !worker.facilities.includes(p.sourcefacilitycode)) throw new Error('Nhân viên lấy không thuộc kho nguồn.');
      if (!user.facilities.includes(p.sourcefacilitycode)) throw new Error('Kho nguồn ngoài phạm vi điều phối.');
      task = { pickuptaskcode: code(state.pickupTasks, 'pickuptaskcode', 'LH'), shipmentcode: shipment.shipmentcode, parcelcodes: items.map(x => x.parcelcode), assignedusercode: worker.usercode, sourcefacilitycode: p.sourcefacilitycode, scheduledpickuptime: p.scheduledpickuptime || now(), actualpickuptime: null, pickupresult: null, taskstatus: 'ASSIGNED', handoverstatus: 'PENDING' };
      state.pickupTasks.push(task); items.forEach(x => event(state, x, 'PICKUP_ASSIGNED', user, `Đã giao nhiệm vụ ${task.pickuptaskcode}`, false));
      message = `Đã phân công ${task.pickuptaskcode}.`; go = '#pickups'; break;
    }
    case 'pickupResult': {
      requireRole(user, ['PICKUP']); task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode, 'Nhiệm vụ');
      if (task.assignedusercode !== user.usercode || !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw new Error('Nhiệm vụ không thể cập nhật.');
      task.pickupresult = p.pickupresult === 'SUCCESS' ? 'SUCCESS' : 'FAILED'; task.actualpickuptime = now(); task.note = String(p.note || ''); task.taskstatus = task.pickupresult === 'SUCCESS' ? 'PICKED_UP' : 'FAILED';
      if (task.pickupresult === 'SUCCESS') task.parcelcodes.forEach(c => event(state, find(state.parcels, 'parcelcode', c), 'PICKED_UP', user, 'Nhân viên lấy đã nhận kiện'));
      message = task.pickupresult === 'SUCCESS' ? 'Đã ghi nhận lấy hàng. Kho cần xác nhận nhận thực tế.' : 'Đã lưu lần lấy không thành công.'; break;
    }
    case 'pickupHandover': {
      requireRole(user, ['PICKUP']); task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode);
      if (task.assignedusercode !== user.usercode || task.taskstatus !== 'PICKED_UP' || task.handoverstatus !== 'PENDING') throw new Error('Chưa đủ điều kiện bàn giao.');
      task.handoverstatus = 'HANDED_OVER'; message = 'Đã bàn giao; chờ kho kiểm đếm.'; break;
    }
    case 'receiptConfirm': {
      requireRole(user, ['WAREHOUSE']); parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
      if (!user.facilities.includes(p.facilitycode)) throw new Error('Kho ngoài phạm vi của bạn.');
      if (!['PICKED_UP', 'IN_TRANSIT', 'AT_TRANSIT_FACILITY', 'DELIVERY_FAILED'].includes(parcel.parcelstatus)) throw new Error('Kiện không chờ tiếp nhận tại bước này.');
      const result = p.reconciliationresult || 'MATCHED';
      if (!['MATCHED', 'MISSING', 'EXTRA', 'WRONG_CODE', 'WRONG_FACILITY', 'DAMAGED', 'PENDING_REVIEW'].includes(result)) throw new Error('Kết quả đối chiếu không hợp lệ.');
      const pickup = state.pickupTasks.find(t => t.parcelcodes.includes(parcel.parcelcode));
      const trip = state.trips.find(t => t.parcels.some(x => x.parcelcode === parcel.parcelcode) && t.tripstatus === 'ARRIVED');
      if (parcel.parcelstatus === 'PICKED_UP' && (!pickup || pickup.handoverstatus !== 'HANDED_OVER' || pickup.sourcefacilitycode !== p.facilitycode)) throw new Error('Nhân viên lấy phải bàn giao đúng kho trước.');
      if (parcel.parcelstatus === 'DELIVERY_FAILED' && p.facilitycode !== parcel.finalfacilitycode) throw new Error('Kiện giao thất bại phải về đúng kho đích.');
      if (parcel.parcelstatus === 'IN_TRANSIT' && (!trip || state.routes.find(r => r.routecode === trip.routecode)?.destinationfacilitycode !== p.facilitycode)) throw new Error('Chuyến chưa đến đúng kho nhận.');
      row = { warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode, facilitycode: p.facilitycode, pickuptaskcode: parcel.parcelstatus === 'PICKED_UP' ? pickup.pickuptaskcode : null, tripcode: parcel.parcelstatus === 'IN_TRANSIT' ? trip.tripcode : null, confirmedbyusercode: user.usercode, receivedat: now(), parcelcondition: result === 'DAMAGED' ? 'DAMAGED' : 'NORMAL', reconciliationresult: result, discrepancydescription: p.discrepancydescription || '', actualweight: p.actualweight ? positive(p.actualweight, 'Khối lượng thực tế') : null };
      state.receipts.push(row);
      if (result === 'MATCHED' || result === 'DAMAGED' && parcel.parcelstatus !== 'DELIVERY_FAILED') {
        recordFailedDeliveryReceipt(state, parcel, p.facilitycode, user);
        if (result === 'DAMAGED') parcel.parcelcondition = 'DAMAGED';
        parcel.currentfacilitycode = p.facilitycode;
        if (pickup && row.pickuptaskcode) pickup.handoverstatus = 'CONFIRMED';
        if (trip && row.tripcode) { const tp = trip.parcels.find(x => x.parcelcode === parcel.parcelcode); tp.parceltripstatus = 'UNLOADED'; tp.unloadingtime = now(); }
        event(state, parcel, row.pickuptaskcode ? 'AT_SOURCE_FACILITY' : p.facilitycode === parcel.finalfacilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY', user, 'Kho đã kiểm đếm và xác nhận nhận kiện');
      }
      message = result === 'MATCHED' ? 'Kho đã xác nhận nhận thực tế.' : 'Đã lưu sai lệch; kiện chưa được tự động chuyển bước nếu chưa khớp.'; break;
    }
    case 'resolveReceipt': {
      requireRole(user, ['WAREHOUSE', 'MANAGER']); row = find(state.receipts, 'warehousereceiptcode', p.warehousereceiptcode, 'Phiếu nhận');
      if (user.role === 'WAREHOUSE' && !user.facilities.includes(row.facilitycode)) throw new Error('Phiếu ngoài kho của bạn.');
      row.discrepancydescription = String(p.resolution || '').trim();
      if (!row.discrepancydescription) throw new Error('Cần nhập kết quả xử lý.');
      row.reconciliationresult = 'MATCHED'; row.resolvedbyusercode = user.usercode; row.resolvedat = now();
      parcel = find(state.parcels, 'parcelcode', row.parcelcode);
      recordFailedDeliveryReceipt(state, parcel, row.facilitycode, user);
      parcel.currentfacilitycode = row.facilitycode;
      event(state, parcel, row.pickuptaskcode ? 'AT_SOURCE_FACILITY' : row.facilitycode === parcel.finalfacilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY', user, 'Đã xử lý sai lệch và xác nhận kiện');
      message = 'Đã xử lý sai lệch.'; break;
    }
    case 'sortParcel': {
      requireRole(user, ['WAREHOUSE', 'DISPATCH']); parcel = find(state.parcels, 'parcelcode', p.parcelcode);
      if (!user.facilities.includes(parcel.currentfacilitycode) || !['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION'].includes(parcel.parcelstatus)) throw new Error('Chỉ phân loại kiện đã được kho nhận trong phạm vi của bạn.');
      find(state.facilities, 'facilitycode', p.finalfacilitycode, 'Kho đích'); parcel.finalfacilitycode = p.finalfacilitycode;
      message = 'Đã xác định kho đích cho kiện.'; break;
    }
    case 'createTrip': {
      requireRole(user, ['DISPATCH']); const route = find(state.routes, 'routecode', p.routecode, 'Tuyến');
      if (!user.facilities.includes(route.sourcefacilitycode)) throw new Error('Kho xuất ngoài phạm vi điều phối.');
      const vehicle = find(state.vehicles, 'vehiclecode', p.vehiclecode, 'Phương tiện');
      if (vehicle.vehiclestatus !== 'AVAILABLE') throw new Error('Phương tiện chưa sẵn sàng.');
      if (state.trips.some(t => t.vehiclecode === vehicle.vehiclecode && !['ARRIVED', 'CANCELLED'].includes(t.tripstatus))) throw new Error('Xe đang có chuyến hoạt động khác.');
      task = { tripcode: code(state.trips, 'tripcode', 'CH'), routecode: route.routecode, vehiclecode: vehicle.vehiclecode, scheduleddeparture: p.scheduleddeparture || now(), scheduledarrival: p.scheduledarrival || null, tripstatus: 'PLANNED', parcels: [] };
      state.trips.push(task); message = `Đã tạo chuyến ${task.tripcode}.`; go = `#trips/${task.tripcode}`; break;
    }
    case 'addTripParcel': {
      requireRole(user, ['DISPATCH']); task = find(state.trips, 'tripcode', p.tripcode, 'Chuyến');
      if (!['PLANNED', 'READY'].includes(task.tripstatus)) throw new Error('Chuyến đã xuất phát.');
      const route = find(state.routes, 'routecode', task.routecode); parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
      requireActive(state, parcel);
      if (parcel.currentfacilitycode !== route.sourcefacilitycode || !['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'RETURN_APPROVED'].includes(parcel.parcelstatus)) throw new Error('Kiện chưa ở đúng kho xuất hoặc chưa đủ điều kiện.');
      if (state.trips.some(t => !['ARRIVED', 'CANCELLED'].includes(t.tripstatus) && t.parcels.some(x => x.parcelcode === parcel.parcelcode))) throw new Error('Kiện đã nằm trong chuyến đang hoạt động.');
      const vehicle = find(state.vehicles, 'vehiclecode', task.vehiclecode);
      const total = task.parcels.reduce((n, x) => n + Number(find(state.parcels, 'parcelcode', x.parcelcode).actualweight || find(state.parcels, 'parcelcode', x.parcelcode).weight), 0) + Number(parcel.actualweight || parcel.weight);
      if (total > vehicle.payloadcapacity) throw new Error('Vượt tải trọng phương tiện.');
      task.parcels.push({ parcelcode: parcel.parcelcode, parceltripstatus: 'ASSIGNED', loadingtime: null, unloadingtime: null });
      task.tripstatus = 'READY'; message = 'Đã gán kiện vào chuyến.'; break;
    }
    case 'tripLoad': {
      requireRole(user, ['WAREHOUSE']); task = find(state.trips, 'tripcode', p.tripcode); const route = find(state.routes, 'routecode', task.routecode);
      if (!user.facilities.includes(route.sourcefacilitycode) || !['PLANNED', 'READY'].includes(task.tripstatus)) throw new Error('Không thể xác nhận xếp tại kho này.');
      row = find(task.parcels, 'parcelcode', p.parcelcode); row.parceltripstatus = 'LOADED'; row.loadingtime = now(); task.tripstatus = 'READY'; message = 'Đã xác nhận xếp kiện.'; break;
    }
    case 'tripDepart': {
      requireRole(user, ['WAREHOUSE', 'DISPATCH']); task = find(state.trips, 'tripcode', p.tripcode); const route = find(state.routes, 'routecode', task.routecode);
      if (!user.facilities.includes(route.sourcefacilitycode) || task.tripstatus !== 'READY' || !task.parcels.length || task.parcels.some(x => x.parceltripstatus !== 'LOADED')) throw new Error('Mọi kiện phải được xếp và chuyến phải sẵn sàng.');
      task.tripstatus = 'DEPARTED'; task.actualdeparture = now();
      task.parcels.forEach(x => { const item = find(state.parcels, 'parcelcode', x.parcelcode); event(state, item, item.parcelstatus === 'RETURN_APPROVED' ? 'RETURN_IN_TRANSIT' : 'IN_TRANSIT', user, `Xuất chuyến ${task.tripcode}`, true, { tripcode: task.tripcode });
        const ret = state.returns.find(r => r.parcelcode === item.parcelcode && r.returnstatus === 'APPROVED'); if (ret) ret.returnstatus = 'IN_TRANSIT'; });
      message = 'Chuyến đã xuất kho.'; break;
    }
    case 'tripArrive': {
      requireRole(user, ['WAREHOUSE', 'DISPATCH']); task = find(state.trips, 'tripcode', p.tripcode); const route = find(state.routes, 'routecode', task.routecode);
      if (!user.facilities.includes(route.destinationfacilitycode) || task.tripstatus !== 'DEPARTED') throw new Error('Chuyến chưa thể xác nhận đến tại kho này.');
      task.tripstatus = 'ARRIVED'; task.actualarrival = now(); message = 'Chuyến đã đến. Kho cần dỡ và xác nhận từng kiện.'; break;
    }
    case 'tripReceive': {
      requireRole(user, ['WAREHOUSE']); task = find(state.trips, 'tripcode', p.tripcode); const route = find(state.routes, 'routecode', task.routecode);
      if (task.tripstatus !== 'ARRIVED' || !user.facilities.includes(route.destinationfacilitycode)) throw new Error('Chuyến chưa đến đúng kho của bạn.');
      row = find(task.parcels, 'parcelcode', p.parcelcode); parcel = find(state.parcels, 'parcelcode', p.parcelcode);
      if (row.parceltripstatus === 'UNLOADED') throw new Error('Kiện đã được xác nhận nhận.');
      row.parceltripstatus = 'UNLOADED'; row.unloadingtime = now(); parcel.currentfacilitycode = route.destinationfacilitycode;
      const ret = state.returns.find(r => r.parcelcode === parcel.parcelcode && r.returnstatus === 'IN_TRANSIT');
      if (ret) { if (ret.returnfacilitycode !== route.destinationfacilitycode) throw new Error('Chưa đến kho nhận hoàn.'); ret.returnstatus = 'AT_RETURN_FACILITY'; event(state, parcel, 'AT_RETURN_FACILITY', user, 'Kho nhận hoàn xác nhận nhận kiện'); }
      else event(state, parcel, route.destinationfacilitycode === parcel.finalfacilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY', user, 'Kho đến xác nhận nhận thực tế');
      state.receipts.push({ warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode, facilitycode: route.destinationfacilitycode, pickuptaskcode: null, tripcode: task.tripcode, confirmedbyusercode: user.usercode, receivedat: now(), parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: '' });
      message = 'Kho đã xác nhận nhận kiện thực tế.'; break;
    }
    case 'assignDelivery': {
      requireRole(user, ['DISPATCH']); parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện'); requireScope(state, user, parcel); requireActive(state, parcel);
      if (parcel.parcelstatus !== 'AT_DESTINATION' || parcel.currentfacilitycode !== parcel.finalfacilitycode) throw new Error('Chỉ phân công sau khi kho đích đã nhận thực tế.');
      if (state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && ['ASSIGNED', 'IN_PROGRESS'].includes(t.taskstatus))) throw new Error('Kiện đã có nhiệm vụ giao đang hoạt động.');
      if (state.returns.some(r => r.parcelcode === parcel.parcelcode && !['REJECTED', 'CANCELLED'].includes(r.returnstatus))) throw new Error('Kiện đang trong luồng hoàn hàng.');
      const worker = find(state.users, 'usercode', p.shipperusercode, 'Shipper'); shipment = shipmentOf(state, parcel);
      if (worker.accountstatus !== 'ACTIVE' || worker.role !== 'SHIPPER' || !worker.areas.includes(shipment.deliveryprovincecode) || !worker.facilities.includes(parcel.finalfacilitycode)) throw new Error('Shipper không hoạt động hoặc không thuộc khu vực và kho giao.');
      task = { deliverytaskcode: code(state.deliveryTasks, 'deliverytaskcode', 'GH'), parcelcode: parcel.parcelcode, shipperusercode: worker.usercode, assignedbyusercode: user.usercode, assigneddate: now(), deliveryorder: state.deliveryTasks.length + 1, taskstatus: 'ASSIGNED' };
      state.deliveryTasks.push(task); event(state, parcel, 'OUT_FOR_DELIVERY', user, `Phân công giao ${task.deliverytaskcode}`);
      message = `Đã phân công ${task.deliverytaskcode}.`; go = '#deliveries'; break;
    }
    case 'reassignDelivery': {
      requireRole(user, ['DISPATCH']); task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
      if (!['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw new Error('Nhiệm vụ đã kết thúc.');
      parcel = find(state.parcels, 'parcelcode', task.parcelcode); requireScope(state, user, parcel); shipment = shipmentOf(state, parcel);
      const worker = find(state.users, 'usercode', p.shipperusercode);
      if (worker.accountstatus !== 'ACTIVE' || worker.role !== 'SHIPPER' || !worker.areas.includes(shipment.deliveryprovincecode) || !worker.facilities.includes(parcel.finalfacilitycode)) throw new Error('Shipper không hoạt động hoặc ngoài khu vực/kho.');
      task.shipperusercode = worker.usercode; message = 'Đã đổi Shipper.'; break;
    }
    case 'deliveryResult': {
      requireRole(user, ['SHIPPER']); task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
      if (task.shipperusercode !== user.usercode || !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw new Error('Nhiệm vụ không thuộc bạn hoặc đã kết thúc.');
      parcel = find(state.parcels, 'parcelcode', task.parcelcode); if (parcel.parcelstatus !== 'OUT_FOR_DELIVERY') throw new Error('Kiện chưa ở trạng thái đang giao.');
      shipment = shipmentOf(state, parcel); const result = p.deliveryresult === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
      const collected = positive(p.amountcollected || 0, 'Tiền thực thu', true);
      if (result === 'SUCCESS' && !String(p.deliveryproof || '').trim()) throw new Error('Giao thành công cần bằng chứng giao.');
      const alreadyCollected = state.deliveryAttempts.filter(a => a.deliveryresult === 'SUCCESS' && state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode && state.parcels.some(x => x.parcelcode === t.parcelcode && x.shipmentcode === shipment.shipmentcode))).reduce((n,a) => n + Number(a.amountcollected), 0);
      const remainingParcels = state.parcels.filter(x => x.shipmentcode === shipment.shipmentcode && x.parcelcode !== parcel.parcelcode && x.parcelstatus !== 'DELIVERED');
      if (result === 'SUCCESS' && remainingParcels.length === 0 && alreadyCollected + collected < Number(shipment.codamount)) throw new Error('Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.');
      if (result === 'FAILED' && !String(p.failurereason || '').trim()) throw new Error('Giao thất bại cần lý do.');
      row = { deliveryattemptcode: code(state.deliveryAttempts, 'deliveryattemptcode', 'LG'), deliverytaskcode: task.deliverytaskcode, deliverytime: now(), deliveryresult: result, failurereason: result === 'FAILED' ? String(p.failurereason).trim() : '', deliveryproof: p.deliveryproof || '', note: p.note || '', amountcollected: collected, collectionmethod: p.collectionmethod || 'CASH', collectedat: collected ? now() : null, updatedbyusercode: user.usercode };
      state.deliveryAttempts.push(row); task.taskstatus = result === 'SUCCESS' ? 'COMPLETED' : 'FAILED';
      event(state, parcel, result === 'SUCCESS' ? 'DELIVERED' : 'DELIVERY_FAILED', user, result === 'SUCCESS' ? 'Giao thành công' : `Giao không thành công: ${row.failurereason}`);
      if (result === 'SUCCESS') codAfterDelivery(state, shipment, task, row);
      message = result === 'SUCCESS' ? 'Đã giao thành công; COD được ghi nhận theo vận đơn nếu đủ điều kiện.' : 'Đã lưu lần giao thất bại. Kho đích phải xác nhận nhận lại.'; break;
    }
    case 'receiveFailedDelivery': {
      requireRole(user, ['WAREHOUSE']); parcel = find(state.parcels, 'parcelcode', p.parcelcode);
      if (parcel.parcelstatus !== 'DELIVERY_FAILED' || !user.facilities.includes(parcel.finalfacilitycode)) throw new Error('Chỉ kho đích được xác nhận kiện giao thất bại.');
      parcel.currentfacilitycode = parcel.finalfacilitycode;
      state.receipts.push({ warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode, facilitycode: parcel.finalfacilitycode, pickuptaskcode: null, tripcode: null, confirmedbyusercode: user.usercode, receivedat: now(), parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: 'Nhận lại sau giao thất bại' });
      event(state, parcel, 'AT_DESTINATION', user, 'Kho đích đã kiểm đếm và nhận lại kiện'); message = 'Đã xác nhận nhận lại. Kiện có thể được giao lại hoặc chuyển hoàn.'; break;
    }
    case 'createReturn': {
      requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']); parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (parcel.parcelstatus !== 'AT_DESTINATION') throw new Error('Yêu cầu hoàn chỉ được tạo khi kiện ở kho đích.');
      if (state.returns.some(r => r.parcelcode === parcel.parcelcode && !['REJECTED', 'CANCELLED'].includes(r.returnstatus))) throw new Error('Kiện đã có yêu cầu hoàn đang hoạt động.');
      if (!String(p.returnreason || '').trim()) throw new Error('Cần nhập lý do hoàn.');
      row = { returnrequestcode: code(state.returns, 'returnrequestcode', 'HH'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, deliveryattemptcode: state.deliveryAttempts.filter(a => state.deliveryTasks.find(t => t.deliverytaskcode === a.deliverytaskcode)?.parcelcode === parcel.parcelcode).at(-1)?.deliveryattemptcode || null,
        returnreason: p.returnreason.trim(), returnfacilitycode: p.returnfacilitycode || 'HN01', returnrecipienttype: 'SHOP', returnaddress: p.returnaddress || '', returnfee: p.returnfee ? positive(p.returnfee, 'Phí hoàn', true) : null, returnfeepayer: p.returnfeepayer || 'SHOP', createdat: now(), createdbyusercode: user.usercode, returnstatus: 'REQUESTED' };
      state.returns.push(row); message = `Đã tạo yêu cầu ${row.returnrequestcode}; chờ Quản lý duyệt.`; go = '#returns'; break;
    }
    case 'decideReturn': {
      requireRole(user, ['MANAGER']); row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'REQUESTED') throw new Error('Yêu cầu đã được xử lý.');
      parcel = find(state.parcels, 'parcelcode', row.parcelcode);
      if (parcel.parcelstatus !== 'AT_DESTINATION') throw new Error('Kiện phải ở kho đích để duyệt hoàn.');
      row.returnstatus = p.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'; row.approvedbyusercode = user.usercode; row.approvedat = now();
      if (row.returnstatus === 'APPROVED') event(state, parcel, 'RETURN_APPROVED', user, 'Quản lý đã duyệt yêu cầu hoàn', false);
      message = row.returnstatus === 'APPROVED' ? 'Đã duyệt hoàn.' : 'Đã từ chối yêu cầu hoàn.'; break;
    }
    case 'departReturn': {
      requireRole(user, ['DISPATCH']); row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'APPROVED') throw new Error('Yêu cầu chưa được duyệt.');
      parcel = find(state.parcels, 'parcelcode', row.parcelcode); if (!user.facilities.includes(parcel.currentfacilitycode)) throw new Error('Kho ngoài phạm vi điều phối.');
      row.returnstatus = 'IN_TRANSIT'; event(state, parcel, 'RETURN_IN_TRANSIT', user, 'Bắt đầu vận chuyển hoàn'); message = 'Hàng hoàn đang vận chuyển.'; break;
    }
    case 'receiveReturn': {
      requireRole(user, ['WAREHOUSE']); row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'IN_TRANSIT' || !user.facilities.includes(row.returnfacilitycode)) throw new Error('Chưa đến kho nhận hoàn trong phạm vi của bạn.');
      parcel = find(state.parcels, 'parcelcode', row.parcelcode); parcel.currentfacilitycode = row.returnfacilitycode; row.returnstatus = 'AT_RETURN_FACILITY';
      state.receipts.push({ warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode, facilitycode: row.returnfacilitycode, pickuptaskcode: null, tripcode: null, confirmedbyusercode: user.usercode, receivedat: now(), parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: 'Nhận hàng hoàn' });
      event(state, parcel, 'AT_RETURN_FACILITY', user, 'Kho nhận hoàn xác nhận nhận kiện'); message = 'Đã nhận hàng hoàn tại kho.'; break;
    }
    case 'handoverReturn': {
      requireRole(user, ['WAREHOUSE']); row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'AT_RETURN_FACILITY' || !user.facilities.includes(row.returnfacilitycode)) throw new Error('Hàng chưa ở kho nhận hoàn của bạn.');
      if (!String(p.receivedbyname || '').trim()) throw new Error('Cần tên người nhận bàn giao.');
      const confirmed = p.handoverstatus === 'CONFIRMED';
      state.returnHandovers.push({ returnhandovercode: code(state.returnHandovers, 'returnhandovercode', 'BG'), returnrequestcode: row.returnrequestcode, facilitycode: row.returnfacilitycode, recipienttype: row.returnrecipienttype, receivedbyname: p.receivedbyname.trim(), receivedbyphone: p.receivedbyphone || '', handedoverbyusercode: user.usercode, handedoverat: now(), handoverproof: p.handoverproof || '', handoverstatus: confirmed ? 'CONFIRMED' : 'REJECTED' });
      if (confirmed) { row.returnstatus = 'COMPLETED'; parcel = find(state.parcels, 'parcelcode', row.parcelcode); event(state, parcel, 'RETURNED', user, 'Đã bàn giao thực tế cho Shop/người gửi'); }
      message = confirmed ? 'Đã hoàn tất bàn giao hàng hoàn.' : 'Đã ghi nhận bàn giao bị từ chối; yêu cầu vẫn ở kho nhận hoàn.'; break;
    }
    case 'createIncident': {
      requireRole(user, ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER']); parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (!String(p.description || '').trim()) throw new Error('Cần mô tả sự cố.');
      row = { incidentcode: code(state.incidents, 'incidentcode', 'SC'), parcelcode: parcel.parcelcode, incidenttype: p.incidenttype || 'Khác', description: p.description.trim(), reportedbyusercode: user.usercode, reportedat: now(), assignedusercode: p.assignedusercode || null, incidentstatus: 'OPEN', resolution: '', blocksflow: p.blocksflow === true || p.blocksflow === 'true' };
      state.incidents.push(row); message = `Đã báo sự cố ${row.incidentcode}.`; go = '#incidents'; break;
    }
    case 'updateIncident': {
      requireRole(user, ['DISPATCH', 'WAREHOUSE', 'MANAGER']); row = find(state.incidents, 'incidentcode', p.incidentcode); parcel = find(state.parcels, 'parcelcode', row.parcelcode); requireScope(state, user, parcel);
      if (!['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(row.incidentstatus)) throw new Error('Sự cố đã đóng.');
      row.incidentstatus = p.incidentstatus; row.resolution = String(p.resolution || '').trim();
      if (['RESOLVED', 'CLOSED'].includes(row.incidentstatus) && !row.resolution) throw new Error('Cần nhập kết quả xử lý.');
      if (['RESOLVED', 'CLOSED'].includes(row.incidentstatus)) { row.resolvedbyusercode = user.usercode; row.resolvedat = now(); }
      message = 'Đã cập nhật sự cố.'; break;
    }
    case 'createCash': {
      requireRole(user, ['SHIPPER']); const cod = find(state.codTransactions, 'codtransactioncode', p.codtransactioncode, 'Giao dịch COD');
      if (cod.shipperusercode !== user.usercode) throw new Error('COD không thuộc bạn.');
      const allocated = state.cashHandovers.flatMap(h => h.details).filter(d => d.codtransactioncode === cod.codtransactioncode).reduce((n, d) => n + Number(d.allocatedamount), 0);
      const outstanding = cod.amountcollected - allocated;
      const amount = positive(p.amountsubmitted, 'Số tiền nộp');
      if (outstanding <= 0) throw new Error('Giao dịch COD này đã được phân bổ đủ.');
      row = { cashhandovercode: code(state.cashHandovers, 'cashhandovercode', 'NT'), shipperusercode: user.usercode, amountrequired: outstanding, amountsubmitted: amount, submittedat: now(), confirmedbyusercode: null, discrepancyamount: amount - outstanding, handoverstatus: 'SUBMITTED', details: [{ codtransactioncode: cod.codtransactioncode, allocatedamount: Math.min(amount, outstanding) }] };
      state.cashHandovers.push(row); message = `Đã ghi nhận lần nộp ${row.cashhandovercode}.`; go = '#cash'; break;
    }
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
        if (state.settlements.some(x => !['DRAFT', 'CANCELLED'].includes(x.settlementstatus) && x.details.some(d => d.shipmentcode === c))) throw new Error(`${c} đã nằm trong đợt đối soát đã chốt.`);
        if (!['DELIVERED', 'COMPLETED_MIXED'].includes(shipmentStatus(state, c))) throw new Error(`${c} chưa hoàn tất giao để đối soát.`);
        const cod = state.codTransactions.find(x => x.shipmentcode === c);
        return { shipmentcode: c, codtransactioncode: cod?.codtransactioncode || null, codincludedamount: cod?.amountcollected || 0,
          shippingfeededuction: s.shippingfeepayer === 'SHOP' ? Number(s.actualshippingfee || 0) : 0,
          returnfeededuction: state.returns.filter(x => x.shipmentcode === c && x.returnfeepayer === 'SHOP').reduce((n, x) => n + Number(x.returnfee || 0), 0), otherdeduction: 0 }; });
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
      if (row.details.some(d => state.settlements.some(x => x.settlementcode !== row.settlementcode && ['APPROVED', 'PAID'].includes(x.settlementstatus) && x.details.some(y => y.shipmentcode === d.shipmentcode)))) throw new Error('Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');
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
  return { state, message, go };
}
