import { get, requireRole, requireFacility, requireActive, hasValidReceipt, recordEvent, nextCode } from './common.js';

const active = row => row && row.operatingstatus !== 'INACTIVE' && row.routestatus !== 'INACTIVE';
const text = (value, name) => { const result = String(value || '').trim(); if (!result) throw new Error(`Cần nhập ${name}.`); return result; };
const choice = (value, values, name) => { if (!values.includes(value)) throw new Error(`${name} không hợp lệ.`); return value; };
const positive = (value, name) => { const number = Number(value); if (!Number.isFinite(number) || number <= 0) throw new Error(`${name} phải là số dương.`); return number; };
const save = (rows, key, row) => { const old = rows.find(x => x[key] === row[key]); if (old) Object.assign(old, row); else rows.push(row); };

function classificationIssue(state, parcel, user, reason) {
  delete parcel.nextroutecode;
  delete parcel.nextfacilitycode;
  let issue = state.incidents.find(i => i.parcelcode === parcel.parcelcode && i.incidenttype === 'Phân loại' && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus));
  if (!issue) {
    issue = { incidentcode: nextCode(state.incidents, 'incidentcode', 'SC'), parcelcode: parcel.parcelcode, incidenttype: 'Phân loại', description: reason, reportedbyusercode: user.usercode, reportedat: new Date().toISOString(), incidentstatus: 'OPEN', blocksflow: false };
    state.incidents.push(issue);
  } else issue.description = reason;
  recordEvent(state, parcel, parcel.parcelstatus, user, reason, { eventtype: 'CLASSIFICATION_REVIEW_REQUIRED', ispublic: false });
  return { message: `Không thể phân loại: ${reason} Đã ghi nhận sự cố ${issue.incidentcode}.` };
}

// Dijkstra ranks paths by total travel time, then leg count and first route code.
export function nextRoute(state, from, to) {
  const facilities = new Set(state.facilities.filter(active).map(f => f.facilitycode));
  if (!facilities.has(from) || !facilities.has(to) || from === to) return null;
  const compare = (a, b) => a.time - b.time || a.legs - b.legs || (String(a.first?.routecode || '') < String(b.first?.routecode || '') ? -1 : String(a.first?.routecode || '') > String(b.first?.routecode || '') ? 1 : 0);
  const first = { facility: from, time: 0, legs: 0, first: null };
  const best = new Map([[from, first]]), queue = [first];
  while (queue.length) {
    queue.sort(compare);
    const step = queue.shift();
    if (best.get(step.facility) !== step) continue;
    if (step.facility === to) return step.first;
    for (const route of state.routes) {
      const time = Number(route.estimatedtraveltime);
      if (!active(route) || route.sourcefacilitycode !== step.facility || !facilities.has(route.destinationfacilitycode) || !Number.isFinite(time) || time <= 0) continue;
      const candidate = { facility: route.destinationfacilitycode, time: step.time + time, legs: step.legs + 1, first: step.first || route };
      const previous = best.get(candidate.facility);
      if (previous && compare(candidate, previous) >= 0) continue;
      best.set(candidate.facility, candidate);
      queue.push(candidate);
    }
  }
  return null;
}

export function performSorting(state, user, action, p) {
  if (['sortParcel', 'recordMeasurements'].includes(action)) {
    requireRole(user, action === 'sortParcel' ? ['WAREHOUSE', 'DISPATCH'] : ['WAREHOUSE']);
    const parcel = get(state.parcels, 'parcelcode', p.parcelcode);
    requireFacility(user, parcel.currentfacilitycode);
    if (!['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION', 'RETURN_APPROVED', 'RETURN_IN_TRANSIT'].includes(parcel.parcelstatus) || !hasValidReceipt(state, parcel.parcelcode, parcel.currentfacilitycode)) throw new Error('Chỉ thao tác với kiện đã được kho hiện tại xác nhận thực nhận.');
    if (state.trips.some(t => t.parcels.some(x => x.parcelcode === parcel.parcelcode && ['ASSIGNED', 'LOADED'].includes(x.parceltripstatus)) && t.tripstatus !== 'CANCELLED')) throw new Error('Kiện đang thuộc chuyến; cần bỏ khỏi chuyến trước khi phân loại hoặc sửa số đo.');
    if (action === 'recordMeasurements') {
      const measurements = Object.fromEntries(['actualweight', 'actuallength', 'actualwidth', 'actualheight'].map(key => [key, positive(p[key], key)]));
      Object.assign(parcel, measurements, { measuredbyusercode: user.usercode, measuredat: new Date().toISOString() });
      recordEvent(state, parcel, parcel.parcelstatus, user, 'Kho ghi nhận số đo thực tế', { eventtype: 'PARCEL_MEASURED', ispublic: false });
      return { message: 'Đã lưu số đo thực tế.' };
    }
    requireActive(state, parcel);
    const ret = state.returns.find(r => r.parcelcode === parcel.parcelcode && ['APPROVED', 'IN_TRANSIT'].includes(r.returnstatus));
    if (parcel.parcelstatus.startsWith('RETURN_') && !ret) throw new Error('Yêu cầu hoàn chưa được duyệt hoặc không còn hợp lệ.');
    let target;
    if (ret) target = ret.returnfacilitycode;
    else {
      const shipment = get(state.shipments, 'shipmentcode', parcel.shipmentcode);
      const targets = [...new Set((state.serviceAreas || []).filter(a => a.serviceareastatus === 'ACTIVE' && ['DELIVERY', 'BOTH'].includes(a.serviceareatype) && a.provincecode === shipment.deliveryprovincecode && a.districtcode === shipment.deliverydistrictcode && active(state.facilities.find(f => f.facilitycode === a.facilitycode))).map(a => a.facilitycode))];
      if (targets.length !== 1) return classificationIssue(state, parcel, user, 'Chưa xác định được duy nhất kho giao từ vùng phục vụ đang hoạt động.');
      target = targets[0];
      if (p.finalfacilitycode && p.finalfacilitycode !== target) throw new Error('Kho đích phải khớp vùng phục vụ giao hàng.');
    }
    if (!active(state.facilities.find(f => f.facilitycode === target))) return classificationIssue(state, parcel, user, 'Kho cần đến không hoạt động.');
    const route = parcel.currentfacilitycode === target ? null : nextRoute(state, parcel.currentfacilitycode, target);
    if (parcel.currentfacilitycode !== target && !route) return classificationIssue(state, parcel, user, 'Không có đường đi qua các tuyến đang hoạt động.');
    if (!ret) parcel.finalfacilitycode = target;
    parcel.nextroutecode = route?.routecode || null;
    parcel.nextfacilitycode = route?.destinationfacilitycode || target;
    if (p.storagelocation !== undefined) parcel.storagelocation = String(p.storagelocation).trim();
    recordEvent(state, parcel, parcel.parcelstatus, user, `Phân loại: ${route ? route.routecode + ' → ' + route.destinationfacilitycode : 'đã ở kho cần đến'}`, { eventtype: 'PARCEL_CLASSIFIED' });
    return { message: route ? `Chặng tiếp theo: ${route.routecode} → ${route.destinationfacilitycode}.` : 'Kiện đang ở kho cần đến; giữ trạng thái hiện tại. Quy tắc chuyển bước tại cùng kho đang chờ nhóm thống nhất trong tài liệu.' };
  }
  if (!['saveFacility', 'saveServiceArea', 'saveRoute', 'saveVehicle'].includes(action)) return null;
  requireRole(user, ['DISPATCH']);
  let row;
  if (action === 'saveFacility') {
    if (state.facilities.some(f => f.facilitycode === p.facilitycode)) requireFacility(user, p.facilitycode);
    row = { facilitycode: text(p.facilitycode, 'mã kho'), facilityname: text(p.facilityname, 'tên kho'), provincecode: text(p.provincecode, 'tỉnh'), districtcode: String(p.districtcode || '').trim(), address: String(p.address || '').trim(), facilitytype: choice(p.facilitytype, ['HUB', 'BRANCH'], 'Loại kho'), operatingstatus: choice(p.operatingstatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái kho') };
    if (row.operatingstatus === 'INACTIVE' && (state.parcels.some(x => x.currentfacilitycode === row.facilitycode && !['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'].includes(x.parcelstatus)) || state.trips.some(t => (!['ARRIVED', 'CANCELLED'].includes(t.tripstatus) || t.tripstatus === 'ARRIVED' && t.parcels.some(x => ['ASSIGNED', 'LOADED'].includes(x.parceltripstatus))) && state.routes.some(r => r.routecode === t.routecode && [r.sourcefacilitycode, r.destinationfacilitycode].includes(row.facilitycode))))) throw new Error('Kho còn kiện hoặc chuyến chưa kiểm nhận xong; chưa thể ngừng hoạt động.');
    save(state.facilities, 'facilitycode', row);
  } else if (action === 'saveRoute') {
    const old = state.routes.find(r => r.routecode === p.routecode);
    if (old) requireFacility(user, old.sourcefacilitycode);
    requireFacility(user, p.sourcefacilitycode);
    row = { routecode: text(p.routecode, 'mã tuyến'), sourcefacilitycode: text(p.sourcefacilitycode, 'kho đi'), destinationfacilitycode: text(p.destinationfacilitycode, 'kho đến'), distance: positive(p.distance, 'Quãng đường'), estimatedtraveltime: positive(p.estimatedtraveltime, 'Thời gian dự kiến'), routestatus: choice(p.routestatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái tuyến') };
    if (row.sourcefacilitycode === row.destinationfacilitycode) throw new Error('Kho đi và kho đến phải khác nhau.');
    for (const code of [row.sourcefacilitycode, row.destinationfacilitycode]) if (!active(get(state.facilities, 'facilitycode', code))) throw new Error('Kho của tuyến phải hoạt động.');
    if (old && state.trips.some(t => t.routecode === row.routecode) && (old.sourcefacilitycode !== row.sourcefacilitycode || old.destinationfacilitycode !== row.destinationfacilitycode)) throw new Error('Tuyến đã có lịch sử chuyến; cần tạo tuyến mới khi thay đổi kho đi hoặc kho đến.');
    if (old && row.routestatus === 'INACTIVE' && state.trips.some(t => t.routecode === row.routecode && (!['ARRIVED', 'CANCELLED'].includes(t.tripstatus) || t.parcels.some(x => ['ASSIGNED', 'LOADED'].includes(x.parceltripstatus))))) throw new Error('Tuyến còn chuyến chưa hoàn tất; không thể ngừng hoạt động.');
    save(state.routes, 'routecode', row);
  } else if (action === 'saveVehicle') {
    row = { vehiclecode: text(p.vehiclecode, 'mã phương tiện'), vehicletype: text(p.vehicletype, 'loại phương tiện'), payloadcapacity: positive(p.payloadcapacity, 'Tải trọng'), volumecapacity: positive(p.volumecapacity, 'Thể tích'), vehiclestatus: choice(p.vehiclestatus, ['AVAILABLE', 'MAINTENANCE', 'INACTIVE'], 'Trạng thái xe') };
    if (state.trips.some(t => t.vehiclecode === row.vehiclecode && (['PLANNED', 'READY', 'DEPARTED'].includes(t.tripstatus) || t.tripstatus === 'ARRIVED' && t.parcels.some(x => ['ASSIGNED', 'LOADED'].includes(x.parceltripstatus))))) throw new Error('Phương tiện còn chuyến chưa hoàn tất; chưa thể sửa tải trọng hoặc trạng thái.');
    save(state.vehicles, 'vehiclecode', row);
  } else {
    state.serviceAreas ||= [];
    const old = state.serviceAreas.find(a => a.serviceareacode === p.serviceareacode);
    if (old) requireFacility(user, old.facilitycode);
    requireFacility(user, p.facilitycode);
    row = { serviceareacode: text(p.serviceareacode, 'mã vùng'), facilitycode: text(p.facilitycode, 'kho phụ trách'), provincecode: text(p.provincecode, 'tỉnh'), districtcode: text(p.districtcode, 'quận/huyện'), serviceareatype: choice(p.serviceareatype, ['PICKUP', 'DELIVERY', 'BOTH'], 'Loại vùng'), serviceareastatus: choice(p.serviceareastatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái vùng') };
    if (!active(get(state.facilities, 'facilitycode', row.facilitycode))) throw new Error('Kho phụ trách phải hoạt động.');
    if (row.serviceareastatus === 'ACTIVE' && row.serviceareatype !== 'PICKUP' && state.serviceAreas.some(a => a.serviceareacode !== row.serviceareacode && a.serviceareastatus === 'ACTIVE' && a.serviceareatype !== 'PICKUP' && a.provincecode === row.provincecode && a.districtcode === row.districtcode && a.facilitycode !== row.facilitycode)) throw new Error('Vùng giao đã có kho phụ trách khác; không tạo vùng giao chồng lấn.');
    save(state.serviceAreas, 'serviceareacode', row);
  }
  state.audit.push({ action, usercode: user.usercode, at: new Date().toISOString(), entity: row.routecode || row.serviceareacode || row.vehiclecode || row.facilitycode });
  return { message: 'Đã lưu danh mục kho và vận tải.' };
}
