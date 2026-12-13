import { now } from '../format.js';
import { find, requireRole, positive, code, event } from '../actionSupport.js';

function createShipment(state, user, p) {
  requireRole(user, ['SHOP']);
  const shopcode = user.shops[0];
  for (const field of [
    'sendername',
    'senderphone',
    'senderaddress',
    'receivername',
    'receiverphone',
    'receiveraddress',
    'pickupaddress',
    'deliveryaddress',
    'parceldescription',
  ])
    if (!String(p[field] || '').trim()) throw new Error(`Vui lòng nhập ${field}.`);
  for (const field of ['senderphone', 'receiverphone'])
    if (!/^0\d{9}$/.test(String(p[field])))
      throw new Error(`${field} phải có 10 chữ số và bắt đầu bằng 0.`);
  for (const field of ['weight', 'length', 'width', 'height']) positive(p[field], field);
  positive(p.codamount, 'COD', true);
  positive(p.declaredvalue, 'Giá trị khai báo', true);
  if (
    p.externalordercode &&
    state.shipments.some(
      (s) => s.shopcode === shopcode && s.externalordercode === p.externalordercode,
    )
  )
    throw new Error('Mã đơn ngoài đã tồn tại trong Shop này.');
  const createddate = now();
  const stamp = createddate.slice(0, 10).replaceAll('-', '');
  const shipmentcode = code(state.shipments, 'shipmentcode', `VD${stamp}`);
  const parcelcode = code(state.parcels, 'parcelcode', `K${stamp}`);
  const shipment = {
    shipmentcode,
    shopcode,
    createddate,
    sendercode: null,
    receivercode: null,
    ordersource: p.ordersource || 'DEMO',
    externalordercode: p.externalordercode || '',
    servicetype: null,
    sendername: p.sendername.trim(),
    senderphone: p.senderphone,
    senderaddress: p.senderaddress.trim(),
    senderprovincecode: p.senderprovincecode || 'HN',
    senderdistrictcode: p.senderdistrictcode || '',
    receivername: p.receivername.trim(),
    receiverphone: p.receiverphone,
    receiveraddress: p.receiveraddress.trim(),
    receiverprovincecode: p.receiverprovincecode || 'HCM',
    receiverdistrictcode: p.receiverdistrictcode || '',
    pickupaddress: p.pickupaddress.trim(),
    deliveryaddress: p.deliveryaddress.trim(),
    pickupprovincecode: p.senderprovincecode || 'HN',
    pickupdistrictcode: p.senderdistrictcode || '',
    deliveryprovincecode: p.receiverprovincecode || 'HCM',
    deliverydistrictcode: p.receiverdistrictcode || '',
    shippingfeepayer: p.shippingfeepayer === 'RECEIVER' ? 'RECEIVER' : 'SHOP',
    codamount: Number(p.codamount),
    declaredvalue: Number(p.declaredvalue),
    estimatedshippingfee: null,
    actualshippingfee: null,
  };
  state.shipments.push(shipment);
  const parcel = {
    parcelcode,
    shipmentcode,
    parceldescription: p.parceldescription.trim(),
    weight: Number(p.weight),
    length: Number(p.length),
    width: Number(p.width),
    height: Number(p.height),
    parcelcondition: 'NORMAL',
    parcelstatus: 'CREATED',
    currentfacilitycode: null,
    finalfacilitycode: null,
    actualweight: null,
  };
  state.parcels.push(parcel);
  state.tracking.push({
    trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'),
    shipmentcode,
    parcelcode,
    eventtype: 'CREATED',
    previousstatus: null,
    newstatus: 'CREATED',
    occurredat: now(),
    performedbyusercode: user.usercode,
    facilitycode: null,
    tripcode: null,
    ispublic: true,
    note: 'Đã tạo vận đơn',
  });
  const message = `Đã tạo vận đơn ${shipmentcode} (mã demo).`;
  const go = `#shipments/${shipmentcode}`;
  return { message, go };
}

function editShipment(state, user, p) {
  let message = 'Đã lưu thay đổi.';
  requireRole(user, ['SHOP']);
  const shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
  if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
  if (
    state.parcels.some(
      (x) => x.shipmentcode === shipment.shipmentcode && x.parcelstatus !== 'CREATED',
    )
  )
    throw new Error('Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.');
  for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress'])
    if (!String(p[field] || '').trim()) throw new Error(`Vui lòng nhập ${field}.`);
  if (!/^0\d{9}$/.test(String(p.receiverphone)))
    throw new Error('Số điện thoại người nhận không hợp lệ.');
  for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress'])
    shipment[field] = String(p[field]).trim();
  return { message };
}

function cancelShipment(state, user, p) {
  requireRole(user, ['SHOP']);
  const shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
  if (!user.shops.includes(shipment.shopcode)) throw new Error('Vận đơn ngoài phạm vi Shop.');
  const items = state.parcels.filter((x) => x.shipmentcode === shipment.shipmentcode);
  if (items.some((x) => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus)))
    throw new Error('Không thể hủy sau khi kiện đã được lấy.');
  items.forEach((x) => event(state, x, 'CANCELLED', user, 'Shop hủy vận đơn'));
  state.pickupTasks
    .filter((x) => x.shipmentcode === shipment.shipmentcode && x.taskstatus === 'ASSIGNED')
    .forEach((x) => (x.taskstatus = 'CANCELLED'));
  const message = 'Đã hủy vận đơn.';
  return { message };
}

function createPickup(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const shipment = find(state.shipments, 'shipmentcode', p.shipmentcode, 'Vận đơn');
  const items = state.parcels.filter((x) => x.shipmentcode === shipment.shipmentcode);
  if (
    !items.length ||
    items.some((x) => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))
  )
    throw new Error('Chỉ phân công các kiện chưa được lấy.');
  if (
    state.pickupTasks.some(
      (t) =>
        t.shipmentcode === shipment.shipmentcode &&
        !['FAILED', 'CANCELLED'].includes(t.taskstatus),
    )
  )
    throw new Error('Đã có nhiệm vụ lấy đang hoạt động.');
  const worker = find(state.users, 'usercode', p.assignedusercode, 'Nhân viên');
  if (worker.role !== 'PICKUP' || !worker.facilities.includes(p.sourcefacilitycode))
    throw new Error('Nhân viên lấy không thuộc kho nguồn.');
  if (!user.facilities.includes(p.sourcefacilitycode))
    throw new Error('Kho nguồn ngoài phạm vi điều phối.');
  const task = {
    pickuptaskcode: code(state.pickupTasks, 'pickuptaskcode', 'LH'),
    shipmentcode: shipment.shipmentcode,
    parcelcodes: items.map((x) => x.parcelcode),
    assignedusercode: worker.usercode,
    sourcefacilitycode: p.sourcefacilitycode,
    scheduledpickuptime: p.scheduledpickuptime || now(),
    actualpickuptime: null,
    pickupresult: null,
    taskstatus: 'ASSIGNED',
    handoverstatus: 'PENDING',
  };
  state.pickupTasks.push(task);
  items.forEach((x) =>
    event(state, x, 'PICKUP_ASSIGNED', user, `Đã giao nhiệm vụ ${task.pickuptaskcode}`, false),
  );
  const message = `Đã phân công ${task.pickuptaskcode}.`;
  const go = '#pickups';
  return { message, go };
}

function pickupResult(state, user, p) {
  requireRole(user, ['PICKUP']);
  const task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode, 'Nhiệm vụ');
  if (
    task.assignedusercode !== user.usercode ||
    !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)
  )
    throw new Error('Nhiệm vụ không thể cập nhật.');
  task.pickupresult = p.pickupresult === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
  task.actualpickuptime = now();
  task.note = String(p.note || '');
  task.taskstatus = task.pickupresult === 'SUCCESS' ? 'PICKED_UP' : 'FAILED';
  if (task.pickupresult === 'SUCCESS')
    task.parcelcodes.forEach((c) =>
      event(
        state,
        find(state.parcels, 'parcelcode', c),
        'PICKED_UP',
        user,
        'Nhân viên lấy đã nhận kiện',
      ),
    );
  const message =
    task.pickupresult === 'SUCCESS'
      ? 'Đã ghi nhận lấy hàng. Kho cần xác nhận nhận thực tế.'
      : 'Đã lưu lần lấy không thành công.';
  return { message };
}

function pickupHandover(state, user, p) {
  requireRole(user, ['PICKUP']);
  const task = find(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode);
  if (
    task.assignedusercode !== user.usercode ||
    task.taskstatus !== 'PICKED_UP' ||
    task.handoverstatus !== 'PENDING'
  )
    throw new Error('Chưa đủ điều kiện bàn giao.');
  task.handoverstatus = 'HANDED_OVER';
  const message = 'Đã bàn giao; chờ kho kiểm đếm.';
  return { message };
}

export const ordersActions = {
  createShipment,
  editShipment,
  cancelShipment,
  createPickup,
  pickupResult,
  pickupHandover,
};
