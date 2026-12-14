import { now } from './format.js';
import { inScope } from './access.js';
import { blockingIncident } from './deliveryRules.js';

export const find = (rows, key, value, what = 'Bản ghi') => {
  const row = rows.find((x) => x[key] === value);
  if (!row) throw new Error(`${what} không tồn tại hoặc ngoài phạm vi.`);
  return row;
};

export const requireRole = (user, roles) => {
  if (!roles.includes(user.role)) throw new Error('Bạn không có quyền thực hiện thao tác này.');
};

export const requireScope = (state, user, parcel) => {
  if (!inScope(state, user, parcel))
    throw new Error('Dữ liệu nằm ngoài phạm vi được phân công.');
};

export const requireActive = (state, parcel) => {
  if (blockingIncident(state, parcel.parcelcode))
    throw new Error('Kiện đang có sự cố chặn luồng. Hãy xử lý sự cố trước.');
};

export const positive = (v, name, zero = false) => {
  const n = Number(v);
  if (!Number.isFinite(n) || (zero ? n < 0 : n <= 0))
    throw new Error(`${name} phải là số ${zero ? 'không âm' : 'lớn hơn 0'}.`);
  return n;
};

export function code(rows, key, prefix) {
  const values = rows.map((row) => String(row[key]));
  const family = prefix.replace(/\d+$/, '');
  const matching = new Set(values.filter((value) => value.startsWith(prefix)));
  let serial =
    values.reduce((highest, value) => {
      if (!value.startsWith(family)) return highest;
      const suffix = value.slice(family.length);
      if (!/^\d+$/.test(suffix)) return highest;
      return Math.max(highest, Number(suffix.slice(-3)));
    }, 0) + 1;

  while (matching.has(prefix + String(serial).padStart(3, '0'))) serial += 1;
  return prefix + String(serial).padStart(3, '0');
}

export function event(state, parcel, status, user, note, ispublic = true, extra = {}) {
  const previousstatus = parcel.parcelstatus;
  parcel.parcelstatus = status;
  state.tracking.push({
    trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'),
    shipmentcode: parcel.shipmentcode,
    parcelcode: parcel.parcelcode,
    eventtype: extra.eventtype || status,
    previousstatus,
    newstatus: status,
    occurredat: now(),
    performedbyusercode: user.usercode,
    facilitycode: parcel.currentfacilitycode,
    tripcode: extra.tripcode || null,
    ispublic,
    note,
  });
  return state.tracking.at(-1).trackingeventcode;
}
