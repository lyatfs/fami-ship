/**
 * GoF Design Patterns for the FAMI Ship Warehouse & Transport module.
 * Pure ES6 module with zero external dependencies (browser + Node.js compatible).
 */

const ACTIVE_FACILITY_CHECK = (facility) =>
  Boolean(facility) &&
  facility.facilitystatus !== 'INACTIVE' &&
  facility.status !== 'INACTIVE' &&
  facility.isactive !== false;

const ACTIVE_ROUTE_CHECK = (route) =>
  Boolean(route) &&
  route.routestatus !== 'INACTIVE' &&
  route.status !== 'INACTIVE' &&
  route.isactive !== false;

const RESOLVED_INCIDENT_STATUSES = new Set(['RESOLVED', 'CLOSED']);
const GLOBAL_FACILITY_ROLES = new Set(['MANAGER', 'ADMIN']);

/**
 * Generates a unique sequential code with the given prefix.
 * @param {Array<object>} rows
 * @param {string} key
 * @param {string} prefix
 * @returns {string}
 */
function generateNextCode(rows, key, prefix) {
  const list = Array.isArray(rows) ? rows : [];
  const existing = new Set(list.map((row) => row?.[key]).filter(Boolean));
  let maxNum = 0;

  for (const row of list) {
    const raw = String(row?.[key] ?? '');
    const digits = raw.replace(/\D/g, '').slice(-3);
    const parsed = Number(digits);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  let next = maxNum + 1;
  let candidate = `${prefix}${String(next).padStart(3, '0')}`;
  while (existing.has(candidate)) {
    next += 1;
    candidate = `${prefix}${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

// ============================================================================
// 1. Observer Pattern
// ============================================================================

/**
 * Subject that manages tracking/audit observers and broadcasts domain events.
 */
export class TrackingEventSubject {
  constructor() {
    /** @type {Set<object|Function>} */
    this.observers = new Set();
  }

  /**
   * Registers an observer (object with `update(eventData)` or callback function).
   * @param {object|Function} observer
   */
  subscribe(observer) {
    if (!observer) return;
    if (typeof observer !== 'function' && typeof observer.update !== 'function') {
      throw new TypeError('Observer phải là hàm hoặc đối tượng có phương thức update().');
    }
    this.observers.add(observer);
  }

  /**
   * Unregisters a previously subscribed observer.
   * @param {object|Function} observer
   */
  unsubscribe(observer) {
    this.observers.delete(observer);
  }

  /**
   * Notifies all subscribed observers with event data.
   * @param {object} eventData
   */
  notify(eventData) {
    for (const observer of this.observers) {
      if (typeof observer === 'function') {
        observer(eventData);
      } else {
        observer.update(eventData);
      }
    }
  }
}

/**
 * Observer that appends TrackingEvent records to `state.tracking`
 * and updates `parcel.parcelstatus` when `newstatus` is provided.
 */
export class TrackingTimelineObserver {
  /**
   * @param {object} state
   */
  constructor(state) {
    this.state = state;
  }

  /**
   * Handles a tracking event notification.
   * @param {object} eventData
   * @returns {object} The created TrackingEvent record.
   */
  update(eventData = {}) {
    if (!Array.isArray(this.state.tracking)) {
      this.state.tracking = [];
    }

    const parcel =
      eventData.parcel ||
      (Array.isArray(this.state.parcels)
        ? this.state.parcels.find((p) => p.parcelcode === eventData.parcelcode)
        : null);

    const previousstatus =
      eventData.previousstatus !== undefined
        ? eventData.previousstatus
        : parcel?.parcelstatus ?? null;

    const newstatus = eventData.newstatus ?? null;
    if (parcel && newstatus) {
      parcel.parcelstatus = newstatus;
    }

    const record = {
      trackingeventcode: generateNextCode(this.state.tracking, 'trackingeventcode', 'TE'),
      shipmentcode: eventData.shipmentcode ?? parcel?.shipmentcode ?? null,
      parcelcode: eventData.parcelcode ?? parcel?.parcelcode ?? null,
      eventtype: eventData.eventtype || newstatus || 'UPDATED',
      previousstatus,
      newstatus,
      occurredat: eventData.occurredat || new Date().toISOString(),
      performedbyusercode: eventData.performedbyusercode ?? eventData.usercode ?? null,
      facilitycode: eventData.facilitycode ?? parcel?.currentfacilitycode ?? null,
      tripcode: eventData.tripcode ?? null,
      ispublic: eventData.ispublic ?? true,
      note: eventData.note ?? '',
    };

    this.state.tracking.push(record);
    return record;
  }
}

/**
 * Observer that appends audit trail entries to `state.audit`.
 */
export class AuditLogObserver {
  /**
   * @param {object} state
   */
  constructor(state) {
    this.state = state;
  }

  /**
   * Handles an audit event notification.
   * @param {object} eventData
   * @returns {object} The created audit record.
   */
  update(eventData = {}) {
    if (!Array.isArray(this.state.audit)) {
      this.state.audit = [];
    }

    const entry = {
      action: eventData.action || eventData.eventtype || 'TRACKING_EVENT',
      usercode: eventData.usercode ?? eventData.performedbyusercode ?? null,
      at: eventData.at || eventData.occurredat || new Date().toISOString(),
      entity:
        eventData.entity ??
        eventData.parcelcode ??
        eventData.tripcode ??
        eventData.warehousereceiptcode ??
        null,
    };

    this.state.audit.push(entry);
    return entry;
  }
}

// ============================================================================
// 2. Strategy Pattern (Next-hop Routing for classifyParcel)
// ============================================================================

/**
 * Base class for parcel next-hop routing strategies.
 */
export class RoutingStrategy {
  /**
   * Finds the next-hop route between two facilities.
   * @param {Array<object>} _routes
   * @param {Array<object>} _facilities
   * @param {string} _fromFacility
   * @param {string} _toFacility
   * @returns {{ path: string[], nextRoute: object | null }}
   */
  findNextHop(_routes, _facilities, _fromFacility, _toFacility) {
    throw new Error('RoutingStrategy.findNextHop() chưa được cài đặt.');
  }
}

/**
 * Finds an active direct route from `fromFacility` to `toFacility`.
 */
export class DirectRouteStrategy extends RoutingStrategy {
  /**
   * @param {Array<object>} routes
   * @param {Array<object>} facilities
   * @param {string} fromFacility
   * @param {string} toFacility
   * @returns {{ path: string[], nextRoute: object | null }}
   */
  findNextHop(routes, facilities, fromFacility, toFacility) {
    if (!fromFacility || !toFacility) {
      return { path: [], nextRoute: null };
    }

    const activeFacilities = new Set(
      (facilities || []).filter(ACTIVE_FACILITY_CHECK).map((f) => f.facilitycode)
    );
    if (!activeFacilities.has(fromFacility) || !activeFacilities.has(toFacility)) {
      return { path: [], nextRoute: null };
    }

    if (fromFacility === toFacility) {
      return { path: [fromFacility], nextRoute: null };
    }

    const directRoute = (routes || []).find(
      (r) =>
        ACTIVE_ROUTE_CHECK(r) &&
        r.sourcefacilitycode === fromFacility &&
        r.destinationfacilitycode === toFacility
    );

    if (!directRoute) {
      return { path: [], nextRoute: null };
    }

    return { path: [fromFacility, toFacility], nextRoute: directRoute };
  }
}

/**
 * Uses BFS over active routes and active facilities to find the shortest path
 * by hop count, breaking ties by total `distance`.
 */
export class ShortestHopRoutingStrategy extends RoutingStrategy {
  /**
   * @param {Array<object>} routes
   * @param {Array<object>} facilities
   * @param {string} fromFacility
   * @param {string} toFacility
   * @returns {{ path: string[], nextRoute: object | null }}
   */
  findNextHop(routes, facilities, fromFacility, toFacility) {
    if (!fromFacility || !toFacility) {
      return { path: [], nextRoute: null };
    }

    const activeFacilities = new Set(
      (facilities || []).filter(ACTIVE_FACILITY_CHECK).map((f) => f.facilitycode)
    );
    if (!activeFacilities.has(fromFacility) || !activeFacilities.has(toFacility)) {
      return { path: [], nextRoute: null };
    }

    if (fromFacility === toFacility) {
      return { path: [fromFacility], nextRoute: null };
    }

    const adjacency = new Map();
    for (const route of routes || []) {
      if (!ACTIVE_ROUTE_CHECK(route)) continue;
      const src = route.sourcefacilitycode;
      const dst = route.destinationfacilitycode;
      if (!activeFacilities.has(src) || !activeFacilities.has(dst)) continue;
      if (!adjacency.has(src)) adjacency.set(src, []);
      adjacency.get(src).push(route);
    }

    const best = new Map();
    best.set(fromFacility, { hops: 0, distance: 0, prev: null, route: null });
    const queue = [fromFacility];

    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      const currentBest = best.get(current);
      const targetBest = best.get(toFacility);

      // Level-order BFS guarantees no shorter hop path exists once we reach target's hop depth.
      if (targetBest && currentBest.hops >= targetBest.hops) {
        continue;
      }

      const outgoing = adjacency.get(current) || [];
      for (const route of outgoing) {
        const next = route.destinationfacilitycode;
        const edgeDistance = Number.isFinite(Number(route.distance)) ? Number(route.distance) : 1;
        const nextHops = currentBest.hops + 1;
        const nextDistance = currentBest.distance + edgeDistance;
        const existing = best.get(next);

        if (!existing) {
          best.set(next, { hops: nextHops, distance: nextDistance, prev: current, route });
          queue.push(next);
        } else if (existing.hops === nextHops && nextDistance < existing.distance) {
          best.set(next, { hops: nextHops, distance: nextDistance, prev: current, route });
        }
      }
    }

    if (!best.has(toFacility)) {
      return { path: [], nextRoute: null };
    }

    const path = [];
    let cursor = toFacility;
    let firstRoute = null;

    while (cursor) {
      path.unshift(cursor);
      const node = best.get(cursor);
      if (node.prev === fromFacility) {
        firstRoute = node.route;
      }
      cursor = node.prev;
    }

    return { path, nextRoute: firstRoute };
  }
}

// ============================================================================
// 3. State Pattern (Trip Lifecycle)
// ============================================================================

/**
 * Base class representing a Trip lifecycle state.
 */
export class TripState {
  /**
   * @param {string} status
   */
  constructor(status) {
    this.status = status;
  }

  canAssignParcel() {
    throw new Error(`Không thể gán kiện khi chuyến đang ở trạng thái ${this.status}.`);
  }

  canRemoveParcel(_parceltripstatus) {
    throw new Error(`Không thể bỏ kiện khi chuyến đang ở trạng thái ${this.status}.`);
  }

  canMarkReady() {
    throw new Error(`Không thể chuyển sang Sẵn sàng khi chuyến đang ở trạng thái ${this.status}.`);
  }

  canLoad() {
    throw new Error(`Không thể xếp hàng lên xe khi chuyến đang ở trạng thái ${this.status}.`);
  }

  canDepart() {
    throw new Error(`Không thể cho chuyến xuất phát khi đang ở trạng thái ${this.status}.`);
  }

  canArrive() {
    throw new Error(`Không thể xác nhận chuyến đến khi đang ở trạng thái ${this.status}.`);
  }

  canReceive() {
    throw new Error(`Không thể xác nhận nhận hàng khi chuyến đang ở trạng thái ${this.status}.`);
  }

  canCancel() {
    throw new Error(`Không thể hủy chuyến khi đang ở trạng thái ${this.status}.`);
  }
}

/** Trip state: PLANNED (Đã lập). */
export class PlannedTripState extends TripState {
  constructor() {
    super('PLANNED');
  }

  canAssignParcel() {
    return true;
  }

  canRemoveParcel(parceltripstatus) {
    if (parceltripstatus === 'LOADED') {
      throw new Error('Không thể bỏ kiện đã xếp lên xe khỏi chuyến.');
    }
    if (parceltripstatus === 'UNLOADED') {
      throw new Error('Không thể bỏ kiện đã dỡ khỏi chuyến.');
    }
    if (parceltripstatus === 'REMOVED') {
      throw new Error('Kiện đã được bỏ khỏi chuyến trước đó.');
    }
    return true;
  }

  canMarkReady() {
    return true;
  }

  canLoad() {
    throw new Error('Chuyến phải ở trạng thái Sẵn sàng (READY) trước khi xếp hàng lên xe.');
  }

  canDepart() {
    throw new Error('Chuyến đang ở trạng thái Đã lập (PLANNED), cần chuyển sang Sẵn sàng trước khi xuất phát.');
  }

  canArrive() {
    throw new Error('Chuyến chưa xuất phát (DEPARTED), không thể xác nhận đến kho.');
  }

  canReceive() {
    throw new Error('Chuyến chưa đến kho đích (ARRIVED), không thể xác nhận nhận hàng.');
  }

  canCancel() {
    return true;
  }
}

/** Trip state: READY (Sẵn sàng). */
export class ReadyTripState extends TripState {
  constructor() {
    super('READY');
  }

  canAssignParcel() {
    throw new Error('Chuyến đã chốt Sẵn sàng (READY), không thể gán thêm kiện mới.');
  }

  canRemoveParcel(parceltripstatus) {
    if (parceltripstatus === 'LOADED') {
      throw new Error('Không thể bỏ kiện đã xếp lên xe khỏi chuyến.');
    }
    if (parceltripstatus === 'UNLOADED') {
      throw new Error('Không thể bỏ kiện đã dỡ khỏi chuyến.');
    }
    if (parceltripstatus === 'REMOVED') {
      throw new Error('Kiện đã được bỏ khỏi chuyến trước đó.');
    }
    return true;
  }

  canMarkReady() {
    throw new Error('Chuyến đã ở trạng thái Sẵn sàng (READY).');
  }

  canLoad() {
    return true;
  }

  canDepart() {
    return true;
  }

  canArrive() {
    throw new Error('Chuyến chưa xuất phát (DEPARTED), không thể xác nhận đến kho.');
  }

  canReceive() {
    throw new Error('Chuyến chưa đến kho đích (ARRIVED), không thể xác nhận nhận hàng.');
  }

  canCancel() {
    return true;
  }
}

/** Trip state: DEPARTED (Đã xuất phát). */
export class DepartedTripState extends TripState {
  constructor() {
    super('DEPARTED');
  }

  canAssignParcel() {
    throw new Error('Chuyến đã xuất phát (DEPARTED), không thể gán thêm kiện.');
  }

  canRemoveParcel(_parceltripstatus) {
    throw new Error('Chuyến đã xuất phát (DEPARTED), không thể bỏ kiện khỏi chuyến.');
  }

  canMarkReady() {
    throw new Error('Chuyến đã xuất phát (DEPARTED), không thể chuyển về Sẵn sàng.');
  }

  canLoad() {
    throw new Error('Chuyến đã xuất phát (DEPARTED), không thể xếp thêm hàng lên xe.');
  }

  canDepart() {
    throw new Error('Chuyến đã ở trạng thái Đã xuất phát (DEPARTED).');
  }

  canArrive() {
    return true;
  }

  canReceive() {
    throw new Error('Chuyến chưa xác nhận đến kho đích (ARRIVED), không thể tiếp nhận hàng.');
  }

  canCancel() {
    throw new Error('Chuyến đã xuất phát (DEPARTED), không thể hủy chuyến.');
  }
}

/** Trip state: ARRIVED (Đã đến). */
export class ArrivedTripState extends TripState {
  constructor() {
    super('ARRIVED');
  }

  canAssignParcel() {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể gán kiện.');
  }

  canRemoveParcel(_parceltripstatus) {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể bỏ kiện.');
  }

  canMarkReady() {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể chuyển sang Sẵn sàng.');
  }

  canLoad() {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể xếp hàng.');
  }

  canDepart() {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể xuất phát lại.');
  }

  canArrive() {
    throw new Error('Chuyến đã ở trạng thái Đã đến (ARRIVED).');
  }

  canReceive() {
    return true;
  }

  canCancel() {
    throw new Error('Chuyến đã đến kho đích (ARRIVED), không thể hủy chuyến.');
  }
}

/** Trip state: CANCELLED (Đã hủy). */
export class CancelledTripState extends TripState {
  constructor() {
    super('CANCELLED');
  }

  canAssignParcel() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể gán kiện.');
  }

  canRemoveParcel(_parceltripstatus) {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể bỏ kiện.');
  }

  canMarkReady() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể chuyển sang Sẵn sàng.');
  }

  canLoad() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể xếp hàng.');
  }

  canDepart() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể xuất phát.');
  }

  canArrive() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể xác nhận đến kho.');
  }

  canReceive() {
    throw new Error('Chuyến đã bị hủy (CANCELLED), không thể xác nhận nhận hàng.');
  }

  canCancel() {
    throw new Error('Chuyến đã ở trạng thái Đã hủy (CANCELLED).');
  }
}

const TRIP_STATE_MAP = {
  PLANNED: PlannedTripState,
  READY: ReadyTripState,
  DEPARTED: DepartedTripState,
  ARRIVED: ArrivedTripState,
  CANCELLED: CancelledTripState,
};

/**
 * Factory creating a TripState instance for the given `tripstatus`.
 * @param {string} tripstatus
 * @returns {TripState}
 */
export function createTripState(tripstatus) {
  const StateClass = TRIP_STATE_MAP[tripstatus];
  if (!StateClass) {
    throw new Error(`Trạng thái chuyến không hợp lệ: ${tripstatus || 'trống'}.`);
  }
  return new StateClass();
}

// ============================================================================
// 4. Adapter Pattern
// ============================================================================

/**
 * Adapts the flat `state` object from `localStorage`/`data.js` into a structured
 * warehouse domain interface with safe collection accessors and validation helpers.
 */
export class LegacyStateAdapter {
  /**
   * @param {object} state
   */
  constructor(state) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('State không hợp lệ.');
    }
    this.state = state;
  }

  get facilities() {
    return this.state.facilities || (this.state.facilities = []);
  }

  get serviceAreas() {
    return this.state.serviceAreas || (this.state.serviceAreas = []);
  }

  get routes() {
    return this.state.routes || (this.state.routes = []);
  }

  get vehicles() {
    return this.state.vehicles || (this.state.vehicles = []);
  }

  get parcels() {
    return this.state.parcels || (this.state.parcels = []);
  }

  get trips() {
    return this.state.trips || (this.state.trips = []);
  }

  get receipts() {
    return this.state.receipts || (this.state.receipts = []);
  }

  get returns() {
    return this.state.returns || (this.state.returns = []);
  }

  get returnHandovers() {
    return this.state.returnHandovers || (this.state.returnHandovers = []);
  }

  get incidents() {
    return this.state.incidents || (this.state.incidents = []);
  }

  get pickupTasks() {
    return this.state.pickupTasks || (this.state.pickupTasks = []);
  }

  get tracking() {
    return this.state.tracking || (this.state.tracking = []);
  }

  get audit() {
    return this.state.audit || (this.state.audit = []);
  }

  get shipments() {
    return this.state.shipments || (this.state.shipments = []);
  }

  /**
   * Generates a unique sequential code for a collection.
   * @param {Array<object>} rows
   * @param {string} key
   * @param {string} prefix
   * @returns {string}
   */
  nextCode(rows, key, prefix) {
    return generateNextCode(rows, key, prefix);
  }

  /**
   * Ensures the user is active and holds one of the allowed roles.
   * @param {object} user
   * @param {string[]} roles
   */
  requireRole(user, roles) {
    if (!user || (user.accountstatus && user.accountstatus !== 'ACTIVE')) {
      throw new Error('Phiên đăng nhập không hợp lệ hoặc tài khoản đã ngừng hoạt động.');
    }
    if (!Array.isArray(roles) || !roles.includes(user.role)) {
      throw new Error('Bạn không có quyền thực hiện thao tác này.');
    }
  }

  /**
   * Ensures the user is authorized to operate on the given facility.
   * @param {object} user
   * @param {string} facilitycode
   */
  requireFacilityScope(user, facilitycode) {
    if (!user || (user.accountstatus && user.accountstatus !== 'ACTIVE')) {
      throw new Error('Phiên đăng nhập không hợp lệ hoặc tài khoản đã ngừng hoạt động.');
    }
    if (!facilitycode) {
      throw new Error('Thiếu mã kho thực hiện thao tác.');
    }
    if (GLOBAL_FACILITY_ROLES.has(user.role)) {
      return;
    }
    const allowed = Array.isArray(user.facilities) ? user.facilities : [];
    if (!allowed.includes(facilitycode)) {
      throw new Error(`Kho ${facilitycode} nằm ngoài phạm vi được phân công.`);
    }
  }

  /**
   * Checks whether the parcel has an open/in-progress incident that blocks flow.
   * @param {string} parcelcode
   * @returns {boolean}
   */
  hasBlockingIncident(parcelcode) {
    return this.incidents.some(
      (incident) =>
        incident.parcelcode === parcelcode &&
        Boolean(incident.blocksflow) &&
        !RESOLVED_INCIDENT_STATUSES.has(incident.incidentstatus)
    );
  }
}
