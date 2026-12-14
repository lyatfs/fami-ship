import assert from 'node:assert/strict';
import { performTransport } from '../dist/warehouse/transport-actions.js';
import { nextRoute } from '../dist/warehouse/sorting-actions.js';

const dispatch = { usercode: 'DP', role: 'DISPATCH', facilities: ['A', 'B', 'C'], accountstatus: 'ACTIVE' };
const warehouse = { usercode: 'KH', role: 'WAREHOUSE', facilities: ['A', 'B', 'C'], accountstatus: 'ACTIVE' };
function fixture() {
  return {
    facilities: ['A', 'B', 'C'].map(facilitycode => ({ facilitycode, operatingstatus: 'ACTIVE' })),
    routes: [
      { routecode: 'AB', sourcefacilitycode: 'A', destinationfacilitycode: 'B', routestatus: 'ACTIVE', estimatedtraveltime: 10 },
      { routecode: 'BC', sourcefacilitycode: 'B', destinationfacilitycode: 'C', routestatus: 'ACTIVE', estimatedtraveltime: 10 },
      { routecode: 'BA', sourcefacilitycode: 'B', destinationfacilitycode: 'A', routestatus: 'ACTIVE', estimatedtraveltime: 10 },
    ],
    vehicles: [{ vehiclecode: 'X', payloadcapacity: 10, volumecapacity: 1, vehiclestatus: 'AVAILABLE' }],
    parcels: [{ parcelcode: 'P', shipmentcode: 'S', parcelstatus: 'AT_SOURCE_FACILITY', currentfacilitycode: 'A', finalfacilitycode: 'C', actualweight: 2, actuallength: 20, actualwidth: 20, actualheight: 20, parcelcondition: 'NORMAL' }],
    receipts: [{ warehousereceiptcode: 'PN001', parcelcode: 'P', facilitycode: 'A', pickuptaskcode: 'LH001', reconciliationresult: 'MATCHED', receivedat: '2026-12-14T08:00:00+07:00' }],
    trips: [], returns: [], incidents: [], tracking: [], audit: [],
  };
}
const schedule = { routecode: 'AB', vehiclecode: 'X', scheduleddeparture: '2026-12-14T09:00:00+07:00', scheduledarrival: '2026-12-14T10:00:00+07:00' };
function apply(state, action, payload, user = dispatch) {
  const next = structuredClone(state);
  const result = performTransport(next, user, action, payload);
  assert(result, `Action ${action} must be handled`);
  return next;
}
function rejects(state, action, payload, user = dispatch) {
  assert.throws(() => performTransport(structuredClone(state), user, action, payload));
}
function planned() { return apply(fixture(), 'createTrip', schedule); }
function assigned() { return apply(planned(), 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' }); }
function ready() { return apply(assigned(), 'tripReady', { tripcode: 'CH001' }); }
function loaded() { return apply(ready(), 'tripLoad', { tripcode: 'CH001', parcelcode: 'P' }, warehouse); }

assert.equal(performTransport(fixture(), dispatch, 'unrelatedAction', {}), null);
assert.equal(performTransport(fixture(), warehouse, 'tripReceive', {}), null);
{
  const state = fixture();
  state.routes.push({ routecode: 'AC', sourcefacilitycode: 'A', destinationfacilitycode: 'C', routestatus: 'ACTIVE', estimatedtraveltime: 30 });
  assert.equal(nextRoute(state, 'A', 'C').routecode, 'AB', 'Choose shortest total travel time, even with more legs');
  state.routes.at(-1).estimatedtraveltime = 20;
  assert.equal(nextRoute(state, 'A', 'C').routecode, 'AC', 'Equal time prefers fewer legs');
  state.routes.at(-1).estimatedtraveltime = 30;
  state.routes.unshift({ ...state.routes[0], routecode: 'ZZ' });
  assert.equal(nextRoute(state, 'A', 'C').routecode, 'AB', 'Equal time and legs prefer lexical first route code');
  state.routes.find(route => route.routecode === 'AB').estimatedtraveltime = 0;
  assert.equal(nextRoute(state, 'A', 'C').routecode, 'ZZ', 'Routes with invalid travel time are excluded');
}
let s = planned();
assert.equal(s.trips[0].tripcode, 'CH001');
assert.equal(s.trips[0].scheduledarrival, schedule.scheduledarrival);
assert.equal(s.trips[0].tripstatus, 'PLANNED');
assert.equal(s.vehicles[0].vehiclestatus, 'AVAILABLE');
rejects(fixture(), 'createTrip', { ...schedule, scheduledarrival: schedule.scheduleddeparture });
rejects(fixture(), 'createTrip', { ...schedule, scheduledarrival: '' });
rejects(s, 'createTrip', schedule);
apply(s, 'createTrip', { ...schedule, scheduleddeparture: schedule.scheduledarrival, scheduledarrival: '2026-12-14T11:00:00+07:00' });
for (const change of [state => state.routes[0].routestatus = 'INACTIVE', state => state.facilities[1].operatingstatus = 'INACTIVE', state => state.vehicles[0].vehiclestatus = 'IN_USE']) {
  const state = fixture(); change(state); rejects(state, 'createTrip', schedule);
}
rejects(fixture(), 'createTrip', schedule, { ...dispatch, facilities: ['B'] });
rejects(fixture(), 'createTrip', schedule, { ...dispatch, accountstatus: 'INACTIVE' });
s = assigned();
assert.equal(s.trips[0].tripstatus, 'PLANNED');
assert.equal(s.trips[0].parcels[0].parceltripstatus, 'ASSIGNED');
rejects(s, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
const staleCache = planned(); staleCache.parcels[0].nextroutecode = 'OLD-ROUTE';
apply(staleCache, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
const fasterAfterClassification = planned(); fasterAfterClassification.parcels[0].nextroutecode = 'AB';
fasterAfterClassification.routes.push({ routecode: 'AC', sourcefacilitycode: 'A', destinationfacilitycode: 'C', routestatus: 'ACTIVE', estimatedtraveltime: 1 });
rejects(fasterAfterClassification, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
for (const change of [state => state.parcels[0].actualheight = null, state => state.parcels[0].actualweight = 11, state => state.parcels[0].actualheight = 3000, state => state.receipts = [], state => state.parcels[0].parcelcondition = 'DAMAGED', state => state.incidents.push({ parcelcode: 'P', blocksflow: true, incidentstatus: 'OPEN' }), state => state.parcels[0].finalfacilitycode = 'A']) {
  const state = planned(); change(state); rejects(state, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
}
s = planned();
s.trips.push({ tripcode: 'OTHER', routecode: 'BA', vehiclecode: 'Y', tripstatus: 'ARRIVED', parcels: [{ parcelcode: 'P', parceltripstatus: 'LOADED' }] });
rejects(s, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
s.trips[1].parcels[0].parceltripstatus = 'UNLOADED';
apply(s, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
rejects(assigned(), 'tripLoad', { tripcode: 'CH001', parcelcode: 'P' }, warehouse);
s = ready();
assert.equal(s.trips[0].tripstatus, 'READY');
rejects(s, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
rejects(s, 'tripDepart', { tripcode: 'CH001' });
const oversize = assigned(); oversize.parcels[0].actualweight = 11;
rejects(oversize, 'tripReady', { tripcode: 'CH001' });
const changedAfterLoading = loaded(); changedAfterLoading.parcels[0].actualweight = 11;
rejects(changedAfterLoading, 'tripDepart', { tripcode: 'CH001' });
const blockedAfterLoading = loaded(); blockedAfterLoading.incidents.push({ parcelcode: 'P', blocksflow: true, incidentstatus: 'OPEN' });
rejects(blockedAfterLoading, 'tripDepart', { tripcode: 'CH001' });
rejects(loaded(), 'tripDepart', { tripcode: 'CH001' }, { ...dispatch, facilities: ['B'] });
for (const [start, action, user] of [[assigned, 'tripReady', dispatch], [ready, 'tripLoad', warehouse], [loaded, 'tripDepart', dispatch]]) {
  const changedNetwork = start();
  changedNetwork.parcels[0].nextroutecode = 'AB';
  changedNetwork.routes.push({ routecode: 'AC', sourcefacilitycode: 'A', destinationfacilitycode: 'C', routestatus: 'ACTIVE', estimatedtraveltime: 1 });
  rejects(changedNetwork, action, { tripcode: 'CH001', parcelcode: 'P' }, user);
  const staleVehicle = start();
  staleVehicle.trips.push({ tripcode: 'OLD', vehiclecode: 'X', routecode: 'BA', scheduleddeparture: '2026-12-01T08:00:00+07:00', scheduledarrival: '2026-12-01T10:00:00+07:00', tripstatus: 'DEPARTED', parcels: [] });
  assert.equal(staleVehicle.vehicles[0].vehiclestatus, 'AVAILABLE');
  rejects(staleVehicle, action, { tripcode: 'CH001', parcelcode: 'P' }, user);
}
s = loaded();
assert.equal(s.trips[0].parcels[0].parceltripstatus, 'LOADED');
rejects(s, 'removeTripParcel', { tripcode: 'CH001', parcelcode: 'P', reason: 'Sai tuyến' });
rejects(s, 'cancelTrip', { tripcode: 'CH001', reason: 'Đổi xe' });
s = apply(s, 'tripUnload', { tripcode: 'CH001', parcelcode: 'P', reason: 'Đổi xe' }, warehouse);
s = apply(s, 'removeTripParcel', { tripcode: 'CH001', parcelcode: 'P', reason: 'Đổi xe' });
assert.equal(s.trips[0].parcels[0].parceltripstatus, 'REMOVED');
s = apply(s, 'cancelTrip', { tripcode: 'CH001', reason: 'Đổi xe' });
assert.equal(s.trips[0].tripstatus, 'CANCELLED');
s = apply(loaded(), 'tripDepart', { tripcode: 'CH001' });
assert.equal(s.parcels[0].parcelstatus, 'IN_TRANSIT');
assert.equal(s.parcels[0].currentfacilitycode, 'A');
assert.equal(s.vehicles[0].vehiclestatus, 'IN_USE');
rejects(s, 'cancelTrip', { tripcode: 'CH001', reason: 'Dừng' });
s = apply(s, 'tripArrive', { tripcode: 'CH001' }, warehouse);
assert.equal(s.trips[0].tripstatus, 'ARRIVED');
assert.equal(s.vehicles[0].vehiclestatus, 'AVAILABLE');
assert.equal(s.parcels[0].parcelstatus, 'IN_TRANSIT');
assert.equal(s.trips[0].parcels[0].parceltripstatus, 'LOADED');
assert(s.tracking.length >= 5);
assert(s.audit.length >= 5);
const staleOwnership = apply(loaded(), 'tripDepart', { tripcode: 'CH001' });
staleOwnership.trips.push({ tripcode: 'OLD', vehiclecode: 'X', routecode: 'BA', tripstatus: 'DEPARTED', parcels: [] });
const arrivedWithOtherTrip = apply(staleOwnership, 'tripArrive', { tripcode: 'CH001' }, warehouse);
assert.equal(arrivedWithOtherTrip.vehicles[0].vehiclestatus, 'IN_USE', 'Arrival cannot release a vehicle still assigned to another departed trip');

// A return may continue after actual receipt at a transit facility, preserving its forward destination.
s = fixture();
s.parcels[0].parcelstatus = 'RETURN_IN_TRANSIT';
s.parcels[0].finalfacilitycode = 'A';
s.returns.push({ returnrequestcode: 'HH001', parcelcode: 'P', returnfacilitycode: 'C', returnstatus: 'IN_TRANSIT' });
s = apply(s, 'createTrip', schedule);
s = apply(s, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
s = apply(s, 'tripReady', { tripcode: 'CH001' });
s = apply(s, 'tripLoad', { tripcode: 'CH001', parcelcode: 'P' }, warehouse);
s = apply(s, 'tripDepart', { tripcode: 'CH001' });
assert.equal(s.parcels[0].finalfacilitycode, 'A');
assert.equal(s.parcels[0].parcelstatus, 'RETURN_IN_TRANSIT');
assert.equal(s.returns[0].returnstatus, 'IN_TRANSIT');
rejects(s, 'departReturn', { returnrequestcode: 'HH001' });
rejects(s, 'receiveReturn', { returnrequestcode: 'HH001' }, warehouse);
const missingReturn = fixture(); missingReturn.parcels[0].parcelstatus = 'RETURN_APPROVED';
const missingReturnTrip = apply(missingReturn, 'createTrip', schedule);
rejects(missingReturnTrip, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
const damageResolved = planned();
damageResolved.parcels[0].parcelcondition = 'DAMAGED';
damageResolved.receipts[0].reconciliationresult = 'DAMAGED';
damageResolved.incidents.push({ parcelcode: 'P', incidenttype: 'DAMAGED', blocksflow: true, incidentstatus: 'RESOLVED', resolution: 'Đóng gói lại và cho đi tiếp' });
const repaired = apply(damageResolved, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
assert.equal(repaired.trips[0].parcels[0].parceltripstatus, 'ASSIGNED');
const approvedReturn = fixture();
approvedReturn.parcels[0].parcelstatus = 'RETURN_APPROVED';
approvedReturn.returns.push({ returnrequestcode: 'HH001', parcelcode: 'P', returnfacilitycode: 'C', returnstatus: 'APPROVED' });
let firstReturn = apply(approvedReturn, 'createTrip', schedule);
firstReturn = apply(firstReturn, 'addTripParcel', { tripcode: 'CH001', parcelcode: 'P' });
firstReturn = apply(firstReturn, 'tripReady', { tripcode: 'CH001' });
firstReturn = apply(firstReturn, 'tripLoad', { tripcode: 'CH001', parcelcode: 'P' }, warehouse);
firstReturn = apply(firstReturn, 'tripDepart', { tripcode: 'CH001' });
assert.equal(firstReturn.returns[0].returnstatus, 'IN_TRANSIT');
assert.equal(firstReturn.parcels[0].parcelstatus, 'RETURN_IN_TRANSIT');
console.log('Transport checks passed: routes, schedules, scoped roles, capacity, receipt proof, trip lifecycle, retained manifests and return transport.');
