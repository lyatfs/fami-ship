/**
 * @fileoverview Trip and transit control module for FAMI Ship warehouse & transport.
 * Implements TripControl per Report/interface.tex, Report/quytac.tex (BR-KH-06..10,
 * BR-KH-13, BR-KH-14), and Report/hinh/CD_Chuyen_kien.tex.
 *
 * Pure ES module with zero external dependencies; never mutates input state.
 */

const ACTIVE_TRIP_STATUSES = new Set(['PLANNED', 'READY', 'DEPARTED']);
const ASSIGNABLE_PARCEL_STATUSES = new Set([
  'AT_SOURCE_FACILITY',
  'AT_TRANSIT_FACILITY',
  'RETURN_APPROVED',
]);
const CLOSED_INCIDENT_STATUSES = new Set(['RESOLVED', 'CLOSED']);

/**
 * Generates a unique code with the given prefix that does not collide with existing items.
 * @param {string} prefix
 * @param {Array<object>} items
 * @param {string} field
 * @returns {string}
 */
function generateUniqueCode(prefix, items, field) {
  const existing = new Set((items || []).map((item) => item[field]));
  let seq = (items || []).length + 1;
  let candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
  while (existing.has(candidate)) {
    seq += 1;
    candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

/**
 * Checks whether a user holds at least one of the allowed roles.
 * @param {object} user
 * @param {string[]} allowedRoles
 * @returns {boolean}
 */
function hasAnyRole(user, allowedRoles) {
  if (!user) return false;
  const userRoles = Array.isArray(user.roles)
    ? user.roles
    : user.role
      ? [user.role]
      : [];
  return userRoles.some((role) => allowedRoles.includes(role));
}

/**
 * Enforces role and facility scope per BR-KH-13 and UserFacility.
 * @param {object} user
 * @param {string[]} allowedRoles
 * @param {string} facilitycode
 */
function assertAccess(user, allowedRoles, facilitycode) {
  if (!hasAnyRole(user, allowedRoles)) {
    throw new Error(`Permission denied: requires role ${allowedRoles.join(' or ')}`);
  }
  const facilities = Array.isArray(user?.facilities) ? user.facilities : [];
  if (!facilities.includes(facilitycode)) {
    throw new Error(`Access denied: user is not assigned to facility ${facilitycode}`);
  }
}

/**
 * Finds an entity by key or throws a descriptive error.
 * @param {Array<object>} collection
 * @param {string} field
 * @param {string} value
 * @param {string} label
 * @returns {object}
 */
function requireEntity(collection, field, value, label) {
  const found = (collection || []).find((item) => item[field] === value);
  if (!found) {
    throw new Error(`${label} not found: ${value}`);
  }
  return found;
}

/**
 * Checks if a parcel has any open incident with blocksflow = true.
 * @param {object} state
 * @param {string} parcelcode
 * @returns {boolean}
 */
function hasBlockingIncident(state, parcelcode) {
  return (state.incidents || []).some(
    (inc) =>
      inc.parcelcode === parcelcode &&
      inc.blocksflow === true &&
      !CLOSED_INCIDENT_STATUSES.has(inc.incidentstatus),
  );
}

/**
 * Parses a timestamp and validates it if provided.
 * @param {string|Date|null|undefined} value
 * @param {string} fieldName
 * @returns {number|null}
 */
function parseTimestamp(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid datetime for ${fieldName}`);
  }
  return ms;
}

/**
 * Checks whether two schedule intervals [startA, endA) and [startB, endB) overlap.
 * @param {number|null} startA
 * @param {number|null} endA
 * @param {number|null} startB
 * @param {number|null} endB
 * @returns {boolean}
 */
function schedulesOverlap(startA, endA, startB, endB) {
  if (startA === null || endA === null || startB === null || endB === null) {
    return false;
  }
  return startA < endB && startB < endA;
}

/**
 * Checks if a vehicle has any overlapping active trip (BR-KH-08).
 * @param {object} state
 * @param {string} vehiclecode
 * @param {string|null} scheduleddeparture
 * @param {string|null} scheduledarrival
 * @param {string|null} [excludeTripcode]
 */
function assertNoScheduleOverlap(
  state,
  vehiclecode,
  scheduleddeparture,
  scheduledarrival,
  excludeTripcode = null,
) {
  const depMs = parseTimestamp(scheduleddeparture, 'scheduleddeparture');
  const arrMs = parseTimestamp(scheduledarrival, 'scheduledarrival');

  if (depMs !== null && arrMs !== null && depMs >= arrMs) {
    throw new Error('scheduleddeparture must be strictly before scheduledarrival');
  }

  const conflict = (state.trips || []).find((trip) => {
    if (trip.vehiclecode !== vehiclecode) return false;
    if (excludeTripcode && trip.tripcode === excludeTripcode) return false;
    if (!ACTIVE_TRIP_STATUSES.has(trip.tripstatus)) return false;

    const otherDep = parseTimestamp(
      trip.scheduleddeparturetime ?? trip.scheduleddeparture,
      'trip.scheduleddeparturetime',
    );
    const otherArr = parseTimestamp(
      trip.scheduledarrivaltime ?? trip.scheduledarrival,
      'trip.scheduledarrivaltime',
    );
    return schedulesOverlap(depMs, arrMs, otherDep, otherArr);
  });

  if (conflict) {
    throw new Error(
      `Vehicle ${vehiclecode} has an overlapping active trip: ${conflict.tripcode}`,
    );
  }
}

/**
 * Computes actual (or declared) weight in kg and volume in m^3 for a parcel (BR-KH-06).
 * @param {object} parcel
 * @returns {{ weight: number, volume: number }}
 */
function getParcelMeasurements(parcel) {
  const weight = Number(parcel.actualweight ?? parcel.weight);
  const length = Number(parcel.actuallength ?? parcel.length);
  const width = Number(parcel.actualwidth ?? parcel.width);
  const height = Number(parcel.actualheight ?? parcel.height);

  if (
    !Number.isFinite(weight) ||
    weight <= 0 ||
    !Number.isFinite(length) ||
    length <= 0 ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    throw new Error(`Parcel ${parcel.parcelcode} is missing valid measurements`);
  }

  return {
    weight,
    volume: (length * width * height) / 1e6,
  };
}

/**
 * Sums weight and volume of all non-REMOVED parcels currently on a trip.
 * @param {object} state
 * @param {object} trip
 * @returns {{ totalWeight: number, totalVolume: number }}
 */
function calculateTripLoad(state, trip) {
  let totalWeight = 0;
  let totalVolume = 0;

  for (const row of trip.parcels || []) {
    if (row.parceltripstatus === 'REMOVED') continue;
    const parcel = requireEntity(state.parcels, 'parcelcode', row.parcelcode, 'Parcel');
    const { weight, volume } = getParcelMeasurements(parcel);
    totalWeight += weight;
    totalVolume += volume;
  }

  return { totalWeight, totalVolume };
}

/**
 * Validates that vehicle capacity accommodates the given load (BR-KH-06).
 * @param {object} vehicle
 * @param {number} totalWeight
 * @param {number} totalVolume
 */
function assertVehicleCapacity(vehicle, totalWeight, totalVolume) {
  const maxWeight = Number(vehicle.payloadcapacity);
  const maxVolume = Number(vehicle.volumecapacity);

  if (totalWeight > maxWeight) {
    throw new Error(
      `Payload capacity exceeded for vehicle ${vehicle.vehiclecode}: ${totalWeight} > ${maxWeight}`,
    );
  }
  if (totalVolume > maxVolume) {
    throw new Error(
      `Volume capacity exceeded for vehicle ${vehicle.vehiclecode}: ${totalVolume} > ${maxVolume}`,
    );
  }
}

/**
 * Checks whether a parcel is currently ASSIGNED or LOADED on another active trip (BR-KH-07).
 * @param {object} state
 * @param {string} parcelcode
 * @param {string} currentTripcode
 * @returns {boolean}
 */
function isParcelInAnotherActiveTrip(state, parcelcode, currentTripcode) {
  return (state.trips || []).some((trip) => {
    if (trip.tripcode === currentTripcode) return false;
    if (!ACTIVE_TRIP_STATUSES.has(trip.tripstatus)) return false;
    return (trip.parcels || []).some(
      (row) =>
        row.parcelcode === parcelcode &&
        (row.parceltripstatus === 'ASSIGNED' || row.parceltripstatus === 'LOADED'),
    );
  });
}

/**
 * Appends a TrackingEvent record to cloned state (BR-KH-14).
 * @param {object} state
 * @param {object} payload
 */
function recordTrackingEvent(state, payload) {
  if (!Array.isArray(state.trackingEvents)) {
    state.trackingEvents = [];
  }
  const trackingeventcode = generateUniqueCode(
    'TE',
    state.trackingEvents,
    'trackingeventcode',
  );
  state.trackingEvents.push({
    trackingeventcode,
    shipmentcode: payload.shipmentcode,
    parcelcode: payload.parcelcode ?? null,
    performedbyusercode: payload.performedbyusercode ?? null,
    facilitycode: payload.facilitycode ?? null,
    tripcode: payload.tripcode ?? null,
    eventscope: payload.eventscope || 'TRIP',
    eventtype: payload.eventtype,
    previousstatus: payload.previousstatus ?? null,
    newstatus: payload.newstatus ?? null,
    occurredat: payload.occurredat || new Date().toISOString(),
    ispublic: Boolean(payload.ispublic),
    note: payload.note ?? null,
  });
}

/**
 * Resolves the actor's usercode for audit/tracking fields.
 * @param {object} user
 * @returns {string}
 */
function getActorCode(user) {
  return user?.usercode || user?.username || 'SYSTEM';
}

/**
 * Resolves the next parcelstatus after valid, unblocked receipt at a destination facility.
 * @param {object} state
 * @param {object} parcel
 * @param {string} facilitycode
 * @returns {string}
 */
function resolvePostReceiptStatus(state, parcel, facilitycode) {
  if (parcel.parcelstatus === 'RETURN_IN_TRANSIT') {
    const returnReq = (state.returnRequests || []).find(
      (req) => req.parcelcode === parcel.parcelcode && req.returnstatus === 'IN_TRANSIT',
    );
    if (returnReq && returnReq.returnfacilitycode === facilitycode) {
      return 'AT_RETURN_FACILITY';
    }
    return 'AT_TRANSIT_FACILITY';
  }

  if (parcel.finalfacilitycode && parcel.finalfacilitycode === facilitycode) {
    return 'AT_DESTINATION';
  }
  return 'AT_TRANSIT_FACILITY';
}

/**
 * Controller managing trip planning, parcel assignment, loading, departure, arrival,
 * and trip receiving at destination warehouses.
 */
export class TripControl {
  /**
   * Checks whether a user has role and facility access.
   * @param {object} user
   * @param {string} facilitycode
   * @param {string[]} [allowedRoles]
   * @returns {{ ok: boolean }}
   */
  checkAccess(user, facilitycode, allowedRoles = ['DISPATCH', 'WAREHOUSE']) {
    assertAccess(user, allowedRoles, facilitycode);
    return { ok: true };
  }

  /**
   * Creates a new PLANNED trip on an active route with an available vehicle.
   * @param {object} state
   * @param {object} user
   * @param {object} params
   * @returns {{ state: object, message: string, tripcode: string, trip: object }}
   */
  createTrip(state, user, params) {
    const {
      routecode,
      vehiclecode,
      scheduleddeparture = params?.scheduleddeparturetime ?? null,
      scheduledarrival = params?.scheduledarrivaltime ?? null,
    } = params || {};

    const nextState = structuredClone(state);
    if (!Array.isArray(nextState.trips)) nextState.trips = [];

    const route = requireEntity(nextState.routes, 'routecode', routecode, 'Route');
    assertAccess(user, ['DISPATCH'], route.sourcefacilitycode);

    if (route.routestatus !== 'ACTIVE') {
      throw new Error(`Route ${routecode} is not ACTIVE`);
    }

    const sourceFacility = requireEntity(
      nextState.facilities,
      'facilitycode',
      route.sourcefacilitycode,
      'Source facility',
    );
    const destFacility = requireEntity(
      nextState.facilities,
      'facilitycode',
      route.destinationfacilitycode,
      'Destination facility',
    );

    if (
      sourceFacility.operatingstatus !== 'ACTIVE' ||
      destFacility.operatingstatus !== 'ACTIVE'
    ) {
      throw new Error('Both source and destination facilities must be ACTIVE');
    }

    const vehicle = requireEntity(nextState.vehicles, 'vehiclecode', vehiclecode, 'Vehicle');
    if (vehicle.vehiclestatus !== 'AVAILABLE') {
      throw new Error(`Vehicle ${vehiclecode} is not AVAILABLE`);
    }

    assertNoScheduleOverlap(nextState, vehiclecode, scheduleddeparture, scheduledarrival);

    const tripcode = generateUniqueCode('TRP', nextState.trips, 'tripcode');
    const trip = {
      tripcode,
      routecode,
      vehiclecode,
      scheduleddeparturetime: scheduleddeparture,
      scheduledarrivaltime: scheduledarrival,
      actualdeparturetime: null,
      actualarrivaltime: null,
      tripstatus: 'PLANNED',
      parcels: [],
    };

    nextState.trips.push(trip);

    return {
      state: nextState,
      message: `Trip ${tripcode} created in PLANNED status`,
      tripcode,
      trip,
    };
  }

  /**
   * Assigns an eligible parcel to a PLANNED trip after checking capacity and conflicts.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string, parcelcode: string }} params
   * @returns {{ state: object, message: string, trip: object, tripParcel: object, remainingPayload: number, remainingVolume: number }}
   */
  assignParcelToTrip(state, user, { tripcode, parcelcode }) {
    const nextState = structuredClone(state);

    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['DISPATCH'], route.sourcefacilitycode);

    if (trip.tripstatus !== 'PLANNED') {
      throw new Error(`Trip ${tripcode} must be PLANNED to assign parcels`);
    }

    const parcel = requireEntity(nextState.parcels, 'parcelcode', parcelcode, 'Parcel');

    if (hasBlockingIncident(nextState, parcelcode)) {
      throw new Error(`Parcel ${parcelcode} has an open blocking incident`);
    }

    if (parcel.currentfacilitycode !== route.sourcefacilitycode) {
      throw new Error(
        `Parcel ${parcelcode} is not at source facility ${route.sourcefacilitycode}`,
      );
    }

    if (!ASSIGNABLE_PARCEL_STATUSES.has(parcel.parcelstatus)) {
      throw new Error(
        `Parcel ${parcelcode} status ${parcel.parcelstatus} is not eligible for trip assignment`,
      );
    }

    if (parcel.parcelstatus === 'RETURN_APPROVED') {
      const returnReq = (nextState.returnRequests || []).find(
        (req) => req.parcelcode === parcelcode,
      );
      if (returnReq && returnReq.returnstatus !== 'APPROVED') {
        throw new Error(`ReturnRequest for parcel ${parcelcode} is not APPROVED`);
      }
    }

    if (!Array.isArray(trip.parcels)) trip.parcels = [];

    const existingActive = trip.parcels.find(
      (row) => row.parcelcode === parcelcode && row.parceltripstatus !== 'REMOVED',
    );
    if (existingActive) {
      throw new Error(`Parcel ${parcelcode} is already assigned to trip ${tripcode}`);
    }

    if (isParcelInAnotherActiveTrip(nextState, parcelcode, tripcode)) {
      throw new Error(`Parcel ${parcelcode} is already active in another trip`);
    }

    const vehicle = requireEntity(
      nextState.vehicles,
      'vehiclecode',
      trip.vehiclecode,
      'Vehicle',
    );
    const currentLoad = calculateTripLoad(nextState, trip);
    const parcelLoad = getParcelMeasurements(parcel);
    const nextWeight = currentLoad.totalWeight + parcelLoad.weight;
    const nextVolume = currentLoad.totalVolume + parcelLoad.volume;

    assertVehicleCapacity(vehicle, nextWeight, nextVolume);

    // Reuse a previously REMOVED row for the same (tripcode, parcelcode) composite key if present.
    const existingRemoved = trip.parcels.find(
      (row) => row.parcelcode === parcelcode && row.parceltripstatus === 'REMOVED',
    );
    let tripParcel;
    if (existingRemoved) {
      existingRemoved.parceltripstatus = 'ASSIGNED';
      existingRemoved.loadingtime = null;
      existingRemoved.unloadingtime = null;
      tripParcel = existingRemoved;
    } else {
      tripParcel = {
        parcelcode,
        parceltripstatus: 'ASSIGNED',
        loadingtime: null,
        unloadingtime: null,
      };
      trip.parcels.push(tripParcel);
    }

    recordTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode,
      parcelcode,
      tripcode,
      facilitycode: route.sourcefacilitycode,
      performedbyusercode: getActorCode(user),
      eventscope: 'TRIP',
      eventtype: 'PARCEL_ASSIGNED_TO_TRIP',
      previousstatus: parcel.parcelstatus,
      newstatus: parcel.parcelstatus,
      note: `Assigned to trip ${tripcode}`,
    });

    return {
      state: nextState,
      message: `Parcel ${parcelcode} assigned to trip ${tripcode}`,
      trip,
      tripParcel,
      remainingPayload: Number(vehicle.payloadcapacity) - nextWeight,
      remainingVolume: Number(vehicle.volumecapacity) - nextVolume,
    };
  }

  /**
   * Removes a parcel from a PLANNED or READY trip with a mandatory reason.
   * DISPATCH may remove ASSIGNED rows; WAREHOUSE may remove LOADED rows in READY.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string, parcelcode: string, reason: string }} params
   * @returns {{ state: object, message: string, trip: object, tripParcel: object }}
   */
  removeParcelFromTrip(state, user, { tripcode, parcelcode, reason }) {
    if (typeof reason !== 'string' || reason.trim().length === 0) {
      throw new Error('A non-empty reason is required to remove a parcel from a trip');
    }

    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');

    if (trip.tripstatus !== 'PLANNED' && trip.tripstatus !== 'READY') {
      throw new Error(`Cannot remove parcel when trip ${tripcode} is ${trip.tripstatus}`);
    }

    const row = (trip.parcels || []).find(
      (item) => item.parcelcode === parcelcode && item.parceltripstatus !== 'REMOVED',
    );
    if (!row) {
      throw new Error(`Active parcel ${parcelcode} not found on trip ${tripcode}`);
    }

    if (row.parceltripstatus === 'ASSIGNED') {
      assertAccess(user, ['DISPATCH'], route.sourcefacilitycode);
    } else if (row.parceltripstatus === 'LOADED') {
      if (trip.tripstatus !== 'READY') {
        throw new Error('LOADED parcels can only be removed when trip is READY');
      }
      assertAccess(user, ['WAREHOUSE'], route.sourcefacilitycode);
    } else {
      throw new Error(`Cannot remove parcel with status ${row.parceltripstatus}`);
    }

    row.parceltripstatus = 'REMOVED';

    const parcel = requireEntity(nextState.parcels, 'parcelcode', parcelcode, 'Parcel');
    recordTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode,
      parcelcode,
      tripcode,
      facilitycode: route.sourcefacilitycode,
      performedbyusercode: getActorCode(user),
      eventscope: 'TRIP',
      eventtype: 'PARCEL_REMOVED_FROM_TRIP',
      previousstatus: parcel.parcelstatus,
      newstatus: parcel.parcelstatus,
      note: reason.trim(),
    });

    return {
      state: nextState,
      message: `Parcel ${parcelcode} removed from trip ${tripcode}`,
      trip,
      tripParcel: row,
    };
  }

  /**
   * Locks manifest by transitioning a PLANNED trip to READY after re-validating constraints.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string }} params
   * @returns {{ state: object, message: string, trip: object }}
   */
  markTripReady(state, user, { tripcode }) {
    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['DISPATCH'], route.sourcefacilitycode);

    if (trip.tripstatus !== 'PLANNED') {
      throw new Error(`Trip ${tripcode} must be PLANNED to mark READY`);
    }

    const activeParcels = (trip.parcels || []).filter(
      (row) => row.parceltripstatus === 'ASSIGNED',
    );
    if (activeParcels.length === 0) {
      throw new Error(`Trip ${tripcode} must have at least one ASSIGNED parcel`);
    }

    const vehicle = requireEntity(
      nextState.vehicles,
      'vehiclecode',
      trip.vehiclecode,
      'Vehicle',
    );
    if (vehicle.vehiclestatus !== 'AVAILABLE') {
      throw new Error(`Vehicle ${trip.vehiclecode} is not AVAILABLE`);
    }

    assertNoScheduleOverlap(
      nextState,
      trip.vehiclecode,
      trip.scheduleddeparturetime ?? trip.scheduleddeparture,
      trip.scheduledarrivaltime ?? trip.scheduledarrival,
      trip.tripcode,
    );

    const { totalWeight, totalVolume } = calculateTripLoad(nextState, trip);
    assertVehicleCapacity(vehicle, totalWeight, totalVolume);

    trip.tripstatus = 'READY';

    const now = new Date().toISOString();
    for (const row of activeParcels) {
      const parcel = requireEntity(nextState.parcels, 'parcelcode', row.parcelcode, 'Parcel');
      recordTrackingEvent(nextState, {
        shipmentcode: parcel.shipmentcode,
        parcelcode: row.parcelcode,
        tripcode,
        facilitycode: route.sourcefacilitycode,
        performedbyusercode: getActorCode(user),
        eventscope: 'TRIP',
        eventtype: 'TRIP_READY',
        previousstatus: parcel.parcelstatus,
        newstatus: parcel.parcelstatus,
        occurredat: now,
        note: `Trip ${tripcode} marked READY`,
      });
    }

    return {
      state: nextState,
      message: `Trip ${tripcode} is now READY`,
      trip,
    };
  }

  /**
   * Cancels a PLANNED or READY trip and releases all ASSIGNED/LOADED parcels to REMOVED.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string, reason?: string }} params
   * @returns {{ state: object, message: string, trip: object }}
   */
  cancelTrip(state, user, { tripcode, reason }) {
    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['DISPATCH'], route.sourcefacilitycode);

    if (trip.tripstatus !== 'PLANNED' && trip.tripstatus !== 'READY') {
      throw new Error(`Cannot cancel trip ${tripcode} in status ${trip.tripstatus}`);
    }

    trip.tripstatus = 'CANCELLED';
    const now = new Date().toISOString();

    for (const row of trip.parcels || []) {
      if (row.parceltripstatus === 'ASSIGNED' || row.parceltripstatus === 'LOADED') {
        row.parceltripstatus = 'REMOVED';
        const parcel = requireEntity(
          nextState.parcels,
          'parcelcode',
          row.parcelcode,
          'Parcel',
        );
        recordTrackingEvent(nextState, {
          shipmentcode: parcel.shipmentcode,
          parcelcode: row.parcelcode,
          tripcode,
          facilitycode: route.sourcefacilitycode,
          performedbyusercode: getActorCode(user),
          eventscope: 'TRIP',
          eventtype: 'TRIP_CANCELLED',
          previousstatus: parcel.parcelstatus,
          newstatus: parcel.parcelstatus,
          occurredat: now,
          note: reason?.trim() || `Trip ${tripcode} cancelled`,
        });
      }
    }

    return {
      state: nextState,
      message: `Trip ${tripcode} cancelled`,
      trip,
    };
  }

  /**
   * Confirms physical loading of an ASSIGNED parcel onto a READY trip.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string, parcelcode: string }} params
   * @returns {{ state: object, message: string, trip: object, tripParcel: object, loadingtime: string }}
   */
  loadParcel(state, user, { tripcode, parcelcode }) {
    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['WAREHOUSE'], route.sourcefacilitycode);

    if (trip.tripstatus !== 'READY') {
      throw new Error(`Trip ${tripcode} must be READY to load parcels`);
    }

    const row = (trip.parcels || []).find(
      (item) => item.parcelcode === parcelcode && item.parceltripstatus !== 'REMOVED',
    );
    if (!row) {
      throw new Error(`Parcel ${parcelcode} is not active on trip ${tripcode}`);
    }
    if (row.parceltripstatus !== 'ASSIGNED') {
      throw new Error(`Parcel ${parcelcode} must be ASSIGNED to load`);
    }

    const loadingtime = new Date().toISOString();
    row.parceltripstatus = 'LOADED';
    row.loadingtime = loadingtime;

    const parcel = requireEntity(nextState.parcels, 'parcelcode', parcelcode, 'Parcel');
    recordTrackingEvent(nextState, {
      shipmentcode: parcel.shipmentcode,
      parcelcode,
      tripcode,
      facilitycode: route.sourcefacilitycode,
      performedbyusercode: getActorCode(user),
      eventscope: 'TRIP',
      eventtype: 'PARCEL_LOADED',
      previousstatus: parcel.parcelstatus,
      newstatus: parcel.parcelstatus,
      occurredat: loadingtime,
      note: `Loaded onto trip ${tripcode}`,
    });

    return {
      state: nextState,
      message: `Parcel ${parcelcode} loaded onto trip ${tripcode}`,
      trip,
      tripParcel: row,
      loadingtime,
    };
  }

  /**
   * Departs a READY trip when all non-REMOVED parcels are LOADED.
   * Updates vehicle to IN_USE and transitions parcels and return requests to in-transit.
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string }} params
   * @returns {{ state: object, message: string, trip: object, actualdeparturetime: string }}
   */
  departTrip(state, user, { tripcode }) {
    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['WAREHOUSE', 'DISPATCH'], route.sourcefacilitycode);

    if (trip.tripstatus !== 'READY') {
      throw new Error(`Trip ${tripcode} must be READY to depart`);
    }

    const activeRows = (trip.parcels || []).filter(
      (row) => row.parceltripstatus !== 'REMOVED',
    );
    if (activeRows.length === 0) {
      throw new Error(`Trip ${tripcode} has no active parcels to depart`);
    }

    const unloaded = activeRows.find((row) => row.parceltripstatus !== 'LOADED');
    if (unloaded) {
      throw new Error(
        `All active parcels must be LOADED before departure (pending: ${unloaded.parcelcode})`,
      );
    }

    const vehicle = requireEntity(
      nextState.vehicles,
      'vehiclecode',
      trip.vehiclecode,
      'Vehicle',
    );
    const actualdeparturetime = new Date().toISOString();

    trip.tripstatus = 'DEPARTED';
    trip.actualdeparturetime = actualdeparturetime;
    vehicle.vehiclestatus = 'IN_USE';

    for (const row of activeRows) {
      const parcel = requireEntity(nextState.parcels, 'parcelcode', row.parcelcode, 'Parcel');
      const previousstatus = parcel.parcelstatus;

      if (previousstatus === 'RETURN_APPROVED') {
        parcel.parcelstatus = 'RETURN_IN_TRANSIT';
        const returnReq = (nextState.returnRequests || []).find(
          (req) => req.parcelcode === parcel.parcelcode && req.returnstatus === 'APPROVED',
        );
        if (returnReq) {
          returnReq.returnstatus = 'IN_TRANSIT';
        }
      } else {
        parcel.parcelstatus = 'IN_TRANSIT';
      }

      recordTrackingEvent(nextState, {
        shipmentcode: parcel.shipmentcode,
        parcelcode: parcel.parcelcode,
        tripcode,
        facilitycode: route.sourcefacilitycode,
        performedbyusercode: getActorCode(user),
        eventscope: 'PARCEL',
        eventtype: 'TRIP_DEPARTED',
        previousstatus,
        newstatus: parcel.parcelstatus,
        occurredat: actualdeparturetime,
        ispublic: true,
        note: `Departed on trip ${tripcode}`,
      });
    }

    return {
      state: nextState,
      message: `Trip ${tripcode} departed`,
      trip,
      actualdeparturetime,
    };
  }

  /**
   * Marks a DEPARTED trip as ARRIVED at the destination facility and frees the vehicle.
   * Does not mark parcels as received yet (BR-KH-10).
   * @param {object} state
   * @param {object} user
   * @param {{ tripcode: string }} params
   * @returns {{ state: object, message: string, trip: object, actualarrivaltime: string, parcels: Array<object> }}
   */
  arriveTrip(state, user, { tripcode }) {
    const nextState = structuredClone(state);
    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    assertAccess(user, ['WAREHOUSE', 'DISPATCH'], route.destinationfacilitycode);

    if (trip.tripstatus !== 'DEPARTED') {
      throw new Error(`Trip ${tripcode} must be DEPARTED to arrive`);
    }

    const vehicle = requireEntity(
      nextState.vehicles,
      'vehiclecode',
      trip.vehiclecode,
      'Vehicle',
    );
    const actualarrivaltime = new Date().toISOString();

    trip.tripstatus = 'ARRIVED';
    trip.actualarrivaltime = actualarrivaltime;
    vehicle.vehiclestatus = 'AVAILABLE';

    const activeParcels = (trip.parcels || []).filter(
      (row) => row.parceltripstatus !== 'REMOVED',
    );
    for (const row of activeParcels) {
      const parcel = requireEntity(nextState.parcels, 'parcelcode', row.parcelcode, 'Parcel');
      recordTrackingEvent(nextState, {
        shipmentcode: parcel.shipmentcode,
        parcelcode: parcel.parcelcode,
        tripcode,
        facilitycode: route.destinationfacilitycode,
        performedbyusercode: getActorCode(user),
        eventscope: 'TRIP',
        eventtype: 'TRIP_ARRIVED',
        previousstatus: parcel.parcelstatus,
        newstatus: parcel.parcelstatus,
        occurredat: actualarrivaltime,
        note: `Trip ${tripcode} arrived at ${route.destinationfacilitycode}`,
      });
    }

    return {
      state: nextState,
      message: `Trip ${tripcode} arrived at ${route.destinationfacilitycode}`,
      trip,
      actualarrivaltime,
      parcels: activeParcels,
    };
  }

  /**
   * Receives and reconciles one or more parcels from an ARRIVED trip at the destination facility.
   * Supports both single `parcelcode` and batch `parcels[]`.
   * @param {object} state
   * @param {object} user
   * @param {object} params
   * @returns {{ state: object, message: string, receipts: Array<object>, results: Array<object> }}
   */
  receiveTrip(state, user, params) {
    const {
      tripcode,
      facilitycode,
      parcelcode,
      parcels,
      parcelcondition,
      actualweight,
      actuallength,
      actualwidth,
      actualheight,
      discrepancydescription,
    } = params || {};

    const nextState = structuredClone(state);
    if (!Array.isArray(nextState.warehouseReceipts)) nextState.warehouseReceipts = [];
    if (!Array.isArray(nextState.incidents)) nextState.incidents = [];

    const trip = requireEntity(nextState.trips, 'tripcode', tripcode, 'Trip');
    const route = requireEntity(nextState.routes, 'routecode', trip.routecode, 'Route');
    const targetFacility = facilitycode || route.destinationfacilitycode;

    assertAccess(user, ['WAREHOUSE'], route.destinationfacilitycode);

    if (targetFacility !== route.destinationfacilitycode) {
      throw new Error(
        `Receiving facility ${targetFacility} does not match trip destination ${route.destinationfacilitycode}`,
      );
    }

    if (trip.tripstatus !== 'ARRIVED') {
      throw new Error(`Trip ${tripcode} must be ARRIVED before receiving parcels`);
    }

    const items =
      Array.isArray(parcels) && parcels.length > 0
        ? parcels
        : parcelcode
          ? [
              {
                parcelcode,
                parcelcondition,
                actualweight,
                actuallength,
                actualwidth,
                actualheight,
                discrepancydescription,
              },
            ]
          : [];

    if (items.length === 0) {
      throw new Error('At least one parcel must be provided to receiveTrip');
    }

    const receipts = [];
    const results = [];
    const actorCode = getActorCode(user);

    for (const item of items) {
      const code = item.parcelcode;
      const now = new Date().toISOString();
      const row = (trip.parcels || []).find(
        (entry) => entry.parcelcode === code && entry.parceltripstatus !== 'REMOVED',
      );

      if (!row) {
        const knownParcel = (nextState.parcels || []).find((p) => p.parcelcode === code);
        const reconciliationresult = knownParcel ? 'EXTRA' : 'UNKNOWN_CODE';
        const receipt = {
          warehousereceiptcode: generateUniqueCode(
            'WR',
            nextState.warehouseReceipts,
            'warehousereceiptcode',
          ),
          parcelcode: knownParcel ? code : null,
          facilitycode: targetFacility,
          pickuptaskcode: null,
          tripcode,
          confirmedbyusercode: actorCode,
          receivedat: now,
          parcelcondition: item.parcelcondition || null,
          reconciliationresult,
          discrepancydescription:
            item.discrepancydescription ||
            `Unexpected parcel code ${code} on trip ${tripcode}`,
        };
        nextState.warehouseReceipts.push(receipt);
        receipts.push(receipt);
        results.push({ parcelcode: code, reconciliationresult, receipt });
        continue;
      }

      if (row.parceltripstatus === 'UNLOADED') {
        throw new Error(`Parcel ${code} has already been received on trip ${tripcode}`);
      }

      const parcel = requireEntity(nextState.parcels, 'parcelcode', code, 'Parcel');
      const condition = item.parcelcondition || parcel.parcelcondition || 'NORMAL';
      const reconciliationresult = condition === 'DAMAGED' ? 'DAMAGED' : 'MATCHED';

      const unloadingtime =
        row.loadingtime && now < row.loadingtime ? row.loadingtime : now;
      row.parceltripstatus = 'UNLOADED';
      row.unloadingtime = unloadingtime;

      parcel.currentfacilitycode = targetFacility;
      parcel.parcelcondition = condition;
      if (item.actualweight !== undefined) parcel.actualweight = item.actualweight;
      if (item.actuallength !== undefined) parcel.actuallength = item.actuallength;
      if (item.actualwidth !== undefined) parcel.actualwidth = item.actualwidth;
      if (item.actualheight !== undefined) parcel.actualheight = item.actualheight;
      if (
        item.actualweight !== undefined ||
        item.actuallength !== undefined ||
        item.actualwidth !== undefined ||
        item.actualheight !== undefined
      ) {
        parcel.measuredbyusercode = actorCode;
        parcel.measuredat = now;
      }

      const receipt = {
        warehousereceiptcode: generateUniqueCode(
          'WR',
          nextState.warehouseReceipts,
          'warehousereceiptcode',
        ),
        parcelcode: code,
        facilitycode: targetFacility,
        pickuptaskcode: null,
        tripcode,
        confirmedbyusercode: actorCode,
        receivedat: now,
        parcelcondition: condition,
        reconciliationresult,
        discrepancydescription:
          reconciliationresult === 'DAMAGED'
            ? item.discrepancydescription || `Parcel ${code} damaged upon arrival`
            : null,
      };
      nextState.warehouseReceipts.push(receipt);
      receipts.push(receipt);

      if (reconciliationresult === 'DAMAGED') {
        nextState.incidents.push({
          incidentcode: generateUniqueCode('INC', nextState.incidents, 'incidentcode'),
          parcelcode: code,
          reportedbyusercode: actorCode,
          resolvedbyusercode: null,
          assignedusercode: null,
          incidenttype: 'DAMAGED',
          description: receipt.discrepancydescription,
          reportedat: now,
          incidentstatus: 'OPEN',
          resolvedat: null,
          resolution: null,
          blocksflow: true,
        });
      }

      const previousstatus = parcel.parcelstatus;
      const isBlocked =
        reconciliationresult === 'DAMAGED' || hasBlockingIncident(nextState, code);
      if (!isBlocked) {
        parcel.parcelstatus = resolvePostReceiptStatus(nextState, parcel, targetFacility);
      }

      recordTrackingEvent(nextState, {
        shipmentcode: parcel.shipmentcode,
        parcelcode: code,
        tripcode,
        facilitycode: targetFacility,
        performedbyusercode: actorCode,
        eventscope: 'PARCEL',
        eventtype: 'TRIP_PARCEL_RECEIVED',
        previousstatus,
        newstatus: parcel.parcelstatus,
        occurredat: now,
        ispublic: parcel.parcelstatus !== previousstatus,
        note: `Received from trip ${tripcode} (${reconciliationresult})`,
      });

      results.push({
        parcelcode: code,
        reconciliationresult,
        parcelstatus: parcel.parcelstatus,
        receipt,
      });
    }

    return {
      state: nextState,
      message: `Received ${results.length} parcel(s) from trip ${tripcode}`,
      receipts,
      results,
    };
  }
}

/**
 * Default singleton instance of TripControl.
 * @type {TripControl}
 */
export const tripControl = new TripControl();
