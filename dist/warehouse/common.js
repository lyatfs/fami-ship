export function get(rows, key, value) {
  const row = (rows || []).find(x => x[key] === value);
  if (!row) throw new Error('Bản ghi không tồn tại hoặc ngoài phạm vi.');
  return row;
}

export function requireRole(user, roles) {
  if (!user || user.accountstatus !== 'ACTIVE' || !roles.includes(user.role)) throw new Error('Bạn không có quyền thực hiện thao tác này.');
}

export function requireFacility(user, facilitycode) {
  if (!facilitycode || !user.facilities?.includes(facilitycode)) throw new Error('Kho ngoài phạm vi được phân công.');
}

export function requireActive(state, parcel) {
  if ((state.incidents || []).some(i => i.parcelcode === parcel.parcelcode && i.blocksflow && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus))) throw new Error('Kiện đang có sự cố chặn luồng. Hãy xử lý sự cố trước.');
  if (parcel.parcelcondition === 'DAMAGED' && !(state.incidents || []).some(i => i.parcelcode === parcel.parcelcode && ['DAMAGED', 'Hư hỏng'].includes(i.incidenttype) && ['RESOLVED', 'CLOSED'].includes(i.incidentstatus) && String(i.resolution || '').trim())) throw new Error('Kiện hư hỏng cần có kết quả xử lý sự cố trước khi đi tiếp.');
}

export function nextCode(rows, key, prefix) {
  const codes = new Set(rows.map(row => row[key]));
  // Date-prefixed shipment/parcel codes share the sequence across creation dates.
  const dated = /^(VD|K)\d{8}$/.exec(prefix);
  const pattern = dated ? new RegExp(`^${dated[1]}\\d{8}(\\d+)$`) : null;
  let n = rows.reduce((max, row) => {
    const value = String(row[key] || '');
    const suffix = pattern ? value.match(pattern)?.[1] : value.startsWith(prefix) ? value.slice(prefix.length) : '';
    return Math.max(max, /^\d+$/.test(suffix || '') ? Number(suffix) : 0);
  }, 0) + 1;
  while (codes.has(prefix + String(n).padStart(3, '0'))) n++;
  return prefix + String(n).padStart(3, '0');
}

export function recordEvent(state, parcel, status, user, note, extra = {}) {
  const at = new Date().toISOString();
  const previousstatus = parcel?.parcelstatus ?? null;
  if (parcel) parcel.parcelstatus = status;
  state.tracking ||= [];
  state.audit ||= [];
  state.tracking.push({ trackingeventcode: nextCode(state.tracking, 'trackingeventcode', 'TE'), shipmentcode: parcel?.shipmentcode ?? null, parcelcode: parcel?.parcelcode ?? null, eventscope: parcel ? 'PARCEL' : 'TRIP', eventtype: extra.eventtype || status, previousstatus, newstatus: status, occurredat: at, performedbyusercode: user.usercode, facilitycode: extra.facilitycode ?? parcel?.currentfacilitycode ?? null, tripcode: extra.tripcode || null, ispublic: extra.ispublic ?? (!!parcel && status !== previousstatus), note });
  state.audit.push({ action: extra.eventtype || status, usercode: user.usercode, at, entity: extra.tripcode || parcel?.parcelcode || '', facilitycode: extra.facilitycode ?? parcel?.currentfacilitycode ?? null, note });
}

export function hasValidReceipt(state, parcelcode, facilitycode) {
  return (state.receipts || []).some(r => r.parcelcode === parcelcode && r.facilitycode === facilitycode && r.receivedat && ['MATCHED', 'DAMAGED'].includes(r.reconciliationresult));
}
