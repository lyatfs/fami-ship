/**
 * Domain entity and helper classes for the FAMI Ship warehouse & transport module.
 * Field and status names align with NELMS Appendix A (Report/erd_bang.tex)
 * and the warehouse class diagrams (CD_Tiep_nhan, CD_Chuyen_kien, CD_Ban_giao_hoan).
 */

const RECEIVED_PARCEL_STATUSES = new Set([
  'AT_SOURCE_FACILITY',
  'AT_TRANSIT_FACILITY',
  'AT_DESTINATION',
  'AT_RETURN_FACILITY',
  'RETURN_APPROVED',
]);

const TRIP_ELIGIBLE_PARCEL_STATUSES = new Set([
  'AT_SOURCE_FACILITY',
  'AT_TRANSIT_FACILITY',
  'RETURN_APPROVED',
]);

const ACCEPTED_RECEIPT_RESULTS = new Set(['MATCHED', 'DAMAGED']);
const INACTIVE_TRIP_STATUSES = new Set(['ARRIVED', 'CANCELLED']);

function resolveParcel(parcelsMap, parcelcode) {
  if (!parcelsMap || !parcelcode) return null;
  if (parcelsMap instanceof Map) return parcelsMap.get(parcelcode) ?? null;
  if (Array.isArray(parcelsMap)) return parcelsMap.find(p => p?.parcelcode === parcelcode) ?? null;
  return parcelsMap[parcelcode] ?? null;
}

function toTimestamp(value) {
  if (value == null || value === '') return NaN;
  const ts = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ts) ? ts : NaN;
}

/**
 * Wraps a Facility record.
 */
export class FacilityEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /** @returns {boolean} */
  isActive() {
    return this.record.operatingstatus !== 'INACTIVE';
  }
}

/**
 * Wraps a ServiceArea record.
 */
export class ServiceAreaEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * Checks whether this active service area covers the given location and service type.
   * @param {string} provincecode
   * @param {string} districtcode
   * @param {'DELIVERY'|'PICKUP'|'BOTH'} [type='DELIVERY']
   * @returns {boolean}
   */
  matches(provincecode, districtcode, type = 'DELIVERY') {
    if (this.record.serviceareastatus === 'INACTIVE') return false;
    if (this.record.provincecode !== provincecode) return false;
    if (this.record.districtcode && this.record.districtcode !== districtcode) return false;
    return this.record.serviceareatype === 'BOTH' || this.record.serviceareatype === type;
  }
}

/**
 * Wraps a Route record between two distinct facilities.
 */
export class RouteEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /** @returns {boolean} */
  isActive() {
    return (
      this.record.routestatus !== 'INACTIVE' &&
      this.record.sourcefacilitycode !== this.record.destinationfacilitycode
    );
  }
}

/**
 * Wraps a Vehicle record.
 */
export class VehicleEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * Checks whether the vehicle can carry the given weight (kg) and volume (m3).
   * @param {number} weightKg
   * @param {number} [volumeM3=0]
   * @returns {boolean}
   */
  canCarry(weightKg, volumeM3 = 0) {
    const payloadCapacity = Number(this.record.payloadcapacity);
    if (!Number.isFinite(payloadCapacity) || Number(weightKg) > payloadCapacity) return false;
    if (this.record.volumecapacity == null) return true;
    const volumeCapacity = Number(this.record.volumecapacity);
    return Number.isFinite(volumeCapacity) && Number(volumeM3) <= volumeCapacity;
  }
}

/**
 * Wraps a Parcel record and encapsulates physical measurements and facility state.
 */
export class ParcelEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * True when the parcel is currently held at the specified facility.
   * @param {string} facilitycode
   * @returns {boolean}
   */
  isReceivedAt(facilitycode) {
    return (
      Boolean(facilitycode) &&
      this.record.currentfacilitycode === facilitycode &&
      RECEIVED_PARCEL_STATUSES.has(this.record.parcelstatus)
    );
  }

  /**
   * True when the parcel is at `sourcefacilitycode` and eligible to be assigned to a trip.
   * @param {string} sourcefacilitycode
   * @returns {boolean}
   */
  canEnterTrip(sourcefacilitycode) {
    return (
      Boolean(sourcefacilitycode) &&
      this.record.currentfacilitycode === sourcefacilitycode &&
      TRIP_ELIGIBLE_PARCEL_STATUSES.has(this.record.parcelstatus)
    );
  }

  /**
   * Computes volume in cubic meters from actual dimensions when available, else declared dimensions.
   * @returns {number}
   */
  actualVolumeM3() {
    const length = Number(this.record.actuallength || this.record.length || 0);
    const width = Number(this.record.actualwidth || this.record.width || 0);
    const height = Number(this.record.actualheight || this.record.height || 0);
    return (length * width * height) / 1e6;
  }

  /**
   * Returns actual weight if measured, otherwise declared weight.
   * @returns {number}
   */
  effectiveWeight() {
    return Number(this.record.actualweight || this.record.weight || 0);
  }

  /**
   * Records physical arrival at a facility and advances parcelstatus appropriately.
   * Only transitions to AT_DESTINATION when arriving at the designated finalfacilitycode.
   * @param {string} facilitycode
   * @returns {string}
   */
  recordFacilityArrival(facilitycode) {
    this.record.currentfacilitycode = facilitycode;
    if (this.record.parcelstatus === 'RETURN_IN_TRANSIT') {
      this.record.parcelstatus = 'AT_RETURN_FACILITY';
    } else if (this.record.finalfacilitycode && facilitycode === this.record.finalfacilitycode) {
      this.record.parcelstatus = 'AT_DESTINATION';
    } else if (this.record.parcelstatus === 'PICKED_UP') {
      this.record.parcelstatus = 'AT_SOURCE_FACILITY';
    } else {
      this.record.parcelstatus = 'AT_TRANSIT_FACILITY';
    }
    return this.record.parcelstatus;
  }
}

/**
 * Wraps a WarehouseReceipt record.
 */
export class WarehouseReceiptEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * Enforces that a receipt comes from exactly one source:
   * a pickup task, a transport trip, or an explicit return/delivery-failed reclaim.
   * @returns {boolean}
   */
  hasExactlyOneSource() {
    const hasPickup = Boolean(this.record.pickuptaskcode);
    const hasTrip = Boolean(this.record.tripcode);
    const hasReturnReclaim = Boolean(
      this.record.isReturnReclaim ||
      this.record.isreturnreclaim ||
      this.record.returnrequestcode
    );
    return Number(hasPickup) + Number(hasTrip) + Number(hasReturnReclaim) === 1;
  }

  /**
   * Updates reconciliation result and optional discrepancy description.
   * @param {string} result
   * @param {string|null} [description]
   */
  markResult(result, description) {
    this.record.reconciliationresult = result;
    if (description !== undefined) {
      this.record.discrepancydescription = description ?? '';
    }
    if (ACCEPTED_RECEIPT_RESULTS.has(result)) {
      this.record.parcelcondition = result === 'DAMAGED' ? 'DAMAGED' : (this.record.parcelcondition || 'NORMAL');
    }
  }
}

/**
 * Coordinates parcel reconciliation during a warehouse receiving session.
 */
export class ReceivingSession {
  /**
   * @param {object} params
   * @param {string} params.facilitycode
   * @param {object} params.source
   * @param {string[]} [params.expectedCodes=[]]
   * @param {object[]} [params.receipts=[]]
   */
  constructor({ facilitycode, source, expectedCodes = [], receipts = [] } = {}) {
    this.facilitycode = facilitycode;
    this.source = source ?? null;
    this.expectedCodes = Array.isArray(expectedCodes) ? [...expectedCodes] : [];
    this.receipts = Array.isArray(receipts) ? receipts : [];
  }

  /**
   * Validates that the receiving source matches the session facility and is ready for intake.
   * @returns {{ ok: boolean, reason?: string }}
   */
  checkSource() {
    if (!this.facilitycode) {
      return { ok: false, reason: 'Thiếu mã kho tiếp nhận.' };
    }
    if (!this.source) {
      return { ok: false, reason: 'Thiếu thông tin nguồn hàng đến.' };
    }
    const receiptCheck = new WarehouseReceiptEntity(this.source);
    if (!receiptCheck.hasExactlyOneSource()) {
      return { ok: false, reason: 'Phiếu nhận phải có đúng một nguồn đến.' };
    }
    if (this.source.pickuptaskcode) {
      if (this.source.sourcefacilitycode && this.source.sourcefacilitycode !== this.facilitycode) {
        return { ok: false, reason: 'Nhiệm vụ lấy hàng không thuộc kho này.' };
      }
      if (this.source.handoverstatus && !['HANDED_OVER', 'CONFIRMED'].includes(this.source.handoverstatus)) {
        return { ok: false, reason: 'Nhân viên lấy chưa bàn giao hàng cho kho.' };
      }
    }
    if (this.source.tripcode) {
      if (this.source.destinationfacilitycode && this.source.destinationfacilitycode !== this.facilitycode) {
        return { ok: false, reason: 'Chuyến vận tải không có điểm đến tại kho này.' };
      }
      if (this.source.tripstatus && this.source.tripstatus !== 'ARRIVED') {
        return { ok: false, reason: 'Chuyến vận tải chưa xác nhận đến kho.' };
      }
    }
    return { ok: true };
  }

  /**
   * Reconciles a scanned parcel code against expected manifest codes and existing receipts.
   * Unknown codes never auto-create a Parcel; they yield WRONG_CODE.
   * @param {string} parcelcode
   * @param {object|null} knownParcel
   * @returns {{ result: string, parcelcode: string|null, reason?: string, parcel?: object }}
   */
  reconcile(parcelcode, knownParcel) {
    if (!parcelcode) {
      return { result: 'WRONG_CODE', parcelcode: null, reason: 'Mã kiện trống.' };
    }
    if (!knownParcel) {
      return { result: 'WRONG_CODE', parcelcode, reason: 'Mã lạ, không tồn tại trong hệ thống.' };
    }
    const alreadyAccepted = this.receipts.some(
      r => r?.parcelcode === parcelcode && ACCEPTED_RECEIPT_RESULTS.has(r.reconciliationresult)
    );
    if (alreadyAccepted) {
      return { result: 'EXTRA', parcelcode, reason: 'Kiện đã được xác nhận trong phiên này.', parcel: knownParcel };
    }
    if (this.expectedCodes.length > 0 && !this.expectedCodes.includes(parcelcode)) {
      return { result: 'EXTRA', parcelcode, reason: 'Kiện không nằm trong danh sách dự kiến.', parcel: knownParcel };
    }
    const result = knownParcel.parcelcondition === 'DAMAGED' ? 'DAMAGED' : 'MATCHED';
    return { result, parcelcode, parcel: knownParcel };
  }

  /**
   * Returns expected parcel codes that have not yet been accepted in this session.
   * @returns {string[]}
   */
  findMissing() {
    const accepted = new Set(
      this.receipts
        .filter(r => r?.parcelcode && ACCEPTED_RECEIPT_RESULTS.has(r.reconciliationresult))
        .map(r => r.parcelcode)
    );
    return this.expectedCodes.filter(code => !accepted.has(code));
  }
}

/**
 * Wraps a TripParcel association row.
 */
export class TripParcelEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /** @param {string} [at] */
  markLoaded(at) {
    this.record.parceltripstatus = 'LOADED';
    this.record.loadingtime = at || new Date().toISOString();
  }

  /** @param {string} [at] */
  markUnloaded(at) {
    this.record.parceltripstatus = 'UNLOADED';
    this.record.unloadingtime = at || new Date().toISOString();
  }

  markRemoved() {
    this.record.parceltripstatus = 'REMOVED';
  }
}

/**
 * Wraps a Trip record and provides schedule overlap and capacity checks.
 */
export class TripEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /** @returns {boolean} */
  isActive() {
    return !INACTIVE_TRIP_STATUSES.has(this.record.tripstatus);
  }

  /**
   * Checks whether this trip's scheduled interval overlaps another trip's scheduled interval.
   * @param {TripEntity|object} otherTrip
   * @returns {boolean}
   */
  hasOverlap(otherTrip) {
    const other = otherTrip instanceof TripEntity ? otherTrip.record : (otherTrip ?? {});
    const startA = toTimestamp(this.record.scheduleddeparturetime ?? this.record.scheduleddeparture);
    const endA = toTimestamp(this.record.scheduledarrivaltime ?? this.record.scheduledarrival);
    const startB = toTimestamp(other.scheduleddeparturetime ?? other.scheduleddeparture);
    const endB = toTimestamp(other.scheduledarrivaltime ?? other.scheduledarrival);
    if ([startA, endA, startB, endB].some(Number.isNaN)) return false;
    return startA < endB && startB < endA;
  }

  /**
   * Sums effective weights (kg) of all non-removed parcels assigned to this trip.
   * @param {Map<string, object>|Record<string, object>|object[]} parcelsMap
   * @returns {number}
   */
  totalWeight(parcelsMap) {
    const items = Array.isArray(this.record.parcels) ? this.record.parcels : [];
    return items.reduce((sum, tp) => {
      if (tp?.parceltripstatus === 'REMOVED') return sum;
      const parcel = resolveParcel(parcelsMap, tp?.parcelcode);
      return parcel ? sum + new ParcelEntity(parcel).effectiveWeight() : sum;
    }, 0);
  }

  /**
   * Sums volumes (m3) of all non-removed parcels assigned to this trip.
   * @param {Map<string, object>|Record<string, object>|object[]} parcelsMap
   * @returns {number}
   */
  totalVolumeM3(parcelsMap) {
    const items = Array.isArray(this.record.parcels) ? this.record.parcels : [];
    return items.reduce((sum, tp) => {
      if (tp?.parceltripstatus === 'REMOVED') return sum;
      const parcel = resolveParcel(parcelsMap, tp?.parcelcode);
      return parcel ? sum + new ParcelEntity(parcel).actualVolumeM3() : sum;
    }, 0);
  }

  /**
   * Verifies vehicle payload and volume capacity, optionally including an extra parcel.
   * @param {Map<string, object>|Record<string, object>|object[]} parcelsMap
   * @param {VehicleEntity|object} vehicle
   * @param {object|null} [extraParcel=null]
   * @returns {{ ok: boolean, weight: number, volume: number, reason?: string }}
   */
  checkCapacity(parcelsMap, vehicle, extraParcel = null) {
    const extra = extraParcel ? new ParcelEntity(extraParcel) : null;
    const weight = this.totalWeight(parcelsMap) + (extra ? extra.effectiveWeight() : 0);
    const volume = this.totalVolumeM3(parcelsMap) + (extra ? extra.actualVolumeM3() : 0);
    const vehicleEntity = vehicle instanceof VehicleEntity ? vehicle : new VehicleEntity(vehicle);
    const ok = vehicleEntity.canCarry(weight, volume);
    return ok
      ? { ok: true, weight, volume }
      : { ok: false, weight, volume, reason: 'Vượt tải trọng hoặc thể tích phương tiện.' };
  }
}

/**
 * Wraps a ReturnRequest record.
 */
export class ReturnRequestEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * True when the return request is at the return facility and ready for physical handover.
   * @param {string} facilitycode
   * @returns {boolean}
   */
  canHandoverAt(facilitycode) {
    return (
      Boolean(facilitycode) &&
      this.record.returnstatus === 'AT_RETURN_FACILITY' &&
      this.record.returnfacilitycode === facilitycode
    );
  }

  markCompleted() {
    this.record.returnstatus = 'COMPLETED';
  }
}

/**
 * Wraps a ReturnHandover record.
 */
export class ReturnHandoverEntity {
  /** @param {object} [record={}] */
  constructor(record = {}) {
    this.record = record ?? {};
  }

  /**
   * Confirms physical return handover to the shop or sender.
   * @param {string|null} proof
   * @param {string} receivedbyname
   * @param {string} [receivedbyphone='']
   */
  confirm(proof, receivedbyname, receivedbyphone = '') {
    const name = String(receivedbyname ?? '').trim();
    if (!name) {
      throw new Error('Cần tên người nhận bàn giao hoàn.');
    }
    this.record.handoverstatus = 'CONFIRMED';
    this.record.handoverproof = proof ?? '';
    this.record.receivedbyname = name;
    this.record.receivedbyphone = receivedbyphone ?? '';
    this.record.handedoverat = this.record.handedoverat || new Date().toISOString();
  }

  /**
   * Marks the return handover attempt as rejected.
   */
  reject() {
    this.record.handoverstatus = 'REJECTED';
    this.record.handedoverat = this.record.handedoverat || new Date().toISOString();
  }
}
