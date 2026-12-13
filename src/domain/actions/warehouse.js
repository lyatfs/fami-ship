import { now } from '../format.js';
import { find, requireRole, requireActive, positive, code, event } from '../actionSupport.js';
import { returnFailedDeliveryToWarehouse } from '../deliveryEvents.js';

function receiptConfirm(state, user, p) {
  let message = 'Đã lưu thay đổi.';
  requireRole(user, ['WAREHOUSE']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
  if (!user.facilities.includes(p.facilitycode)) throw new Error('Kho ngoài phạm vi của bạn.');
  if (!['PICKED_UP', 'IN_TRANSIT', 'DELIVERY_FAILED'].includes(parcel.parcelstatus))
    throw new Error('Kiện không chờ tiếp nhận tại bước này.');
  const result = p.reconciliationresult || 'MATCHED';
  if (
    ![
      'MATCHED',
      'MISSING',
      'EXTRA',
      'WRONG_CODE',
      'WRONG_FACILITY',
      'DAMAGED',
      'PENDING_REVIEW',
    ].includes(result)
  )
    throw new Error('Kết quả đối chiếu không hợp lệ.');
  if (parcel.parcelstatus === 'DELIVERY_FAILED') {
    if (p.facilitycode !== parcel.finalfacilitycode)
      throw new Error('Kiện giao thất bại phải về đúng kho đích.');
    if (result !== 'MATCHED')
      throw new Error('Ghi nhận sai lệch trong mục Sự cố trước khi xác nhận nhận lại kiện.');
    returnFailedDeliveryToWarehouse(state, parcel, user);
    message = 'Đã xác nhận nhận lại. Kiện có thể được giao lại hoặc chuyển hoàn.';
    return { message };
  }
  const pickup = state.pickupTasks.find((t) => t.parcelcodes.includes(parcel.parcelcode));
  const trip = state.trips.find(
    (t) =>
      t.parcels.some((x) => x.parcelcode === parcel.parcelcode) && t.tripstatus === 'ARRIVED',
  );
  if (
    parcel.parcelstatus === 'PICKED_UP' &&
    (!pickup ||
      pickup.handoverstatus !== 'HANDED_OVER' ||
      pickup.sourcefacilitycode !== p.facilitycode)
  )
    throw new Error('Nhân viên lấy phải bàn giao đúng kho trước.');
  if (
    parcel.parcelstatus === 'IN_TRANSIT' &&
    (!trip ||
      state.routes.find((r) => r.routecode === trip.routecode)?.destinationfacilitycode !==
        p.facilitycode)
  )
    throw new Error('Chuyến chưa đến đúng kho nhận.');
  const row = {
    warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'),
    parcelcode: parcel.parcelcode,
    facilitycode: p.facilitycode,
    pickuptaskcode: parcel.parcelstatus === 'PICKED_UP' ? pickup.pickuptaskcode : null,
    tripcode: parcel.parcelstatus === 'IN_TRANSIT' ? trip.tripcode : null,
    confirmedbyusercode: user.usercode,
    receivedat: now(),
    parcelcondition: result === 'DAMAGED' ? 'DAMAGED' : 'NORMAL',
    reconciliationresult: result,
    discrepancydescription: p.discrepancydescription || '',
    actualweight: p.actualweight ? positive(p.actualweight, 'Khối lượng thực tế') : null,
  };
  state.receipts.push(row);
  if (result === 'MATCHED' || result === 'DAMAGED') {
    if (result === 'DAMAGED') parcel.parcelcondition = 'DAMAGED';
    parcel.currentfacilitycode = p.facilitycode;
    if (pickup && row.pickuptaskcode) pickup.handoverstatus = 'CONFIRMED';
    if (trip && row.tripcode) {
      const tp = trip.parcels.find((x) => x.parcelcode === parcel.parcelcode);
      tp.parceltripstatus = 'UNLOADED';
      tp.unloadingtime = now();
    }
    event(
      state,
      parcel,
      row.pickuptaskcode
        ? 'AT_SOURCE_FACILITY'
        : p.facilitycode === parcel.finalfacilitycode
          ? 'AT_DESTINATION'
          : 'AT_TRANSIT_FACILITY',
      user,
      'Kho đã kiểm đếm và xác nhận nhận kiện',
    );
  }
  message =
    result === 'MATCHED'
      ? 'Kho đã xác nhận nhận thực tế.'
      : 'Đã lưu sai lệch; kiện chưa được tự động chuyển bước nếu chưa khớp.';
  return { message };
}

function resolveReceipt(state, user, p) {
  requireRole(user, ['WAREHOUSE', 'MANAGER']);
  const row = find(
    state.receipts,
    'warehousereceiptcode',
    p.warehousereceiptcode,
    'Phiếu nhận',
  );
  if (user.role === 'WAREHOUSE' && !user.facilities.includes(row.facilitycode))
    throw new Error('Phiếu ngoài kho của bạn.');
  row.discrepancydescription = String(p.resolution || '').trim();
  if (!row.discrepancydescription) throw new Error('Cần nhập kết quả xử lý.');
  row.reconciliationresult = 'MATCHED';
  row.resolvedbyusercode = user.usercode;
  row.resolvedat = now();
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  parcel.currentfacilitycode = row.facilitycode;
  event(
    state,
    parcel,
    row.pickuptaskcode
      ? 'AT_SOURCE_FACILITY'
      : row.facilitycode === parcel.finalfacilitycode
        ? 'AT_DESTINATION'
        : 'AT_TRANSIT_FACILITY',
    user,
    'Đã xử lý sai lệch và xác nhận kiện',
  );
  const message = 'Đã xử lý sai lệch.';
  return { message };
}

function sortParcel(state, user, p) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode);
  requireActive(state, parcel);
  if (
    !user.facilities.includes(parcel.currentfacilitycode) ||
    !['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION'].includes(
      parcel.parcelstatus,
    )
  )
    throw new Error('Chỉ phân loại kiện đã được kho nhận trong phạm vi của bạn.');
  find(state.facilities, 'facilitycode', p.finalfacilitycode, 'Kho đích');
  parcel.finalfacilitycode = p.finalfacilitycode;
  const message = 'Đã xác định kho đích cho kiện.';
  return { message };
}

function createTrip(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const route = find(state.routes, 'routecode', p.routecode, 'Tuyến');
  if (!user.facilities.includes(route.sourcefacilitycode))
    throw new Error('Kho xuất ngoài phạm vi điều phối.');
  const vehicle = find(state.vehicles, 'vehiclecode', p.vehiclecode, 'Phương tiện');
  if (vehicle.vehiclestatus !== 'AVAILABLE') throw new Error('Phương tiện chưa sẵn sàng.');
  if (
    state.trips.some(
      (t) =>
        t.vehiclecode === vehicle.vehiclecode &&
        !['ARRIVED', 'CANCELLED'].includes(t.tripstatus),
    )
  )
    throw new Error('Xe đang có chuyến hoạt động khác.');
  const task = {
    tripcode: code(state.trips, 'tripcode', 'CH'),
    routecode: route.routecode,
    vehiclecode: vehicle.vehiclecode,
    scheduleddeparture: p.scheduleddeparture || now(),
    scheduledarrival: p.scheduledarrival || null,
    tripstatus: 'PLANNED',
    parcels: [],
  };
  state.trips.push(task);
  const message = `Đã tạo chuyến ${task.tripcode}.`;
  const go = `#trips/${task.tripcode}`;
  return { message, go };
}

function addTripParcel(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const task = find(state.trips, 'tripcode', p.tripcode, 'Chuyến');
  if (!['PLANNED', 'READY'].includes(task.tripstatus)) throw new Error('Chuyến đã xuất phát.');
  const route = find(state.routes, 'routecode', task.routecode);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
  requireActive(state, parcel);
  if (
    parcel.currentfacilitycode !== route.sourcefacilitycode ||
    !['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'RETURN_APPROVED'].includes(
      parcel.parcelstatus,
    )
  )
    throw new Error('Kiện chưa ở đúng kho xuất hoặc chưa đủ điều kiện.');
  if (
    state.trips.some(
      (t) =>
        !['ARRIVED', 'CANCELLED'].includes(t.tripstatus) &&
        t.parcels.some((x) => x.parcelcode === parcel.parcelcode),
    )
  )
    throw new Error('Kiện đã nằm trong chuyến đang hoạt động.');
  const vehicle = find(state.vehicles, 'vehiclecode', task.vehiclecode);
  const total =
    task.parcels.reduce(
      (n, x) =>
        n +
        Number(
          find(state.parcels, 'parcelcode', x.parcelcode).actualweight ||
            find(state.parcels, 'parcelcode', x.parcelcode).weight,
        ),
      0,
    ) + Number(parcel.actualweight || parcel.weight);
  if (total > vehicle.payloadcapacity) throw new Error('Vượt tải trọng phương tiện.');
  task.parcels.push({
    parcelcode: parcel.parcelcode,
    parceltripstatus: 'ASSIGNED',
    loadingtime: null,
    unloadingtime: null,
  });
  task.tripstatus = 'READY';
  const message = 'Đã gán kiện vào chuyến.';
  return { message };
}

function tripLoad(state, user, p) {
  requireRole(user, ['WAREHOUSE']);
  const task = find(state.trips, 'tripcode', p.tripcode);
  const route = find(state.routes, 'routecode', task.routecode);
  if (
    !user.facilities.includes(route.sourcefacilitycode) ||
    !['PLANNED', 'READY'].includes(task.tripstatus)
  )
    throw new Error('Không thể xác nhận xếp tại kho này.');
  requireActive(state, find(state.parcels, 'parcelcode', p.parcelcode));
  const row = find(task.parcels, 'parcelcode', p.parcelcode);
  row.parceltripstatus = 'LOADED';
  row.loadingtime = now();
  task.tripstatus = 'READY';
  const message = 'Đã xác nhận xếp kiện.';
  return { message };
}

function tripDepart(state, user, p) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const task = find(state.trips, 'tripcode', p.tripcode);
  const route = find(state.routes, 'routecode', task.routecode);
  if (
    !user.facilities.includes(route.sourcefacilitycode) ||
    task.tripstatus !== 'READY' ||
    !task.parcels.length ||
    task.parcels.some((x) => x.parceltripstatus !== 'LOADED')
  )
    throw new Error('Mọi kiện phải được xếp và chuyến phải sẵn sàng.');
  task.parcels.forEach((item) =>
    requireActive(state, find(state.parcels, 'parcelcode', item.parcelcode)),
  );
  task.tripstatus = 'DEPARTED';
  task.actualdeparture = now();
  task.parcels.forEach((x) => {
    const item = find(state.parcels, 'parcelcode', x.parcelcode);
    event(
      state,
      item,
      item.parcelstatus === 'RETURN_APPROVED' ? 'RETURN_IN_TRANSIT' : 'IN_TRANSIT',
      user,
      `Xuất chuyến ${task.tripcode}`,
      true,
      { tripcode: task.tripcode },
    );
    const ret = state.returns.find(
      (r) => r.parcelcode === item.parcelcode && r.returnstatus === 'APPROVED',
    );
    if (ret) ret.returnstatus = 'IN_TRANSIT';
  });
  const message = 'Chuyến đã xuất kho.';
  return { message };
}

function tripArrive(state, user, p) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const task = find(state.trips, 'tripcode', p.tripcode);
  const route = find(state.routes, 'routecode', task.routecode);
  if (
    !user.facilities.includes(route.destinationfacilitycode) ||
    task.tripstatus !== 'DEPARTED'
  )
    throw new Error('Chuyến chưa thể xác nhận đến tại kho này.');
  task.tripstatus = 'ARRIVED';
  task.actualarrival = now();
  const message = 'Chuyến đã đến. Kho cần dỡ và xác nhận từng kiện.';
  return { message };
}

function tripReceive(state, user, p) {
  requireRole(user, ['WAREHOUSE']);
  const task = find(state.trips, 'tripcode', p.tripcode);
  const route = find(state.routes, 'routecode', task.routecode);
  if (task.tripstatus !== 'ARRIVED' || !user.facilities.includes(route.destinationfacilitycode))
    throw new Error('Chuyến chưa đến đúng kho của bạn.');
  const row = find(task.parcels, 'parcelcode', p.parcelcode);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode);
  if (row.parceltripstatus === 'UNLOADED') throw new Error('Kiện đã được xác nhận nhận.');
  row.parceltripstatus = 'UNLOADED';
  row.unloadingtime = now();
  parcel.currentfacilitycode = route.destinationfacilitycode;
  const ret = state.returns.find(
    (r) => r.parcelcode === parcel.parcelcode && r.returnstatus === 'IN_TRANSIT',
  );
  if (ret) {
    if (ret.returnfacilitycode !== route.destinationfacilitycode)
      throw new Error('Chưa đến kho nhận hoàn.');
    ret.returnstatus = 'AT_RETURN_FACILITY';
    event(state, parcel, 'AT_RETURN_FACILITY', user, 'Kho nhận hoàn xác nhận nhận kiện');
  } else
    event(
      state,
      parcel,
      route.destinationfacilitycode === parcel.finalfacilitycode
        ? 'AT_DESTINATION'
        : 'AT_TRANSIT_FACILITY',
      user,
      'Kho đến xác nhận nhận thực tế',
    );
  state.receipts.push({
    warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'),
    parcelcode: parcel.parcelcode,
    facilitycode: route.destinationfacilitycode,
    pickuptaskcode: null,
    tripcode: task.tripcode,
    confirmedbyusercode: user.usercode,
    receivedat: now(),
    parcelcondition: parcel.parcelcondition,
    reconciliationresult: 'MATCHED',
    discrepancydescription: '',
  });
  const message = 'Kho đã xác nhận nhận kiện thực tế.';
  return { message };
}

export const warehouseActions = {
  receiptConfirm,
  resolveReceipt,
  sortParcel,
  createTrip,
  addTripParcel,
  tripLoad,
  tripDepart,
  tripArrive,
  tripReceive,
};
