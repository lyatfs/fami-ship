import { get, requireRole, requireFacility, requireActive, nextCode, recordEvent, hasValidReceipt } from './common.js';
import { nextRoute } from './sorting-actions.js';

const actions = new Set(['createTrip', 'addTripParcel', 'tripReady', 'tripLoad', 'tripUnload', 'removeTripParcel', 'cancelTrip', 'tripDepart', 'tripArrive', 'departReturn', 'receiveReturn']);
const activeRows = trip => trip.parcels.filter(row => row.parceltripstatus !== 'REMOVED');
const stamp = () => new Date().toISOString();

function routeFor(state, trip) {
  const route = get(state.routes, 'routecode', trip.routecode);
  if (route.routestatus === 'INACTIVE' || route.sourcefacilitycode === route.destinationfacilitycode) throw new Error('Tuyến không hoạt động hoặc có kho đi trùng kho đến.');
  for (const facilitycode of [route.sourcefacilitycode, route.destinationfacilitycode]) {
    if (get(state.facilities, 'facilitycode', facilitycode).operatingstatus === 'INACTIVE') throw new Error('Kho trên tuyến đã ngừng hoạt động.');
  }
  return route;
}

function checkSchedule(state, trip) {
  const start = Date.parse(trip.scheduleddeparture);
  const end = Date.parse(trip.scheduledarrival);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error('Giờ đi và giờ đến dự kiến phải hợp lệ; giờ đi phải trước giờ đến.');
  if (state.trips.some(other => other.tripcode !== trip.tripcode && other.vehiclecode === trip.vehiclecode && ['PLANNED', 'READY', 'DEPARTED'].includes(other.tripstatus) && (
    !Number.isFinite(Date.parse(other.scheduleddeparture)) || !Number.isFinite(Date.parse(other.scheduledarrival)) ||
    start < Date.parse(other.scheduledarrival) && Date.parse(other.scheduleddeparture) < end
  ))) throw new Error('Phương tiện đã có chuyến trùng lịch hoặc chưa xác định lịch kết thúc.');
}

function checkVehicle(state, trip) {
  const vehicle = get(state.vehicles, 'vehiclecode', trip.vehiclecode);
  if (vehicle.vehiclestatus !== 'AVAILABLE') throw new Error('Phương tiện chưa sẵn sàng.');
  if (state.trips.some(other => other.tripcode !== trip.tripcode && other.vehiclecode === trip.vehiclecode && other.tripstatus === 'DEPARTED')) throw new Error('Phương tiện còn chuyến thực tế đang vận chuyển, chưa xác nhận đến kho.');
  checkSchedule(state, trip);
  return vehicle;
}

function measurements(parcel) {
  const fields = ['actualweight', 'actuallength', 'actualwidth', 'actualheight'];
  if (fields.some(field => parcel[field] == null || parcel[field] === '' || !Number.isFinite(Number(parcel[field])) || Number(parcel[field]) <= 0)) throw new Error('Kiện phải có đủ khối lượng và ba kích thước thực tế lớn hơn 0 trước khi gán chuyến.');
  return { weight: Number(parcel.actualweight), volume: Number(parcel.actuallength) * Number(parcel.actualwidth) * Number(parcel.actualheight) / 1e6 };
}

function checkCapacity(state, trip, extra = null) {
  const vehicle = get(state.vehicles, 'vehiclecode', trip.vehiclecode);
  const parcels = activeRows(trip).map(row => get(state.parcels, 'parcelcode', row.parcelcode));
  if (extra) parcels.push(extra);
  const loads = parcels.map(measurements);
  const weight = loads.reduce((n, load) => n + load.weight, 0);
  const volume = loads.reduce((n, load) => n + load.volume, 0);
  if (!Number.isFinite(Number(vehicle.payloadcapacity)) || Number(vehicle.payloadcapacity) <= 0 || weight > Number(vehicle.payloadcapacity)) throw new Error('Vượt tải trọng hoặc chưa có tải trọng hợp lệ của phương tiện.');
  if (!Number.isFinite(Number(vehicle.volumecapacity)) || Number(vehicle.volumecapacity) <= 0 || volume > Number(vehicle.volumecapacity)) throw new Error('Vượt thể tích hoặc chưa có sức chứa hợp lệ của phương tiện.');
}

function eligible(state, trip, parcel) {
  const route = routeFor(state, trip);
  requireActive(state, parcel);
  if (parcel.currentfacilitycode !== route.sourcefacilitycode || !hasValidReceipt(state, parcel.parcelcode, route.sourcefacilitycode)) throw new Error('Kiện chưa được kho đi xác nhận nhận hợp lệ.');
  const returns = state.returns.filter(row => row.parcelcode === parcel.parcelcode && ['APPROVED', 'IN_TRANSIT'].includes(row.returnstatus));
  const returning = ['RETURN_APPROVED', 'RETURN_IN_TRANSIT'].includes(parcel.parcelstatus);
  let target = parcel.finalfacilitycode;
  if (returning) {
    if (returns.length !== 1 || (parcel.parcelstatus === 'RETURN_APPROVED' ? returns[0].returnstatus !== 'APPROVED' : returns[0].returnstatus !== 'IN_TRANSIT')) throw new Error('Kiện hoàn phải có đúng một yêu cầu được duyệt và khớp trạng thái vận chuyển.');
    target = returns[0].returnfacilitycode;
  } else if (!['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY'].includes(parcel.parcelstatus) || returns.length) {
    throw new Error('Trạng thái kiện chưa đủ điều kiện vận chuyển trên chặng này.');
  }
  const destination = state.facilities.find(facility => facility.facilitycode === target && facility.operatingstatus !== 'INACTIVE');
  const selected = nextRoute(state, route.sourcefacilitycode, target);
  if (!destination || !selected || selected.routecode !== route.routecode) throw new Error('Tuyến chuyến không còn phù hợp chặng có tổng thời gian dự kiến ngắn nhất đến kho đích hoặc kho nhận hoàn. Cần phân loại và bố trí lại chuyến.');
  if (state.trips.some(other => other.tripcode !== trip.tripcode && other.tripstatus !== 'CANCELLED' && other.parcels.some(row => row.parcelcode === parcel.parcelcode && ['ASSIGNED', 'LOADED'].includes(row.parceltripstatus)))) throw new Error('Kiện còn thuộc chuyến khác và chưa được kho đến kiểm nhận.');
  measurements(parcel);
  return returns[0] || null;
}

function logTrip(state, trip, route, user, eventtype, note) {
  recordEvent(state, null, null, user, note, { eventtype, tripcode: trip.tripcode, facilitycode: eventtype === 'TRIP_ARRIVED' ? route.destinationfacilitycode : route.sourcefacilitycode, ispublic: false });
}

/** Mutates the caller's transactional clone; unrelated actions return null. */
export function performTransport(state, user, action, p = {}) {
  if (!actions.has(action)) return null;
  if (action === 'departReturn' || action === 'receiveReturn') {
    requireRole(user, action === 'departReturn' ? ['DISPATCH'] : ['WAREHOUSE']);
    throw new Error('Hàng hoàn phải được gán vào chuyến, xếp và xuất chuyến; chỉ tiếp nhận từng kiện sau khi chuyến đã đến đúng kho. Hãy mở Chuyến vận tải.');
  }
  if (action === 'createTrip') {
    requireRole(user, ['DISPATCH']);
    const trip = { tripcode: nextCode(state.trips, 'tripcode', 'CH'), routecode: p.routecode, vehiclecode: p.vehiclecode, scheduleddeparture: p.scheduleddeparture, scheduledarrival: p.scheduledarrival, tripstatus: 'PLANNED', parcels: [] };
    const route = routeFor(state, trip);
    requireFacility(user, route.sourcefacilitycode);
    checkVehicle(state, trip);
    state.trips.push(trip);
    logTrip(state, trip, route, user, 'TRIP_CREATED', 'Lập chuyến vận tải');
    return { message: `Đã tạo chuyến ${trip.tripcode}.`, go: `#trips/${trip.tripcode}` };
  }
  const trip = get(state.trips, 'tripcode', p.tripcode);
  const route = routeFor(state, trip);
  const destinationAction = action === 'tripArrive';
  requireRole(user, ['tripLoad', 'tripUnload'].includes(action) ? ['WAREHOUSE'] : ['tripDepart', 'tripArrive'].includes(action) ? ['WAREHOUSE', 'DISPATCH'] : ['DISPATCH']);
  requireFacility(user, destinationAction ? route.destinationfacilitycode : route.sourcefacilitycode);

  if (action === 'addTripParcel') {
    if (trip.tripstatus !== 'PLANNED') throw new Error('Chỉ thêm kiện khi chuyến đang lập; danh sách sẵn sàng đã khóa.');
    const parcel = get(state.parcels, 'parcelcode', p.parcelcode);
    if (activeRows(trip).some(row => row.parcelcode === parcel.parcelcode)) throw new Error('Kiện đã được gán vào chuyến này.');
    eligible(state, trip, parcel);
    checkCapacity(state, trip, parcel);
    const removed = trip.parcels.find(row => row.parcelcode === parcel.parcelcode && row.parceltripstatus === 'REMOVED');
    const values = { parcelcode: parcel.parcelcode, parceltripstatus: 'ASSIGNED', loadingtime: null, unloadingtime: null };
    if (removed) Object.assign(removed, values); else trip.parcels.push(values);
    recordEvent(state, parcel, parcel.parcelstatus, user, 'Gán kiện vào chuyến', { tripcode: trip.tripcode, eventtype: 'PARCEL_ASSIGNED_TO_TRIP', ispublic: false });
    return { message: 'Đã gán kiện; chuyển chuyến sang sẵn sàng sau khi chốt danh sách.' };
  }
  if (action === 'tripReady') {
    if (trip.tripstatus !== 'PLANNED' || !activeRows(trip).length) throw new Error('Chuyến phải đang lập và có kiện trước khi chuyển sẵn sàng.');
    checkVehicle(state, trip);
    for (const row of activeRows(trip)) eligible(state, trip, get(state.parcels, 'parcelcode', row.parcelcode));
    checkCapacity(state, trip);
    trip.tripstatus = 'READY';
    logTrip(state, trip, route, user, 'TRIP_READY', 'Chốt danh sách và chuyển chuyến sẵn sàng');
    return { message: 'Chuyến sẵn sàng; danh sách đã khóa thêm kiện.' };
  }
  if (['tripLoad', 'tripUnload', 'removeTripParcel'].includes(action)) {
    const row = get(trip.parcels, 'parcelcode', p.parcelcode);
    const parcel = get(state.parcels, 'parcelcode', p.parcelcode);
    if (action === 'tripLoad') {
      if (trip.tripstatus !== 'READY' || row.parceltripstatus !== 'ASSIGNED') throw new Error('Chỉ xếp kiện đã gán khi chuyến sẵn sàng.');
      checkVehicle(state, trip);
      eligible(state, trip, parcel);
      checkCapacity(state, trip);
      row.parceltripstatus = 'LOADED'; row.loadingtime = stamp();
    } else {
      if (!String(p.reason || '').trim()) throw new Error('Cần nhập lý do dỡ hoặc bỏ kiện.');
      if (action === 'tripUnload') {
        if (trip.tripstatus !== 'READY' || row.parceltripstatus !== 'LOADED') throw new Error('Chỉ dỡ kiện đã xếp trước khi chuyến xuất phát.');
        row.parceltripstatus = 'ASSIGNED'; row.unloadingtime = stamp();
      } else {
        if (!['PLANNED', 'READY'].includes(trip.tripstatus) || row.parceltripstatus !== 'ASSIGNED') throw new Error('Chỉ bỏ kiện chưa xếp trước xuất phát; kiện đã xếp phải được kho dỡ thực tế trước.');
        row.parceltripstatus = 'REMOVED';
      }
    }
    recordEvent(state, parcel, parcel.parcelstatus, user, p.reason || 'Kho xác nhận xếp kiện lên xe', { tripcode: trip.tripcode, eventtype: action === 'tripLoad' ? 'PARCEL_LOADED' : action === 'tripUnload' ? 'PARCEL_UNLOADED_AT_SOURCE' : 'PARCEL_REMOVED_FROM_TRIP', ispublic: false });
    return { message: action === 'tripLoad' ? 'Đã xác nhận xếp kiện.' : action === 'tripUnload' ? 'Đã xác nhận dỡ kiện tại kho đi.' : 'Đã bỏ kiện khỏi chuyến.' };
  }
  if (action === 'cancelTrip') {
    if (!String(p.reason || '').trim()) throw new Error('Cần nhập lý do hủy chuyến.');
    if (!['PLANNED', 'READY'].includes(trip.tripstatus)) throw new Error('Chỉ hủy chuyến trước khi xuất phát.');
    if (activeRows(trip).some(row => row.parceltripstatus === 'LOADED')) throw new Error('Kho phải xác nhận dỡ toàn bộ kiện đã xếp trước khi hủy chuyến.');
    for (const row of activeRows(trip)) {
      row.parceltripstatus = 'REMOVED';
      const parcel = get(state.parcels, 'parcelcode', row.parcelcode);
      recordEvent(state, parcel, parcel.parcelstatus, user, p.reason, { tripcode: trip.tripcode, eventtype: 'PARCEL_REMOVED_FROM_TRIP', ispublic: false });
    }
    trip.tripstatus = 'CANCELLED'; trip.cancelreason = p.reason.trim();
    logTrip(state, trip, route, user, 'TRIP_CANCELLED', trip.cancelreason);
    return { message: 'Đã hủy chuyến và giải phóng danh sách kiện.' };
  }
  if (action === 'tripDepart') {
    const rows = activeRows(trip);
    if (trip.tripstatus !== 'READY' || !rows.length || rows.some(row => row.parceltripstatus !== 'LOADED')) throw new Error('Chuyến phải sẵn sàng và mọi kiện còn thuộc chuyến đã được kho xác nhận xếp.');
    checkVehicle(state, trip);
    checkCapacity(state, trip);
    const returnRequests = rows.map(row => eligible(state, trip, get(state.parcels, 'parcelcode', row.parcelcode)));
    trip.tripstatus = 'DEPARTED'; trip.actualdeparture = stamp();
    get(state.vehicles, 'vehiclecode', trip.vehiclecode).vehiclestatus = 'IN_USE';
    rows.forEach((row, i) => {
      const parcel = get(state.parcels, 'parcelcode', row.parcelcode);
      if (returnRequests[i]) returnRequests[i].returnstatus = 'IN_TRANSIT';
      recordEvent(state, parcel, returnRequests[i] ? 'RETURN_IN_TRANSIT' : 'IN_TRANSIT', user, `Xuất chuyến ${trip.tripcode}`, { tripcode: trip.tripcode, eventtype: 'TRIP_DEPARTED' });
    });
    return { message: 'Chuyến đã xuất kho.' };
  }
  if (action === 'tripArrive') {
    if (trip.tripstatus !== 'DEPARTED') throw new Error('Chỉ xác nhận đến cho chuyến đã xuất phát.');
    trip.tripstatus = 'ARRIVED'; trip.actualarrival = stamp();
    get(state.vehicles, 'vehiclecode', trip.vehiclecode).vehiclestatus = state.trips.some(other => other.tripcode !== trip.tripcode && other.vehiclecode === trip.vehiclecode && other.tripstatus === 'DEPARTED') ? 'IN_USE' : 'AVAILABLE';
    logTrip(state, trip, route, user, 'TRIP_ARRIVED', 'Chuyến đến kho; chờ kiểm nhận từng kiện');
    return { message: 'Chuyến đã đến. Kho cần kiểm nhận riêng từng kiện.' };
  }
  return null;
}
