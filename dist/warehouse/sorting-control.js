import {
  ShortestHopRoutingStrategy,
  LegacyStateAdapter,
  TrackingEventSubject,
  TrackingTimelineObserver,
  AuditLogObserver,
} from './patterns.js';
import {
  ServiceAreaEntity,
  FacilityEntity,
  RouteEntity,
} from './entities.js';

const CLASSIFIABLE_PARCEL_STATUSES = Object.freeze([
  'AT_SOURCE_FACILITY',
  'AT_TRANSIT_FACILITY',
  'AT_DESTINATION',
  'RETURN_APPROVED',
]);

const ACTIVE_RETURN_STATUSES = Object.freeze([
  'APPROVED',
  'IN_TRANSIT',
  'AT_RETURN_FACILITY',
]);

const DELIVERY_SERVICE_AREA_TYPES = Object.freeze(['DELIVERY', 'BOTH']);
const VALID_SERVICE_AREA_TYPES = Object.freeze(['PICKUP', 'DELIVERY', 'BOTH']);
const VALID_ACTIVE_INACTIVE = Object.freeze(['ACTIVE', 'INACTIVE']);

function assertRole(user, allowedRoles, actionName) {
  if (!user) {
    throw new Error(`Unauthorized: user is required for ${actionName}.`);
  }
  const hasSingleRole = typeof user.role === 'string' && allowedRoles.includes(user.role);
  const hasMultiRole = Array.isArray(user.roles) && user.roles.some((r) => allowedRoles.includes(r));
  if (!hasSingleRole && !hasMultiRole) {
    throw new Error(`Forbidden: role is not permitted for ${actionName}.`);
  }
}

function assertFacilityScope(user, facilityCode, actionName) {
  if (!facilityCode || !Array.isArray(user?.facilities) || !user.facilities.includes(facilityCode)) {
    throw new Error(`Forbidden: user lacks scope for facility "${facilityCode ?? ''}" in ${actionName}.`);
  }
}

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Validation error: "${fieldName}" must be a non-empty string.`);
  }
}

function assertPositiveNumber(value, fieldName) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Validation error: "${fieldName}" must be a positive number.`);
  }
}

function ensureStateArrays(state) {
  state.facilities = Array.isArray(state.facilities) ? state.facilities : [];
  state.serviceAreas = Array.isArray(state.serviceAreas) ? state.serviceAreas : [];
  state.routes = Array.isArray(state.routes) ? state.routes : [];
  state.vehicles = Array.isArray(state.vehicles) ? state.vehicles : [];
  state.parcels = Array.isArray(state.parcels) ? state.parcels : [];
  state.shipments = Array.isArray(state.shipments) ? state.shipments : [];
  state.incidents = Array.isArray(state.incidents) ? state.incidents : [];
  state.returnRequests = Array.isArray(state.returnRequests) ? state.returnRequests : [];
  state.trackingEvents = Array.isArray(state.trackingEvents) ? state.trackingEvents : [];
}

function buildEntityObject(EntityClass, payload) {
  if (typeof EntityClass === 'function') {
    const entity = new EntityClass(payload);
    return typeof entity.toJSON === 'function' ? entity.toJSON() : { ...entity };
  }
  return { ...payload };
}

function upsertByKey(collection, keyField, record) {
  const index = collection.findIndex((item) => item[keyField] === record[keyField]);
  if (index >= 0) {
    collection[index] = { ...collection[index], ...record };
    return { record: collection[index], updated: true };
  }
  collection.push(record);
  return { record, updated: false };
}

function hasBlockingIncident(incidents, parcelCode) {
  return incidents.some(
    (inc) =>
      inc.parcelcode === parcelCode &&
      Boolean(inc.blocksflow) &&
      inc.incidentstatus !== 'RESOLVED' &&
      inc.incidentstatus !== 'CLOSED'
  );
}

function findActiveReturnRequest(returnRequests, parcelCode) {
  return returnRequests.find(
    (rr) => rr.parcelcode === parcelCode && ACTIVE_RETURN_STATUSES.includes(rr.returnstatus)
  );
}

function resolveForwardTargetFacility(state, parcel, overrideFacilityCode) {
  const activeFacilityCodes = new Set(
    state.facilities.filter((f) => f.operatingstatus === 'ACTIVE').map((f) => f.facilitycode)
  );

  if (overrideFacilityCode !== undefined && overrideFacilityCode !== null && overrideFacilityCode !== '') {
    if (!activeFacilityCodes.has(overrideFacilityCode)) {
      throw new Error(`Invalid override finalfacilitycode "${overrideFacilityCode}": facility not found or inactive.`);
    }
    return overrideFacilityCode;
  }

  const shipment = state.shipments.find((s) => s.shipmentcode === parcel.shipmentcode);
  if (!shipment) {
    throw new Error(`Shipment "${parcel.shipmentcode}" not found for parcel "${parcel.parcelcode}".`);
  }

  const matchingAreas = state.serviceAreas.filter(
    (sa) =>
      sa.serviceareastatus === 'ACTIVE' &&
      sa.provincecode === shipment.deliveryprovincecode &&
      sa.districtcode === shipment.deliverydistrictcode &&
      DELIVERY_SERVICE_AREA_TYPES.includes(sa.serviceareatype) &&
      activeFacilityCodes.has(sa.facilitycode)
  );

  const uniqueFacilities = [...new Set(matchingAreas.map((sa) => sa.facilitycode))];
  if (uniqueFacilities.length !== 1) {
    throw new Error(
      `Cannot determine unique active delivery facility for ${shipment.deliveryprovincecode}/${shipment.deliverydistrictcode} (found ${uniqueFacilities.length}).`
    );
  }

  return uniqueFacilities[0];
}

function bfsShortestHop(fromCode, toCode, activeRoutes, activeFacilityCodes) {
  if (!activeFacilityCodes.has(fromCode) || !activeFacilityCodes.has(toCode)) {
    return null;
  }
  if (fromCode === toCode) {
    return { path: [fromCode], nextRoute: null };
  }

  const queue = [{ code: fromCode, path: [fromCode], firstRoute: null }];
  const visited = new Set([fromCode]);

  while (queue.length > 0) {
    const current = queue.shift();
    for (const route of activeRoutes) {
      if (route.sourcefacilitycode !== current.code) continue;
      const nextCode = route.destinationfacilitycode;
      if (!activeFacilityCodes.has(nextCode) || visited.has(nextCode)) continue;

      const nextPath = [...current.path, nextCode];
      const firstRoute = current.firstRoute || route;

      if (nextCode === toCode) {
        return { path: nextPath, nextRoute: firstRoute };
      }
      visited.add(nextCode);
      queue.push({ code: nextCode, path: nextPath, firstRoute });
    }
  }
  return null;
}

function computeNextHopRoute(fromCode, toCode, activeRoutes, activeFacilities) {
  if (fromCode === toCode) {
    return { path: [fromCode], nextRoute: null };
  }

  const activeFacilityCodes = new Set(activeFacilities.map((f) => f.facilitycode));

  if (typeof ShortestHopRoutingStrategy === 'function') {
    const strategy = new ShortestHopRoutingStrategy();
    const candidateMethods = ['findRoute', 'findPath', 'computeRoute', 'execute'];
    for (const method of candidateMethods) {
      if (typeof strategy[method] === 'function') {
        const result = strategy[method]({
          fromFacilityCode: fromCode,
          toFacilityCode: toCode,
          routes: activeRoutes,
          facilities: activeFacilities,
        });
        if (result && Array.isArray(result.path) && result.path.length >= 2 && result.nextRoute) {
          return { path: result.path, nextRoute: result.nextRoute };
        }
      }
    }
  }

  return bfsShortestHop(fromCode, toCode, activeRoutes, activeFacilityCodes);
}

function recordClassificationEvent(state, user, parcel, targetFacilityCode, nextRoute, isReturnFlow) {
  const event = {
    trackingeventcode: `TE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    shipmentcode: parcel.shipmentcode,
    parcelcode: parcel.parcelcode,
    performedbyusercode: user.usercode ?? user.username ?? null,
    facilitycode: parcel.currentfacilitycode,
    tripcode: null,
    eventscope: 'PARCEL',
    eventtype: 'PARCEL_CLASSIFIED',
    previousstatus: parcel.parcelstatus,
    newstatus: parcel.parcelstatus,
    occurredat: new Date().toISOString(),
    ispublic: false,
    note: isReturnFlow
      ? `Classified return parcel toward ${targetFacilityCode} via ${nextRoute ? nextRoute.routecode : 'AT_TARGET'}`
      : `Classified parcel toward ${targetFacilityCode} via ${nextRoute ? nextRoute.routecode : 'AT_TARGET'}`,
  };

  if (typeof TrackingEventSubject === 'function') {
    const subject = new TrackingEventSubject();
    const attachFn = subject.subscribe || subject.attach || subject.addObserver;
    if (typeof attachFn === 'function') {
      if (typeof TrackingTimelineObserver === 'function') {
        attachFn.call(subject, new TrackingTimelineObserver(state));
      }
      if (typeof AuditLogObserver === 'function') {
        attachFn.call(subject, new AuditLogObserver(state));
      }
    }
    const notifyFn = subject.notify || subject.emit;
    if (typeof notifyFn === 'function') {
      notifyFn.call(subject, event, state);
    }
  }

  // Ensure TrackingEvent is always persisted in state even if observer implementation is a no-op.
  const alreadyStored = state.trackingEvents.some(
    (e) => e.trackingeventcode === event.trackingeventcode
  );
  if (!alreadyStored) {
    state.trackingEvents.push(event);
  }
}

/**
 * Control class for parcel classification, routing, and warehouse/transport master data.
 * Implements FR-KH-01, FR-KH-02, FR-KH-06 and BR-KH-05, BR-KH-13, BR-KH-14.
 */
export class SortingControl {
  /**
   * Classify a parcel at its current facility and compute the next hop toward destination or return facility.
   * @param {object} state - Current application state (never mutated).
   * @param {object} user - Authenticated actor with role and facilities scope.
   * @param {{ parcelcode: string, finalfacilitycode?: string }} params
   * @returns {{ state: object, finalfacilitycode: string, nextRoute: object|null, path: string[], message: string }}
   */
  classifyParcel(state, user, { parcelcode, finalfacilitycode } = {}) {
    assertRole(user, ['WAREHOUSE', 'DISPATCH'], 'classifyParcel');
    assertNonEmptyString(parcelcode, 'parcelcode');

    const normalizedInput = typeof LegacyStateAdapter?.adapt === 'function'
      ? LegacyStateAdapter.adapt(state)
      : state;
    const nextState = structuredClone(normalizedInput);
    ensureStateArrays(nextState);

    const parcel = nextState.parcels.find((p) => p.parcelcode === parcelcode);
    if (!parcel) {
      throw new Error(`Parcel "${parcelcode}" not found.`);
    }

    assertFacilityScope(user, parcel.currentfacilitycode, 'classifyParcel');

    if (!CLASSIFIABLE_PARCEL_STATUSES.includes(parcel.parcelstatus)) {
      throw new Error(
        `Parcel "${parcelcode}" in status "${parcel.parcelstatus}" cannot be classified.`
      );
    }

    if (hasBlockingIncident(nextState.incidents, parcelcode)) {
      throw new Error(`Parcel "${parcelcode}" has an open blocking Incident (BR-KH-05).`);
    }

    const activeReturnRequest = findActiveReturnRequest(nextState.returnRequests, parcelcode);
    const isReturnFlow = parcel.parcelstatus === 'RETURN_APPROVED' || Boolean(activeReturnRequest);

    let targetFacilityCode;
    if (isReturnFlow) {
      if (!activeReturnRequest || !activeReturnRequest.returnfacilitycode) {
        throw new Error(`Active ReturnRequest with returnfacilitycode not found for "${parcelcode}".`);
      }
      targetFacilityCode = activeReturnRequest.returnfacilitycode;
    } else {
      targetFacilityCode = resolveForwardTargetFacility(nextState, parcel, finalfacilitycode);
      // BR-KH-05 / interface.tex: finalfacilitycode is only assigned on the forward flow.
      parcel.finalfacilitycode = targetFacilityCode;
    }

    const activeFacilities = nextState.facilities.filter((f) => f.operatingstatus === 'ACTIVE');
    const activeRoutes = nextState.routes.filter((r) => r.routestatus === 'ACTIVE');

    const routing = computeNextHopRoute(
      parcel.currentfacilitycode,
      targetFacilityCode,
      activeRoutes,
      activeFacilities
    );
    if (!routing) {
      throw new Error(
        `No active route path found from "${parcel.currentfacilitycode}" to "${targetFacilityCode}".`
      );
    }

    recordClassificationEvent(
      nextState,
      user,
      parcel,
      targetFacilityCode,
      routing.nextRoute,
      isReturnFlow
    );

    return {
      state: nextState,
      finalfacilitycode: targetFacilityCode,
      nextRoute: routing.nextRoute,
      path: routing.path,
      message: `Classified parcel ${parcelcode} toward ${targetFacilityCode}.`,
    };
  }

  /**
   * Create or update a Facility record (FR-KH-01).
   * @param {object} state
   * @param {object} user
   * @param {object} payload
   * @returns {{ state: object, facility: object, message: string }}
   */
  upsertFacility(state, user, payload = {}) {
    assertRole(user, ['DISPATCH', 'MANAGER'], 'upsertFacility');
    assertNonEmptyString(payload.facilitycode, 'facilitycode');
    assertNonEmptyString(payload.facilityname, 'facilityname');
    assertNonEmptyString(payload.provincecode, 'provincecode');
    assertNonEmptyString(payload.districtcode, 'districtcode');
    assertNonEmptyString(payload.facilitytype, 'facilitytype');
    assertNonEmptyString(payload.address, 'address');
    assertNonEmptyString(payload.operatingstatus, 'operatingstatus');

    if (!VALID_ACTIVE_INACTIVE.includes(payload.operatingstatus)) {
      throw new Error('Validation error: "operatingstatus" must be ACTIVE or INACTIVE.');
    }

    const nextState = structuredClone(state);
    ensureStateArrays(nextState);

    const entityObj = buildEntityObject(FacilityEntity, {
      facilitycode: payload.facilitycode.trim(),
      facilityname: payload.facilityname.trim(),
      provincecode: payload.provincecode.trim(),
      districtcode: payload.districtcode.trim(),
      facilitytype: payload.facilitytype.trim(),
      address: payload.address.trim(),
      operatingstatus: payload.operatingstatus,
    });

    const { record, updated } = upsertByKey(nextState.facilities, 'facilitycode', entityObj);

    return {
      state: nextState,
      facility: record,
      message: `${updated ? 'Updated' : 'Created'} facility ${record.facilitycode}.`,
    };
  }

  /**
   * Create or update a ServiceArea record (FR-KH-01).
   * @param {object} state
   * @param {object} user
   * @param {object} payload
   * @returns {{ state: object, serviceArea: object, message: string }}
   */
  upsertServiceArea(state, user, payload = {}) {
    assertRole(user, ['DISPATCH', 'MANAGER'], 'upsertServiceArea');
    assertNonEmptyString(payload.serviceareacode, 'serviceareacode');
    assertNonEmptyString(payload.facilitycode, 'facilitycode');
    assertNonEmptyString(payload.provincecode, 'provincecode');
    assertNonEmptyString(payload.provincename, 'provincename');
    assertNonEmptyString(payload.districtcode, 'districtcode');
    assertNonEmptyString(payload.districtname, 'districtname');
    assertNonEmptyString(payload.serviceareatype, 'serviceareatype');
    assertNonEmptyString(payload.serviceareastatus, 'serviceareastatus');

    if (!VALID_SERVICE_AREA_TYPES.includes(payload.serviceareatype)) {
      throw new Error('Validation error: "serviceareatype" must be PICKUP, DELIVERY, or BOTH.');
    }
    if (!VALID_ACTIVE_INACTIVE.includes(payload.serviceareastatus)) {
      throw new Error('Validation error: "serviceareastatus" must be ACTIVE or INACTIVE.');
    }

    const nextState = structuredClone(state);
    ensureStateArrays(nextState);

    const facilityExists = nextState.facilities.some(
      (f) => f.facilitycode === payload.facilitycode.trim()
    );
    if (!facilityExists) {
      throw new Error(`Facility "${payload.facilitycode}" does not exist.`);
    }

    const entityObj = buildEntityObject(ServiceAreaEntity, {
      serviceareacode: payload.serviceareacode.trim(),
      facilitycode: payload.facilitycode.trim(),
      provincecode: payload.provincecode.trim(),
      provincename: payload.provincename.trim(),
      districtcode: payload.districtcode.trim(),
      districtname: payload.districtname.trim(),
      serviceareatype: payload.serviceareatype,
      serviceareastatus: payload.serviceareastatus,
    });

    const { record, updated } = upsertByKey(nextState.serviceAreas, 'serviceareacode', entityObj);

    return {
      state: nextState,
      serviceArea: record,
      message: `${updated ? 'Updated' : 'Created'} service area ${record.serviceareacode}.`,
    };
  }

  /**
   * Create or update a Route record (FR-KH-02).
   * @param {object} state
   * @param {object} user
   * @param {object} payload
   * @returns {{ state: object, route: object, message: string }}
   */
  upsertRoute(state, user, payload = {}) {
    assertRole(user, ['DISPATCH', 'MANAGER'], 'upsertRoute');
    assertNonEmptyString(payload.routecode, 'routecode');
    assertNonEmptyString(payload.sourcefacilitycode, 'sourcefacilitycode');
    assertNonEmptyString(payload.destinationfacilitycode, 'destinationfacilitycode');
    assertPositiveNumber(payload.distance, 'distance');
    assertPositiveNumber(payload.estimatedtraveltime, 'estimatedtraveltime');
    assertNonEmptyString(payload.routestatus, 'routestatus');

    if (payload.sourcefacilitycode.trim() === payload.destinationfacilitycode.trim()) {
      throw new Error('Validation error: "sourcefacilitycode" and "destinationfacilitycode" must differ.');
    }
    if (!VALID_ACTIVE_INACTIVE.includes(payload.routestatus)) {
      throw new Error('Validation error: "routestatus" must be ACTIVE or INACTIVE.');
    }

    const nextState = structuredClone(state);
    ensureStateArrays(nextState);

    const hasSource = nextState.facilities.some(
      (f) => f.facilitycode === payload.sourcefacilitycode.trim()
    );
    const hasDestination = nextState.facilities.some(
      (f) => f.facilitycode === payload.destinationfacilitycode.trim()
    );
    if (!hasSource || !hasDestination) {
      throw new Error('Validation error: both source and destination facilities must exist.');
    }

    const entityObj = buildEntityObject(RouteEntity, {
      routecode: payload.routecode.trim(),
      sourcefacilitycode: payload.sourcefacilitycode.trim(),
      destinationfacilitycode: payload.destinationfacilitycode.trim(),
      distance: payload.distance,
      estimatedtraveltime: payload.estimatedtraveltime,
      routestatus: payload.routestatus,
    });

    const { record, updated } = upsertByKey(nextState.routes, 'routecode', entityObj);

    return {
      state: nextState,
      route: record,
      message: `${updated ? 'Updated' : 'Created'} route ${record.routecode}.`,
    };
  }

  /**
   * Create or update a Vehicle record (FR-KH-02).
   * @param {object} state
   * @param {object} user
   * @param {object} payload
   * @returns {{ state: object, vehicle: object, message: string }}
   */
  upsertVehicle(state, user, payload = {}) {
    assertRole(user, ['DISPATCH', 'MANAGER'], 'upsertVehicle');
    assertNonEmptyString(payload.vehiclecode, 'vehiclecode');
    assertNonEmptyString(payload.vehicletype, 'vehicletype');
    assertPositiveNumber(payload.payloadcapacity, 'payloadcapacity');
    assertPositiveNumber(payload.volumecapacity, 'volumecapacity');
    assertNonEmptyString(payload.vehiclestatus, 'vehiclestatus');

    const nextState = structuredClone(state);
    ensureStateArrays(nextState);

    const vehicleRecord = {
      vehiclecode: payload.vehiclecode.trim(),
      vehicletype: payload.vehicletype.trim(),
      payloadcapacity: payload.payloadcapacity,
      volumecapacity: payload.volumecapacity,
      vehiclestatus: payload.vehiclestatus.trim(),
    };

    const { record, updated } = upsertByKey(nextState.vehicles, 'vehiclecode', vehicleRecord);

    return {
      state: nextState,
      vehicle: record,
      message: `${updated ? 'Updated' : 'Created'} vehicle ${record.vehiclecode}.`,
    };
  }
}

export const sortingControl = new SortingControl();
