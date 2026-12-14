import { WarehouseReceiptEntity } from './entities.js';
import {
  LegacyStateAdapter,
  TrackingEventSubject,
  TrackingTimelineObserver,
  AuditLogObserver,
} from './patterns.js';

const VALID_RECONCILIATION_RESULTS = new Set([
  'MATCHED',
  'DAMAGED',
  'MISSING',
  'EXTRA',
  'WRONG_CODE',
  'WRONG_FACILITY',
  'PENDING_REVIEW',
]);

const HELD_AT_FACILITY_STATUSES = new Set([
  'AT_SOURCE_FACILITY',
  'AT_TRANSIT_FACILITY',
  'AT_DESTINATION',
]);

const RESOLVED_INCIDENT_STATUSES = new Set(['RESOLVED', 'CLOSED']);

/**
 * Generates a unique code with the given prefix that does not collide with existing records.
 * @param {string} prefix
 * @param {Array<Object>} records
 * @param {string} keyField
 * @returns {string}
 */
function nextCode(prefix, records, keyField) {
  const existing = new Set((records || []).map((item) => item[keyField]));
  let seq = (records || []).length + 1;
  let candidate = `${prefix}-${String(seq).padStart(4, '0')}`;
  while (existing.has(candidate)) {
    seq += 1;
    candidate = `${prefix}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

/**
 * Ensures all expected collection arrays exist on a cloned state object.
 * @param {Object} state
 * @returns {Object}
 */
function ensureCollections(state) {
  state.parcels ??= [];
  state.pickupTasks ??= [];
  state.pickupTaskParcels ??= [];
  state.trips ??= [];
  state.tripParcels ??= [];
  state.routes ??= [];
  state.warehouseReceipts ??= [];
  state.incidents ??= [];
  state.trackingEvents ??= [];
  state.returnRequests ??= [];
  return state;
}

/**
 * Extracts normalized role names from a user object.
 * @param {Object} user
 * @returns {string[]}
 */
function getUserRoles(user) {
  if (!user) return [];
  if (Array.isArray(user.roles)) return user.roles;
  if (typeof user.role === 'string') return [user.role];
  return [];
}

/**
 * Validates that optional measurement fields are positive numbers when provided.
 * @param {Object} payload
 */
function validateMeasurements(payload) {
  const fields = ['actualweight', 'actuallength', 'actualwidth', 'actualheight'];
  for (const field of fields) {
    const value = payload[field];
    if (value !== undefined && value !== null) {
      if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) {
        throw new Error(`Số đo ${field} phải là số dương hợp lệ.`);
      }
    }
  }
}

/**
 * Resolves the source object and validates XOR constraint (pickuptaskcode XOR tripcode).
 * @param {string|null|undefined} pickuptaskcode
 * @param {string|null|undefined} tripcode
 * @returns {{ type: 'PICKUP', pickuptaskcode: string } | { type: 'TRIP', tripcode: string }}
 */
function resolveExclusiveSource(pickuptaskcode, tripcode) {
  const hasPickup = Boolean(pickuptaskcode);
  const hasTrip = Boolean(tripcode);
  if (hasPickup === hasTrip) {
    throw new Error('Phải cung cấp đúng một nguồn tiếp nhận: pickuptaskcode hoặc tripcode (BR-KH-01).');
  }
  return hasPickup
    ? { type: 'PICKUP', pickuptaskcode }
    : { type: 'TRIP', tripcode };
}

/**
 * Checks whether a receipt matches the given receiving source.
 * @param {Object} receipt
 * @param {string|null|undefined} pickuptaskcode
 * @param {string|null|undefined} tripcode
 * @returns {boolean}
 */
function matchesSource(receipt, pickuptaskcode, tripcode) {
  if (pickuptaskcode) return receipt.pickuptaskcode === pickuptaskcode;
  if (tripcode) return receipt.tripcode === tripcode;
  return !receipt.pickuptaskcode && !receipt.tripcode;
}

/**
 * Control class for warehouse receiving, reconciliation, discrepancy review, and release of held parcels.
 * Implements contracts from Report/interface.tex, Report/quytac.tex (BR-KH-01..04, BR-KH-13, BR-KH-14),
 * and Report/hinh/CD_Tiep_nhan.tex.
 */
export class ReceivingControl {
  /**
   * @param {Object} [options]
   * @param {TrackingEventSubject} [options.eventSubject]
   */
  constructor(options = {}) {
    this.eventSubject = options.eventSubject || new TrackingEventSubject();
    if (!options.eventSubject) {
      this._attachObserver(new TrackingTimelineObserver());
      this._attachObserver(new AuditLogObserver());
    }
  }

  /**
   * Attaches an observer to the TrackingEventSubject regardless of attach/subscribe naming.
   * @param {Object} observer
   */
  _attachObserver(observer) {
    if (typeof this.eventSubject.attach === 'function') {
      this.eventSubject.attach(observer);
    } else if (typeof this.eventSubject.subscribe === 'function') {
      this.eventSubject.subscribe(observer);
    }
  }

  /**
   * Notifies observers of a tracking or audit event without failing if subject API differs.
   * @param {Object} eventPayload
   */
  _notifyObservers(eventPayload) {
    if (typeof this.eventSubject.notify === 'function') {
      this.eventSubject.notify(eventPayload);
    } else if (typeof this.eventSubject.publish === 'function') {
      this.eventSubject.publish(eventPayload);
    }
  }

  /**
   * Validates user role and facility scope (BR-KH-13).
   * @param {Object} user
   * @param {string} facilitycode
   * @param {string[]} [allowedRoles=['WAREHOUSE']]
   * @returns {boolean}
   */
  checkAccess(user, facilitycode, allowedRoles = ['WAREHOUSE']) {
    if (!user) {
      throw new Error('Thiếu thông tin người thực hiện (BR-KH-13).');
    }
    if (user.accountstatus && user.accountstatus !== 'ACTIVE') {
      throw new Error('Tài khoản người dùng không ở trạng thái hoạt động (BR-KH-13).');
    }

    const roles = getUserRoles(user);
    const hasAllowedRole = allowedRoles.some((role) => roles.includes(role));
    if (!hasAllowedRole) {
      throw new Error(`Người dùng không có quyền phù hợp (${allowedRoles.join('/')}) (BR-KH-13).`);
    }

    if (!facilitycode) {
      throw new Error('Thiếu mã kho thực hiện thao tác (facilitycode).');
    }

    // MANAGER may resolve discrepancy reviews across facilities unless explicitly restricted;
    // WAREHOUSE staff must always be assigned to the target facility via UserFacility.
    const isManager = roles.includes('MANAGER') && allowedRoles.includes('MANAGER');
    if (!isManager) {
      const facilities = Array.isArray(user.facilities) ? user.facilities : [];
      if (!facilities.includes(facilitycode)) {
        throw new Error(`Người dùng không được phân công thao tác tại kho ${facilitycode} (BR-KH-13).`);
      }
    }

    return true;
  }

  /**
   * Validates the receiving manifest for a pickup task or an arrived trip (BR-KH-01).
   * Read-only: does not mutate state.
   * @param {Object} rawState
   * @param {Object} user
   * @param {{ facilitycode: string, pickuptaskcode?: string, tripcode?: string }} params
   * @returns {{ facilitycode: string, source: Object, expectedParcels: string[], existingReceipts: Array<Object> }}
   */
  validateManifest(rawState, user, { facilitycode, pickuptaskcode, tripcode }) {
    const state = LegacyStateAdapter.adapt ? LegacyStateAdapter.adapt(rawState) : rawState;
    this.checkAccess(user, facilitycode, ['WAREHOUSE']);
    const source = resolveExclusiveSource(pickuptaskcode, tripcode);

    let expectedParcels = [];

    if (source.type === 'PICKUP') {
      const pickup = (state.pickupTasks || []).find(
        (p) => p.pickuptaskcode === source.pickuptaskcode
      );
      if (!pickup) {
        throw new Error(`Không tìm thấy nhiệm vụ lấy hàng ${source.pickuptaskcode}.`);
      }
      if (pickup.handoverstatus !== 'HANDED_OVER' || pickup.sourcefacilitycode !== facilitycode) {
        throw new Error(
          `Nhiệm vụ lấy hàng ${source.pickuptaskcode} chưa bàn giao hoặc không thuộc kho ${facilitycode} (BR-KH-01).`
        );
      }

      expectedParcels = (state.pickupTaskParcels || [])
        .filter(
          (link) =>
            link.pickuptaskcode === source.pickuptaskcode &&
            (!link.pickupresult || link.pickupresult === 'SUCCESS')
        )
        .map((link) => link.parcelcode);
    } else {
      const trip = (state.trips || []).find((t) => t.tripcode === source.tripcode);
      if (!trip) {
        throw new Error(`Không tìm thấy chuyến ${source.tripcode}.`);
      }
      const route = (state.routes || []).find((r) => r.routecode === trip.routecode);
      if (!route) {
        throw new Error(`Không tìm thấy tuyến ${trip.routecode} của chuyến ${source.tripcode}.`);
      }
      if (trip.tripstatus !== 'ARRIVED' || route.destinationfacilitycode !== facilitycode) {
        throw new Error(
          `Chuyến ${source.tripcode} chưa xác nhận đến hoặc không có kho đến là ${facilitycode} (BR-KH-01).`
        );
      }

      expectedParcels = (state.tripParcels || [])
        .filter(
          (tp) => tp.tripcode === source.tripcode && tp.parceltripstatus !== 'REMOVED'
        )
        .map((tp) => tp.parcelcode);
    }

    const existingReceipts = (state.warehouseReceipts || []).filter(
      (r) => r.facilitycode === facilitycode && matchesSource(r, pickuptaskcode, tripcode)
    );

    return {
      facilitycode,
      source,
      expectedParcels,
      existingReceipts,
    };
  }

  /**
   * Receives and reconciles a parcel at a warehouse (BR-KH-01..04, BR-KH-13, BR-KH-14).
   * @param {Object} rawState
   * @param {Object} user
   * @param {Object} payload
   * @returns {{ state: Object, receipt: Object, message: string }}
   */
  receiveParcel(rawState, user, payload) {
    const {
      facilitycode,
      pickuptaskcode = null,
      tripcode = null,
      parcelcode,
      parcelcondition,
      actualweight,
      actuallength,
      actualwidth,
      actualheight,
      pendingreview = false,
      reconciliationresult,
      discrepancydescription,
    } = payload || {};

    this.checkAccess(user, facilitycode, ['WAREHOUSE']);

    if (!parcelcode) {
      throw new Error('Thiếu mã kiện (parcelcode) để đối chiếu.');
    }

    const hasSource = Boolean(pickuptaskcode || tripcode);
    let manifest = null;

    if (hasSource) {
      manifest = this.validateManifest(rawState, user, {
        facilitycode,
        pickuptaskcode,
        tripcode,
      });
    } else {
      // Return-to-warehouse after DELIVERY_FAILED is the only case allowed without pickup/trip source.
      const candidateParcel = (rawState.parcels || []).find((p) => p.parcelcode === parcelcode);
      if (
        !candidateParcel ||
        candidateParcel.parcelstatus !== 'DELIVERY_FAILED' ||
        candidateParcel.finalfacilitycode !== facilitycode
      ) {
        throw new Error(
          'Thiếu nguồn tiếp nhận hợp lệ (pickuptaskcode hoặc tripcode) (BR-KH-01).'
        );
      }
    }

    const nextState = ensureCollections(structuredClone(rawState));
    const now = new Date().toISOString();
    const parcel = nextState.parcels.find((p) => p.parcelcode === parcelcode);

    // BR-KH-03: Unknown/strange parcelcode must NOT throw and must NOT create a Parcel or Incident.
    if (!parcel) {
      const result = pendingreview
        ? 'PENDING_REVIEW'
        : reconciliationresult || 'EXTRA';
      if (!VALID_RECONCILIATION_RESULTS.has(result)) {
        throw new Error(`Kết quả đối chiếu không hợp lệ: ${result}.`);
      }

      const receipt = this._createReceiptRecord(nextState, {
        facilitycode,
        pickuptaskcode,
        tripcode,
        parcelcode: null,
        confirmedbyusercode: user.usercode,
        receivedat: result === 'PENDING_REVIEW' ? null : now,
        parcelcondition: parcelcondition ?? null,
        reconciliationresult: result,
        discrepancydescription:
          discrepancydescription || `Mã kiện lạ không tồn tại trong hệ thống: ${parcelcode}`,
      });

      nextState.warehouseReceipts.push(receipt);
      this._notifyObservers({
        type: 'STRANGE_PARCEL_RECEIPT',
        facilitycode,
        scannedCode: parcelcode,
        receipt,
        performedbyusercode: user.usercode,
        occurredat: now,
      });

      return {
        state: nextState,
        receipt,
        message: `Đã ghi nhận phiếu sai lệch (${result}) cho mã kiện lạ ${parcelcode}.`,
      };
    }

    // BR-KH-04: Prevent duplicate MATCHED/DAMAGED receipt for the same (parcelcode, source).
    if (hasSource) {
      const duplicate = nextState.warehouseReceipts.find(
        (r) =>
          r.parcelcode === parcelcode &&
          matchesSource(r, pickuptaskcode, tripcode) &&
          (r.reconciliationresult === 'MATCHED' || r.reconciliationresult === 'DAMAGED')
      );
      if (duplicate) {
        throw new Error(
          `Kiện ${parcelcode} đã được xác nhận nhận hợp lệ cho nguồn này (BR-KH-04).`
        );
      }
    }

    // BR-KH-04: Prevent receiving a parcel still held at another facility.
    if (
      HELD_AT_FACILITY_STATUSES.has(parcel.parcelstatus) &&
      parcel.currentfacilitycode &&
      parcel.currentfacilitycode !== facilitycode
    ) {
      throw new Error(
        `Kiện ${parcelcode} đang được giữ tại kho khác (${parcel.currentfacilitycode}) (BR-KH-04).`
      );
    }

    const result = this._determineReconciliationResult({
      parcelcode,
      manifest,
      pendingreview,
      reconciliationresult,
      parcelcondition,
    });

    if (result === 'MISSING') {
      const receipt = this._createReceiptRecord(nextState, {
        facilitycode,
        pickuptaskcode,
        tripcode,
        parcelcode,
        confirmedbyusercode: user.usercode,
        receivedat: null,
        parcelcondition: null,
        reconciliationresult: 'MISSING',
        discrepancydescription:
          discrepancydescription || `Thiếu kiện ${parcelcode} khi đối chiếu tại kho ${facilitycode}.`,
      });
      nextState.warehouseReceipts.push(receipt);

      return {
        state: nextState,
        receipt,
        message: `Đã ghi nhận thiếu kiện ${parcelcode} (chưa cập nhật trạng thái kiện).`,
      };
    }

    if (result !== 'MATCHED' && result !== 'DAMAGED') {
      const receipt = this._createReceiptRecord(nextState, {
        facilitycode,
        pickuptaskcode,
        tripcode,
        parcelcode,
        confirmedbyusercode: user.usercode,
        receivedat: result === 'PENDING_REVIEW' ? null : now,
        parcelcondition: parcelcondition ?? null,
        reconciliationresult: result,
        discrepancydescription:
          discrepancydescription || `Sai lệch đối chiếu (${result}) cho kiện ${parcelcode}.`,
      });
      nextState.warehouseReceipts.push(receipt);

      return {
        state: nextState,
        receipt,
        message: `Đã ghi nhận phiếu ${result} cho kiện ${parcelcode}.`,
      };
    }

    // MATCHED or DAMAGED: validate measurements, update parcel, source, and record receipt/incident/tracking.
    validateMeasurements({ actualweight, actuallength, actualwidth, actualheight });

    const receipt = this._createReceiptRecord(nextState, {
      facilitycode,
      pickuptaskcode,
      tripcode,
      parcelcode,
      confirmedbyusercode: user.usercode,
      receivedat: now,
      parcelcondition: result === 'DAMAGED' ? 'DAMAGED' : parcelcondition || 'NORMAL',
      reconciliationresult: result,
      discrepancydescription:
        result === 'DAMAGED'
          ? discrepancydescription || `Kiện ${parcelcode} hư hỏng khi tiếp nhận tại kho ${facilitycode}.`
          : discrepancydescription ?? null,
    });
    nextState.warehouseReceipts.push(receipt);

    const previousstatus = parcel.parcelstatus;
    this._applyParcelReceiptUpdate(nextState, parcel, {
      facilitycode,
      pickuptaskcode,
      tripcode,
      usercode: user.usercode,
      now,
      result,
      parcelcondition,
      actualweight,
      actuallength,
      actualwidth,
      actualheight,
    });

    if (result === 'DAMAGED') {
      const incident = {
        incidentcode: nextCode('INC', nextState.incidents, 'incidentcode'),
        parcelcode,
        reportedbyusercode: user.usercode,
        resolvedbyusercode: null,
        assignedusercode: null,
        incidenttype: 'Hư hỏng',
        description:
          discrepancydescription || `Kiện ${parcelcode} bị hư hỏng khi tiếp nhận tại kho ${facilitycode}.`,
        reportedat: now,
        incidentstatus: 'OPEN',
        resolvedat: null,
        resolution: null,
        blocksflow: true,
      };
      nextState.incidents.push(incident);
    }

    this._recordTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode,
      parcelcode,
      performedbyusercode: user.usercode,
      facilitycode,
      tripcode,
      eventscope: 'WAREHOUSE',
      eventtype: result === 'DAMAGED' ? 'PARCEL_RECEIVED_DAMAGED' : 'PARCEL_RECEIVED',
      previousstatus,
      newstatus: parcel.parcelstatus,
      occurredat: now,
      ispublic: true,
      note:
        result === 'DAMAGED'
          ? `Tiếp nhận kiện hư hỏng tại kho ${facilitycode} (tạm giữ xử lý sự cố).`
          : `Tiếp nhận kiện tại kho ${facilitycode}.`,
    });

    return {
      state: nextState,
      receipt,
      message:
        result === 'DAMAGED'
          ? `Đã tiếp nhận kiện ${parcelcode} với tình trạng Hư hỏng và tạo sự cố chặn.`
          : `Đã tiếp nhận hợp lệ kiện ${parcelcode} tại kho ${facilitycode}.`,
    };
  }

  /**
   * Closes a receiving session, creating MISSING receipts and non-blocking incidents
   * for expected parcels that were not received. Idempotent if called multiple times.
   * @param {Object} rawState
   * @param {Object} user
   * @param {{ facilitycode: string, pickuptaskcode?: string, tripcode?: string }} params
   * @returns {{ state: Object, missing: string[], message: string }}
   */
  closeReceivingSession(rawState, user, { facilitycode, pickuptaskcode = null, tripcode = null }) {
    const manifest = this.validateManifest(rawState, user, {
      facilitycode,
      pickuptaskcode,
      tripcode,
    });

    const nextState = ensureCollections(structuredClone(rawState));
    const now = new Date().toISOString();

    const accountedCodes = new Set(
      nextState.warehouseReceipts
        .filter(
          (r) =>
            r.facilitycode === facilitycode &&
            matchesSource(r, pickuptaskcode, tripcode) &&
            r.parcelcode &&
            (r.reconciliationresult === 'MATCHED' ||
              r.reconciliationresult === 'DAMAGED' ||
              r.reconciliationresult === 'MISSING')
        )
        .map((r) => r.parcelcode)
    );

    const missing = manifest.expectedParcels.filter((code) => !accountedCodes.has(code));

    for (const parcelcode of missing) {
      const receipt = this._createReceiptRecord(nextState, {
        facilitycode,
        pickuptaskcode,
        tripcode,
        parcelcode,
        confirmedbyusercode: user.usercode,
        receivedat: null,
        parcelcondition: null,
        reconciliationresult: 'MISSING',
        discrepancydescription: `Thiếu kiện ${parcelcode} khi chốt phiên tiếp nhận tại kho ${facilitycode}.`,
      });
      nextState.warehouseReceipts.push(receipt);

      const parcel = nextState.parcels.find((p) => p.parcelcode === parcelcode);
      if (parcel) {
        nextState.incidents.push({
          incidentcode: nextCode('INC', nextState.incidents, 'incidentcode'),
          parcelcode,
          reportedbyusercode: user.usercode,
          resolvedbyusercode: null,
          assignedusercode: null,
          incidenttype: 'Thiếu kiện',
          description: `Thiếu kiện ${parcelcode} khi chốt phiên tiếp nhận tại kho ${facilitycode}.`,
          reportedat: now,
          incidentstatus: 'OPEN',
          resolvedat: null,
          resolution: null,
          blocksflow: false,
        });

        this._recordTrackingEvent(nextState, {
          shipmentcode: parcel.shipmentcode,
          parcelcode,
          performedbyusercode: user.usercode,
          facilitycode,
          tripcode,
          eventscope: 'WAREHOUSE',
          eventtype: 'PARCEL_MISSING',
          previousstatus: parcel.parcelstatus,
          newstatus: parcel.parcelstatus,
          occurredat: now,
          ispublic: false,
          note: `Ghi nhận thiếu kiện ${parcelcode} khi chốt phiên tiếp nhận.`,
        });
      }
    }

    return {
      state: nextState,
      missing,
      message:
        missing.length > 0
          ? `Đã chốt phiên tiếp nhận, ghi nhận ${missing.length} kiện thiếu.`
          : 'Đã chốt phiên tiếp nhận, không có kiện thiếu mới.',
    };
  }

  /**
   * Resolves a PENDING_REVIEW or discrepancy WarehouseReceipt on the same receipt record.
   * @param {Object} rawState
   * @param {Object} user
   * @param {{ warehousereceiptcode: string, reconciliationresult: string, parcelcode?: string, resolution?: string }} params
   * @returns {{ state: Object, receipt: Object, message: string }}
   */
  resolveReceiptReview(
    rawState,
    user,
    { warehousereceiptcode, reconciliationresult, parcelcode, resolution }
  ) {
    if (!warehousereceiptcode) {
      throw new Error('Thiếu mã phiếu tiếp nhận (warehousereceiptcode).');
    }
    if (!VALID_RECONCILIATION_RESULTS.has(reconciliationresult)) {
      throw new Error(`Kết quả đối chiếu không hợp lệ: ${reconciliationresult}.`);
    }

    const nextState = ensureCollections(structuredClone(rawState));
    const receipt = nextState.warehouseReceipts.find(
      (r) => r.warehousereceiptcode === warehousereceiptcode
    );
    if (!receipt) {
      throw new Error(`Không tìm thấy phiếu tiếp nhận ${warehousereceiptcode}.`);
    }

    this.checkAccess(user, receipt.facilitycode, ['WAREHOUSE', 'MANAGER']);

    if (receipt.reconciliationresult === 'MATCHED') {
      throw new Error(`Phiếu ${warehousereceiptcode} đã được kết luận MATCHED trước đó.`);
    }

    const now = new Date().toISOString();
    const targetParcelCode = parcelcode ?? receipt.parcelcode;

    if (reconciliationresult === 'MATCHED' || reconciliationresult === 'DAMAGED') {
      if (!targetParcelCode) {
        throw new Error('Cần cung cấp parcelcode hợp lệ khi kết luận MATCHED hoặc DAMAGED.');
      }

      const parcel = nextState.parcels.find((p) => p.parcelcode === targetParcelCode);
      if (!parcel) {
        throw new Error(`Không tìm thấy kiện ${targetParcelCode} trong hệ thống.`);
      }

      const duplicate = nextState.warehouseReceipts.find(
        (r) =>
          r.warehousereceiptcode !== warehousereceiptcode &&
          r.parcelcode === targetParcelCode &&
          matchesSource(r, receipt.pickuptaskcode, receipt.tripcode) &&
          (r.reconciliationresult === 'MATCHED' || r.reconciliationresult === 'DAMAGED')
      );
      if (duplicate) {
        throw new Error(`Kiện ${targetParcelCode} đã có phiếu nhận hợp lệ cho nguồn này (BR-KH-04).`);
      }

      receipt.parcelcode = targetParcelCode;
      receipt.reconciliationresult = reconciliationresult;
      receipt.receivedat ??= now;
      receipt.parcelcondition =
        reconciliationresult === 'DAMAGED' ? 'DAMAGED' : receipt.parcelcondition || 'NORMAL';
      receipt.discrepancydescription = resolution ?? receipt.discrepancydescription ?? null;

      if (reconciliationresult === 'MATCHED') {
        const previousstatus = parcel.parcelstatus;
        this._applyParcelReceiptUpdate(nextState, parcel, {
          facilitycode: receipt.facilitycode,
          pickuptaskcode: receipt.pickuptaskcode,
          tripcode: receipt.tripcode,
          usercode: user.usercode,
          now,
          result: 'MATCHED',
          parcelcondition: receipt.parcelcondition,
        });

        this._recordTrackingEvent(nextState, {
          shipmentcode: parcel.shipmentcode,
          parcelcode: targetParcelCode,
          performedbyusercode: user.usercode,
          facilitycode: receipt.facilitycode,
          tripcode: receipt.tripcode,
          eventscope: 'WAREHOUSE',
          eventtype: 'RECEIPT_REVIEW_RESOLVED',
          previousstatus,
          newstatus: parcel.parcelstatus,
          occurredat: now,
          ispublic: true,
          note: resolution || `Kết luận phiếu ${warehousereceiptcode} là MATCHED.`,
        });
      }
    } else {
      receipt.parcelcode = targetParcelCode ?? null;
      receipt.reconciliationresult = reconciliationresult;
      receipt.discrepancydescription =
        resolution || receipt.discrepancydescription || `Cập nhật kết luận ${reconciliationresult}.`;
    }

    return {
      state: nextState,
      receipt,
      message: `Đã cập nhật kết luận phiếu ${warehousereceiptcode} thành ${reconciliationresult}.`,
    };
  }

  /**
   * Releases a held parcel at destination or return facility once all blocking incidents are resolved.
   * @param {Object} rawState
   * @param {Object} user
   * @param {{ parcelcode: string, facilitycode: string }} params
   * @returns {{ state: Object, parcel: Object, message: string }}
   */
  releaseHeldParcel(rawState, user, { parcelcode, facilitycode }) {
    this.checkAccess(user, facilitycode, ['WAREHOUSE']);

    if (!parcelcode) {
      throw new Error('Thiếu mã kiện (parcelcode).');
    }

    const nextState = ensureCollections(structuredClone(rawState));
    const parcel = nextState.parcels.find((p) => p.parcelcode === parcelcode);
    if (!parcel) {
      throw new Error(`Không tìm thấy kiện ${parcelcode}.`);
    }

    const hasValidReceipt = nextState.warehouseReceipts.some(
      (r) =>
        r.parcelcode === parcelcode &&
        r.facilitycode === facilitycode &&
        (r.reconciliationresult === 'MATCHED' || r.reconciliationresult === 'DAMAGED')
    );
    if (!hasValidReceipt) {
      throw new Error(`Kiện ${parcelcode} chưa có lần nhận hợp lệ tại kho ${facilitycode}.`);
    }

    const blockingIncident = nextState.incidents.find(
      (inc) =>
        inc.parcelcode === parcelcode &&
        inc.blocksflow === true &&
        !RESOLVED_INCIDENT_STATUSES.has(inc.incidentstatus)
    );
    if (blockingIncident) {
      throw new Error(
        `Kiện ${parcelcode} vẫn còn sự cố chặn (${blockingIncident.incidentcode}) chưa được xử lý.`
      );
    }

    const now = new Date().toISOString();
    const previousstatus = parcel.parcelstatus;

    const activeReturn = nextState.returnRequests.find(
      (ret) =>
        ret.parcelcode === parcelcode &&
        ret.returnfacilitycode === facilitycode &&
        (ret.returnstatus === 'IN_TRANSIT' || ret.returnstatus === 'AT_RETURN_FACILITY')
    );

    if (activeReturn) {
      parcel.parcelstatus = 'AT_RETURN_FACILITY';
      parcel.currentfacilitycode = facilitycode;
      activeReturn.returnstatus = 'AT_RETURN_FACILITY';
    } else if (parcel.finalfacilitycode === facilitycode) {
      parcel.parcelstatus = 'AT_DESTINATION';
      parcel.currentfacilitycode = facilitycode;
    } else {
      throw new Error(
        `Kho ${facilitycode} không phải kho đích hoặc kho nhận hoàn của kiện ${parcelcode}.`
      );
    }

    this._recordTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode,
      parcelcode,
      performedbyusercode: user.usercode,
      facilitycode,
      tripcode: null,
      eventscope: 'WAREHOUSE',
      eventtype: 'PARCEL_RELEASED',
      previousstatus,
      newstatus: parcel.parcelstatus,
      occurredat: now,
      ispublic: true,
      note: `Giải phóng kiện bị giữ tại kho ${facilitycode} sang ${parcel.parcelstatus}.`,
    });

    return {
      state: nextState,
      parcel,
      message: `Đã giải phóng kiện ${parcelcode} sang trạng thái ${parcel.parcelstatus}.`,
    };
  }

  /**
   * Determines the reconciliation result for an existing parcel (BR-KH-02).
   * @param {Object} params
   * @returns {string}
   */
  _determineReconciliationResult({
    parcelcode,
    manifest,
    pendingreview,
    reconciliationresult,
    parcelcondition,
  }) {
    if (pendingreview || reconciliationresult === 'PENDING_REVIEW') {
      return 'PENDING_REVIEW';
    }
    if (reconciliationresult === 'MISSING' || reconciliationresult === 'WRONG_FACILITY') {
      return reconciliationresult;
    }
    if (manifest && !manifest.expectedParcels.includes(parcelcode)) {
      if (reconciliationresult && VALID_RECONCILIATION_RESULTS.has(reconciliationresult)) {
        return reconciliationresult;
      }
      return 'EXTRA';
    }
    if (reconciliationresult === 'DAMAGED' || parcelcondition === 'DAMAGED') {
      return 'DAMAGED';
    }
    const result = reconciliationresult || 'MATCHED';
    if (!VALID_RECONCILIATION_RESULTS.has(result)) {
      throw new Error(`Kết quả đối chiếu không hợp lệ: ${result}.`);
    }
    return result;
  }

  /**
   * Creates a WarehouseReceipt plain object validated via WarehouseReceiptEntity.
   * @param {Object} state
   * @param {Object} data
   * @returns {Object}
   */
  _createReceiptRecord(state, data) {
    const raw = {
      warehousereceiptcode: nextCode('WR', state.warehouseReceipts, 'warehousereceiptcode'),
      parcelcode: data.parcelcode ?? null,
      facilitycode: data.facilitycode,
      pickuptaskcode: data.pickuptaskcode ?? null,
      tripcode: data.tripcode ?? null,
      confirmedbyusercode: data.confirmedbyusercode,
      receivedat: data.receivedat ?? null,
      parcelcondition: data.parcelcondition ?? null,
      reconciliationresult: data.reconciliationresult,
      discrepancydescription: data.discrepancydescription ?? null,
    };

    if (typeof WarehouseReceiptEntity === 'function') {
      const entity = new WarehouseReceiptEntity(raw);
      if (
        (raw.pickuptaskcode || raw.tripcode) &&
        typeof entity.hasExactlyOneSource === 'function' &&
        !entity.hasExactlyOneSource()
      ) {
        throw new Error('Phiếu tiếp nhận phải gắn đúng một nguồn đến (BR-KH-01).');
      }
    }

    return raw;
  }

  /**
   * Applies parcel, pickup/trip, and return status updates for MATCHED/DAMAGED receipts.
   * @param {Object} state
   * @param {Object} parcel
   * @param {Object} ctx
   */
  _applyParcelReceiptUpdate(state, parcel, ctx) {
    const {
      facilitycode,
      pickuptaskcode,
      tripcode,
      usercode,
      now,
      result,
      parcelcondition,
      actualweight,
      actuallength,
      actualwidth,
      actualheight,
    } = ctx;

    parcel.currentfacilitycode = facilitycode;
    if (actualweight !== undefined && actualweight !== null) parcel.actualweight = actualweight;
    if (actuallength !== undefined && actuallength !== null) parcel.actuallength = actuallength;
    if (actualwidth !== undefined && actualwidth !== null) parcel.actualwidth = actualwidth;
    if (actualheight !== undefined && actualheight !== null) parcel.actualheight = actualheight;
    parcel.measuredbyusercode = usercode;
    parcel.measuredat = now;
    parcel.parcelcondition = result === 'DAMAGED' ? 'DAMAGED' : parcelcondition || 'NORMAL';

    if (pickuptaskcode) {
      const pickup = state.pickupTasks.find((p) => p.pickuptaskcode === pickuptaskcode);
      if (pickup) {
        pickup.handoverstatus = 'CONFIRMED';
        pickup.handoverat ??= now;
      }
    } else if (tripcode) {
      const tripParcel = state.tripParcels.find(
        (tp) => tp.tripcode === tripcode && tp.parcelcode === parcel.parcelcode
      );
      if (tripParcel) {
        tripParcel.parceltripstatus = 'UNLOADED';
        tripParcel.unloadingtime = now;
      }
    }

    const activeReturn = state.returnRequests.find(
      (ret) => ret.parcelcode === parcel.parcelcode && ret.returnstatus === 'IN_TRANSIT'
    );

    if (pickuptaskcode) {
      parcel.parcelstatus = 'AT_SOURCE_FACILITY';
    } else if (activeReturn && facilitycode === activeReturn.returnfacilitycode) {
      parcel.parcelstatus = 'AT_RETURN_FACILITY';
      if (result === 'MATCHED') {
        activeReturn.returnstatus = 'AT_RETURN_FACILITY';
      }
    } else if (facilitycode === parcel.finalfacilitycode) {
      parcel.parcelstatus = 'AT_DESTINATION';
    } else {
      parcel.parcelstatus = 'AT_TRANSIT_FACILITY';
    }
  }

  /**
   * Appends a TrackingEvent to state and notifies observers.
   * @param {Object} state
   * @param {Object} eventData
   * @returns {Object}
   */
  _recordTrackingEvent(state, eventData) {
    const event = {
      trackingeventcode: nextCode('TRK', state.trackingEvents, 'trackingeventcode'),
      ...eventData,
    };
    state.trackingEvents.push(event);
    this._notifyObservers({
      type: eventData.eventtype,
      event,
    });
    return event;
  }
}

export const receivingControl = new ReceivingControl();
export default ReceivingControl;
