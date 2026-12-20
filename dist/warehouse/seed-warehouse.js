/**
 * Master data and non-breaking state enrichment for the Warehouse, Sorting &
 * Inter-province Transport module (matching Report/erd_bang.tex and Nhiem_vu.md B.3).
 */

/**
 * Default Facility attributes keyed by `facilitycode`.
 * @type {Record<string, { facilitytype: 'HUB' | 'BRANCH', districtcode: string, address: string, operatingstatus: 'ACTIVE' }>}
 */
export const FACILITY_DEFAULTS = {
  HN01: {
    facilitytype: 'HUB',
    districtcode: 'BD',
    address: 'Số 12 Kim Mã, Ba Đình, Hà Nội',
    operatingstatus: 'ACTIVE',
  },
  DN01: {
    facilitytype: 'HUB',
    districtcode: 'HC',
    address: 'Số 45 Nguyễn Văn Linh, Hải Châu, Đà Nẵng',
    operatingstatus: 'ACTIVE',
  },
  HCM01: {
    facilitytype: 'HUB',
    districtcode: 'Q1',
    address: 'Số 88 Lê Lợi, Quận 1, TP. Hồ Chí Minh',
    operatingstatus: 'ACTIVE',
  },
  CT01: {
    facilitytype: 'BRANCH',
    districtcode: 'NK',
    address: 'Số 25 Hòa Bình, Ninh Kiều, Cần Thơ',
    operatingstatus: 'ACTIVE',
  },
};

/**
 * Seed ServiceArea records mapping `(provincecode, districtcode)` to `facilitycode`.
 * @type {Array<{
 *   serviceareacode: string,
 *   facilitycode: string,
 *   provincecode: string,
 *   provincename: string,
 *   districtcode: string,
 *   districtname: string,
 *   serviceareatype: 'PICKUP' | 'DELIVERY' | 'BOTH',
 *   serviceareastatus: 'ACTIVE' | 'INACTIVE'
 * }>}
 */
export const SERVICE_AREAS = [
  {
    serviceareacode: 'SA001',
    facilitycode: 'HN01',
    provincecode: 'HN',
    provincename: 'Hà Nội',
    districtcode: 'BD',
    districtname: 'Ba Đình',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA002',
    facilitycode: 'HN01',
    provincecode: 'HN',
    provincename: 'Hà Nội',
    districtcode: 'CG',
    districtname: 'Cầu Giấy',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA003',
    facilitycode: 'DN01',
    provincecode: 'DN',
    provincename: 'Đà Nẵng',
    districtcode: 'HC',
    districtname: 'Hải Châu',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA004',
    facilitycode: 'DN01',
    provincecode: 'DN',
    provincename: 'Đà Nẵng',
    districtcode: 'TK',
    districtname: 'Thanh Khê',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA005',
    facilitycode: 'HCM01',
    provincecode: 'HCM',
    provincename: 'TP. Hồ Chí Minh',
    districtcode: 'Q1',
    districtname: 'Quận 1',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA006',
    facilitycode: 'HCM01',
    provincecode: 'HCM',
    provincename: 'TP. Hồ Chí Minh',
    districtcode: 'BT',
    districtname: 'Bình Thạnh',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA007',
    facilitycode: 'CT01',
    provincecode: 'CT',
    provincename: 'Cần Thơ',
    districtcode: 'NK',
    districtname: 'Ninh Kiều',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
  {
    serviceareacode: 'SA008',
    facilitycode: 'CT01',
    provincecode: 'CT',
    provincename: 'Cần Thơ',
    districtcode: 'CR',
    districtname: 'Cái Răng',
    serviceareatype: 'BOTH',
    serviceareastatus: 'ACTIVE',
  },
];

/**
 * Default Route attributes keyed by `routecode`.
 * Distances are in km and estimated travel times are in hours.
 * @type {Record<string, { distance: number, estimatedtraveltime: number, routestatus: 'ACTIVE' }>}
 */
export const ROUTE_DEFAULTS = {
  RT001: { distance: 760, estimatedtraveltime: 14, routestatus: 'ACTIVE' },
  RT002: { distance: 960, estimatedtraveltime: 18, routestatus: 'ACTIVE' },
  RT003: { distance: 170, estimatedtraveltime: 3.5, routestatus: 'ACTIVE' },
  RT004: { distance: 1720, estimatedtraveltime: 32, routestatus: 'ACTIVE' },
  RT005: { distance: 1720, estimatedtraveltime: 32, routestatus: 'ACTIVE' },
};

function enrichFacilities(facilities) {
  if (!Array.isArray(facilities)) return;
  for (const facility of facilities) {
    const defaults = FACILITY_DEFAULTS[facility.facilitycode];
    if (!defaults) continue;
    if (!facility.facilitytype) facility.facilitytype = defaults.facilitytype;
    if (!facility.districtcode) facility.districtcode = defaults.districtcode;
    if (!facility.address) facility.address = defaults.address;
    if (!facility.operatingstatus) facility.operatingstatus = defaults.operatingstatus;
  }
}

function enrichRoutes(routes) {
  if (!Array.isArray(routes)) return;
  for (const route of routes) {
    const defaults = ROUTE_DEFAULTS[route.routecode];
    if (!defaults) continue;
    if (route.distance == null) route.distance = defaults.distance;
    if (route.estimatedtraveltime == null) route.estimatedtraveltime = defaults.estimatedtraveltime;
    if (!route.routestatus) route.routestatus = defaults.routestatus;
  }
}

function enrichParcels(parcels) {
  if (!Array.isArray(parcels)) return;
  for (const parcel of parcels) {
    const hasActualWeight = parcel.actualweight != null;
    if (parcel.actuallength === undefined) {
      parcel.actuallength = hasActualWeight ? (parcel.length ?? null) : null;
    }
    if (parcel.actualwidth === undefined) {
      parcel.actualwidth = hasActualWeight ? (parcel.width ?? null) : null;
    }
    if (parcel.actualheight === undefined) {
      parcel.actualheight = hasActualWeight ? (parcel.height ?? null) : null;
    }
  }
}

/**
 * Idempotently enriches a FAMI Ship state object (from `createSeed()` or `localStorage`)
 * with warehouse master data and parcel actual-dimension fields without breaking
 * existing core or dashboard assertions.
 *
 * @template {Record<string, any>} T
 * @param {T} state
 * @returns {T}
 */
export function enrichWarehouseState(state) {
  if (!state || typeof state !== 'object') return state;

  // Clone seed records so caller mutations do not leak back into SERVICE_AREAS.
  if (!Array.isArray(state.serviceAreas) || state.serviceAreas.length === 0) {
    state.serviceAreas = SERVICE_AREAS.map(area => ({ ...area }));
  }

  enrichFacilities(state.facilities);
  enrichRoutes(state.routes);
  enrichParcels(state.parcels);

  return state;
}
