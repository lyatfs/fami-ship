/**
 * @fileoverview Return handover and return request cancellation control
 * for the FAMI Ship warehouse & transport subsystem (`BR-KH-11`..`BR-KH-14`).
 */

const HANDOVER_CONFIRM_STATUSES = new Set(['CONFIRMED', 'REJECTED']);
const CANCELLABLE_RETURN_STATUSES = new Set(['REQUESTED', 'APPROVED']);
const VALID_RECIPIENT_TYPES = new Set(['SHOP', 'SENDER']);
const CANCEL_ROLES = ['SHOP', 'DISPATCH', 'MANAGER'];

function hasRole(user, allowedRoles) {
  if (!user || typeof user !== 'object') return false;
  if (typeof user.role === 'string' && allowedRoles.includes(user.role)) return true;
  if (typeof user.rolecode === 'string' && allowedRoles.includes(user.rolecode)) return true;
  if (!Array.isArray(user.roles)) return false;
  return user.roles.some((role) => {
    const code = typeof role === 'string' ? role : role?.rolecode;
    return allowedRoles.includes(code);
  });
}

function hasFacilityAccess(user, facilitycode) {
  if (!user || !facilitycode || !Array.isArray(user.facilities)) return false;
  return user.facilities.some((item) => {
    const code = typeof item === 'string' ? item : item?.facilitycode;
    return code === facilitycode;
  });
}

function assertWarehouseFacilityAccess(user, facilitycode) {
  if (!hasRole(user, ['WAREHOUSE']) || !hasFacilityAccess(user, facilitycode)) {
    throw new Error(`Không có quyền thao tác bàn giao hoàn tại kho ${facilitycode || '(trống)'}.`);
  }
}

function getCollection(state, camelKey, pascalKey) {
  if (Array.isArray(state[camelKey])) return state[camelKey];
  if (Array.isArray(state[pascalKey])) return state[pascalKey];
  state[camelKey] = [];
  return state[camelKey];
}

function findByCode(collection, field, code) {
  return collection.find((item) => item && item[field] === code) || null;
}

function generateCode(prefix, collection, field) {
  let seq = collection.length + 1;
  let candidate = `${prefix}${String(seq).padStart(4, '0')}`;
  const existing = new Set(collection.map((item) => item?.[field]));
  while (existing.has(candidate)) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

function resolveRecipientDetails(state, returnRequest, { recipienttype, recipientname, recipientphone }) {
  const resolvedType = recipienttype || returnRequest.returnrecipienttype || 'SHOP';
  if (!VALID_RECIPIENT_TYPES.has(resolvedType)) {
    throw new Error(`Loại người nhận không hợp lệ: ${resolvedType}.`);
  }

  let resolvedName = typeof recipientname === 'string' ? recipientname.trim() : '';
  let resolvedPhone = typeof recipientphone === 'string' ? recipientphone.trim() : '';

  if (!resolvedName || !resolvedPhone) {
    const shipments = getCollection(state, 'shipments', 'Shipment');
    const shipment = findByCode(shipments, 'shipmentcode', returnRequest.shipmentcode);
    if (shipment) {
      const source = resolvedType === 'SHOP'
        ? findByCode(getCollection(state, 'shops', 'Shop'), 'shopcode', shipment.shopcode)
        : findByCode(getCollection(state, 'senders', 'Sender'), 'sendercode', shipment.sendercode);
      if (source) {
        resolvedName = resolvedName || source.shopname || source.sendername || source.fullname || '';
        resolvedPhone = resolvedPhone || source.phonenumber || source.phone || '';
      }
    }
  }

  return {
    recipienttype: resolvedType,
    recipientname: resolvedName,
    recipientphone: resolvedPhone,
  };
}

function appendTrackingEvent(state, payload) {
  const trackingEvents = getCollection(state, 'trackingEvents', 'TrackingEvent');
  const event = {
    trackingeventcode: generateCode('TE', trackingEvents, 'trackingeventcode'),
    shipmentcode: payload.shipmentcode ?? null,
    parcelcode: payload.parcelcode ?? null,
    performedbyusercode: payload.performedbyusercode ?? null,
    facilitycode: payload.facilitycode ?? null,
    tripcode: null,
    eventscope: 'RETURN',
    eventtype: payload.eventtype,
    previousstatus: payload.previousstatus ?? null,
    newstatus: payload.newstatus ?? null,
    occurredat: payload.occurredat,
    ispublic: Boolean(payload.ispublic),
    note: payload.note ?? null,
  };
  trackingEvents.push(event);
  return event;
}

/**
 * Control class handling return handover creation/confirmation (`BR-KH-12`..`BR-KH-14`)
 * and pre-departure return request cancellation (`BR-KH-11`).
 */
export class ReturnHandoverControl {
  /**
   * Create a `PENDING` `ReturnHandover` for a parcel already at its return facility.
   * Keeps `ReturnRequest` and `Parcel` at `AT_RETURN_FACILITY`.
   *
   * @param {object} state
   * @param {object} user
   * @param {{ returnrequestcode: string, facilitycode: string, recipienttype?: string, recipientname?: string, recipientphone?: string }} params
   * @returns {{ state: object, message: string, returnhandovercode: string, returnHandover: object }}
   */
  createReturnHandover(state, user, {
    returnrequestcode,
    facilitycode,
    recipienttype,
    recipientname,
    recipientphone,
  } = {}) {
    assertWarehouseFacilityAccess(user, facilitycode);

    if (!returnrequestcode || !facilitycode) {
      throw new Error('Thiếu mã yêu cầu hoàn hoặc mã kho bàn giao.');
    }

    const nextState = structuredClone(state);
    const returnRequests = getCollection(nextState, 'returnRequests', 'ReturnRequest');
    const parcels = getCollection(nextState, 'parcels', 'Parcel');
    const returnHandovers = getCollection(nextState, 'returnHandovers', 'ReturnHandover');

    const returnRequest = findByCode(returnRequests, 'returnrequestcode', returnrequestcode);
    if (!returnRequest) {
      throw new Error(`Không tìm thấy yêu cầu hoàn ${returnrequestcode}.`);
    }

    if (returnRequest.returnstatus !== 'AT_RETURN_FACILITY') {
      throw new Error(`Yêu cầu hoàn ${returnrequestcode} chưa ở trạng thái AT_RETURN_FACILITY.`);
    }

    if (returnRequest.returnfacilitycode !== facilitycode) {
      throw new Error(`Kho ${facilitycode} không phải kho nhận hoàn (${returnRequest.returnfacilitycode}) của yêu cầu.`);
    }

    const parcel = findByCode(parcels, 'parcelcode', returnRequest.parcelcode);
    if (!parcel || parcel.parcelstatus !== 'AT_RETURN_FACILITY') {
      throw new Error(`Kiện hàng ${returnRequest.parcelcode} chưa ở trạng thái AT_RETURN_FACILITY.`);
    }

    const hasPending = returnHandovers.some(
      (item) => item.returnrequestcode === returnrequestcode && item.handoverstatus === 'PENDING'
    );
    if (hasPending) {
      throw new Error(`Yêu cầu hoàn ${returnrequestcode} đã có phiếu bàn giao PENDING.`);
    }

    const recipient = resolveRecipientDetails(nextState, returnRequest, {
      recipienttype,
      recipientname,
      recipientphone,
    });

    const returnhandovercode = generateCode('BG', returnHandovers, 'returnhandovercode');
    const returnHandover = {
      returnhandovercode,
      returnrequestcode,
      facilitycode,
      handedoverbyusercode: user.usercode ?? null,
      recipienttype: recipient.recipienttype,
      recipientname: recipient.recipientname,
      recipientphone: recipient.recipientphone,
      receivedbyname: null,
      receivedbyphone: null,
      handedoverat: null,
      handoverproof: null,
      handoverstatus: 'PENDING',
    };

    returnHandovers.push(returnHandover);

    return {
      state: nextState,
      message: `Đã lập phiếu bàn giao hoàn ${returnhandovercode} ở trạng thái PENDING.`,
      returnhandovercode,
      returnHandover,
    };
  }

  /**
   * Confirm or reject a `PENDING` `ReturnHandover`.
   * Only `CONFIRMED` atomically completes `ReturnRequest` (`COMPLETED`) and `Parcel` (`RETURNED`).
   *
   * @param {object} state
   * @param {object} user
   * @param {{ returnhandovercode: string, handoverstatus: 'CONFIRMED'|'REJECTED', receivedbyname?: string, receivedbyphone?: string, handoverproof?: string }} params
   * @returns {{ state: object, message: string, returnHandover: object, returnRequest: object, parcel: object, trackingEvent: object }}
   */
  confirmReturnHandover(state, user, {
    returnhandovercode,
    handoverstatus,
    receivedbyname,
    receivedbyphone,
    handoverproof,
  } = {}) {
    if (!returnhandovercode || !HANDOVER_CONFIRM_STATUSES.has(handoverstatus)) {
      throw new Error('Mã phiếu bàn giao hoặc trạng thái xác nhận không hợp lệ.');
    }

    const nextState = structuredClone(state);
    const returnHandovers = getCollection(nextState, 'returnHandovers', 'ReturnHandover');
    const returnRequests = getCollection(nextState, 'returnRequests', 'ReturnRequest');
    const parcels = getCollection(nextState, 'parcels', 'Parcel');

    const handover = findByCode(returnHandovers, 'returnhandovercode', returnhandovercode);
    if (!handover) {
      throw new Error(`Không tìm thấy phiếu bàn giao hoàn ${returnhandovercode}.`);
    }

    assertWarehouseFacilityAccess(user, handover.facilitycode);

    if (handover.handoverstatus !== 'PENDING') {
      throw new Error(`Phiếu bàn giao ${returnhandovercode} đã ở trạng thái ${handover.handoverstatus}, không thể sửa.`);
    }

    const returnRequest = findByCode(returnRequests, 'returnrequestcode', handover.returnrequestcode);
    const parcel = returnRequest ? findByCode(parcels, 'parcelcode', returnRequest.parcelcode) : null;
    if (!returnRequest || !parcel) {
      throw new Error(`Không tìm thấy yêu cầu hoàn hoặc kiện hàng liên kết với ${returnhandovercode}.`);
    }

    const nowIso = new Date().toISOString();

    if (handoverstatus === 'CONFIRMED') {
      if (typeof receivedbyname !== 'string' || receivedbyname.trim().length === 0) {
        throw new Error('Xác nhận bàn giao thành công bắt buộc nhập tên người nhận thực tế.');
      }

      const prevParcelStatus = parcel.parcelstatus;
      handover.handoverstatus = 'CONFIRMED';
      handover.receivedbyname = receivedbyname.trim();
      handover.receivedbyphone = receivedbyphone ?? handover.receivedbyphone ?? null;
      handover.handedoverbyusercode = user.usercode ?? null;
      handover.handedoverat = nowIso;
      handover.handoverproof = handoverproof ?? null;

      returnRequest.returnstatus = 'COMPLETED';
      parcel.parcelstatus = 'RETURNED';

      const trackingEvent = appendTrackingEvent(nextState, {
        shipmentcode: parcel.shipmentcode ?? returnRequest.shipmentcode,
        parcelcode: parcel.parcelcode,
        performedbyusercode: user.usercode,
        facilitycode: handover.facilitycode,
        eventtype: 'RETURN_HANDOVER_CONFIRMED',
        previousstatus: prevParcelStatus,
        newstatus: 'RETURNED',
        occurredat: nowIso,
        ispublic: true,
        note: `Bàn giao hoàn ${returnhandovercode} thành công cho ${handover.receivedbyname}.`,
      });

      return {
        state: nextState,
        message: `Đã xác nhận bàn giao hoàn ${returnhandovercode}; yêu cầu ${returnRequest.returnrequestcode} hoàn tất.`,
        returnHandover: handover,
        returnRequest,
        parcel,
        trackingEvent,
      };
    }

    handover.handoverstatus = 'REJECTED';
    handover.handedoverbyusercode = user.usercode ?? handover.handedoverbyusercode ?? null;
    handover.handedoverat = nowIso;
    if (typeof receivedbyname === 'string' && receivedbyname.trim().length > 0) {
      handover.receivedbyname = receivedbyname.trim();
    }
    if (receivedbyphone !== undefined) handover.receivedbyphone = receivedbyphone;
    if (handoverproof !== undefined) handover.handoverproof = handoverproof;

    const trackingEvent = appendTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode ?? returnRequest.shipmentcode,
      parcelcode: parcel.parcelcode,
      performedbyusercode: user.usercode,
      facilitycode: handover.facilitycode,
      eventtype: 'RETURN_HANDOVER_REJECTED',
      previousstatus: parcel.parcelstatus,
      newstatus: parcel.parcelstatus,
      occurredat: nowIso,
      ispublic: false,
      note: `Bàn giao hoàn ${returnhandovercode} bị từ chối; kiện giữ tại AT_RETURN_FACILITY.`,
    });

    return {
      state: nextState,
      message: `Phiếu bàn giao hoàn ${returnhandovercode} chuyển sang REJECTED; kiện giữ tại AT_RETURN_FACILITY.`,
      returnHandover: handover,
      returnRequest,
      parcel,
      trackingEvent,
    };
  }

  /**
   * Cancel a `ReturnRequest` before the return trip departs (`BR-KH-11`).
   * Restores `Parcel` from `RETURN_APPROVED` to `AT_DESTINATION`.
   *
   * @param {object} state
   * @param {object} user
   * @param {{ returnrequestcode: string, reason: string }} params
   * @returns {{ state: object, message: string, returnRequest: object, parcel: object, trackingEvent: object }}
   */
  cancelReturnRequest(state, user, { returnrequestcode, reason } = {}) {
    if (!hasRole(user, CANCEL_ROLES)) {
      throw new Error('Chỉ SHOP, DISPATCH hoặc MANAGER mới được hủy yêu cầu hoàn.');
    }

    if (!returnrequestcode || typeof reason !== 'string' || reason.trim().length === 0) {
      throw new Error('Thiếu mã yêu cầu hoàn hoặc lý do hủy.');
    }

    const nextState = structuredClone(state);
    const returnRequests = getCollection(nextState, 'returnRequests', 'ReturnRequest');
    const parcels = getCollection(nextState, 'parcels', 'Parcel');

    const returnRequest = findByCode(returnRequests, 'returnrequestcode', returnrequestcode);
    if (!returnRequest) {
      throw new Error(`Không tìm thấy yêu cầu hoàn ${returnrequestcode}.`);
    }

    const parcel = findByCode(parcels, 'parcelcode', returnRequest.parcelcode);
    if (!parcel) {
      throw new Error(`Không tìm thấy kiện hàng ${returnRequest.parcelcode}.`);
    }

    if (!CANCELLABLE_RETURN_STATUSES.has(returnRequest.returnstatus) || parcel.parcelstatus === 'RETURN_IN_TRANSIT') {
      throw new Error('Chỉ được hủy yêu cầu hoàn trước khi chuyến hoàn xuất phát.');
    }

    const prevReturnStatus = returnRequest.returnstatus;
    const prevParcelStatus = parcel.parcelstatus;
    const trimmedReason = reason.trim();
    const nowIso = new Date().toISOString();

    returnRequest.returnstatus = 'CANCELLED';
    returnRequest.cancelreason = trimmedReason;

    if (parcel.parcelstatus === 'RETURN_APPROVED') {
      parcel.parcelstatus = 'AT_DESTINATION';
    }

    const trackingEvent = appendTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode ?? returnRequest.shipmentcode,
      parcelcode: parcel.parcelcode,
      performedbyusercode: user.usercode,
      facilitycode: parcel.currentfacilitycode ?? returnRequest.returnfacilitycode ?? null,
      eventtype: 'RETURN_REQUEST_CANCELLED',
      previousstatus: prevParcelStatus,
      newstatus: parcel.parcelstatus,
      occurredat: nowIso,
      ispublic: true,
      note: `Hủy yêu cầu hoàn ${returnrequestcode} (${prevReturnStatus} -> CANCELLED): ${trimmedReason}`,
    });

    return {
      state: nextState,
      message: `Đã hủy yêu cầu hoàn ${returnrequestcode}.`,
      returnRequest,
      parcel,
      trackingEvent,
    };
  }
}

export const returnHandoverControl = new ReturnHandoverControl();
