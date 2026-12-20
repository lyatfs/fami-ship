import assert from 'node:assert/strict';
import { createSeed } from '../dist/data.js';
import { performSorting } from '../dist/warehouse/sorting-actions.js';
import { perform } from '../dist/core.js';

const fixture = () => {
  const state = createSeed();
  state.serviceAreas = [{ serviceareacode: 'SA1', provincecode: 'HCM', districtcode: 'Q1', facilitycode: 'HCM01', serviceareatype: 'DELIVERY', serviceareastatus: 'ACTIVE' }];
  state.facilities.forEach(f => f.operatingstatus = 'ACTIVE');
  state.routes.forEach(r => r.routestatus = 'ACTIVE');
  const parcel = state.parcels.find(p => p.parcelcode === 'K20261208004');
  Object.assign(parcel, { actualweight: 1, actuallength: 20, actualwidth: 20, actualheight: 10 });
  state.shipments.find(s => s.shipmentcode === parcel.shipmentcode).deliveryprovincecode = 'HCM';
  state.shipments.find(s => s.shipmentcode === parcel.shipmentcode).deliverydistrictcode = 'Q1';
  return { state, parcel, user: state.users.find(u => u.usercode === 'U004') };
};
{
  const { state, parcel, user } = fixture();
  performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode, storagelocation: 'A-01' });
  assert.equal(parcel.finalfacilitycode, 'HCM01');
  assert.equal(parcel.nextroutecode, 'RT004');
  assert.equal(parcel.nextfacilitycode, 'HCM01');
  assert.equal(parcel.storagelocation, 'A-01');
  assert.equal(state.tracking.at(-1).eventtype, 'PARCEL_CLASSIFIED');
  assert.equal(state.tracking.at(-1).ispublic, false);
}
for (const invalidate of [
  s => s.receipts = [],
  s => s.incidents.push({ parcelcode: 'K20261208004', incidentstatus: 'OPEN', blocksflow: true }),
  s => s.parcels.find(p => p.parcelcode === 'K20261208004').parcelcondition = 'DAMAGED',
]) {
  const { state, parcel, user } = fixture();
  invalidate(state);
  const before = structuredClone(parcel);
  assert.throws(() => performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode }));
  assert.deepEqual(parcel, before);
}
for (const invalidate of [
  s => s.serviceAreas = [],
  s => s.serviceAreas.push({ ...s.serviceAreas[0], facilitycode: 'DN01' }),
  s => s.routes = [],
  s => s.facilities.find(f => f.facilitycode === 'HCM01').operatingstatus = 'INACTIVE',
]) {
  const { state, parcel, user } = fixture();
  invalidate(state);
  const before = structuredClone(parcel);
  const result = performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode });
  assert.match(result.message, /Không thể phân loại/);
  assert.deepEqual(parcel, before);
  assert.equal(state.incidents.at(-1).parcelcode, parcel.parcelcode);
  assert.equal(state.tracking.at(-1).ispublic, false);
}
{
  const { state, parcel, user } = fixture();
  assert.throws(() => performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode, finalfacilitycode: 'DN01' }));
  state.routes = state.routes.filter(r => r.routecode !== 'RT004');
  performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode });
  assert.equal(parcel.nextroutecode, 'RT001');
  assert.equal(parcel.nextfacilitycode, 'DN01');
}
{
  const { state, parcel, user } = fixture();
  parcel.parcelstatus = 'RETURN_IN_TRANSIT';
  state.returns.push({ returnrequestcode: 'HH999', parcelcode: parcel.parcelcode, returnstatus: 'IN_TRANSIT', returnfacilitycode: 'CT01' });
  const forward = parcel.finalfacilitycode;
  performSorting(state, user, 'sortParcel', { parcelcode: parcel.parcelcode });
  assert.equal(parcel.finalfacilitycode, forward);
  assert.equal(parcel.nextfacilitycode, 'HCM01');
}
{
  const { state, parcel, user } = fixture();
  const manager = state.users.find(u => u.role === 'DISPATCH');
  assert.throws(() => performSorting(state, user, 'saveFacility', { facilitycode: 'NEW' }));
  performSorting(state, manager, 'saveFacility', { facilitycode: 'NEW', facilityname: 'Kho thử', provincecode: 'HN', facilitytype: 'BRANCH', operatingstatus: 'ACTIVE' });
  assert.equal(state.facilities.at(-1).facilitycode, 'NEW');
  performSorting(state, manager, 'saveRoute', { routecode: 'NEW', sourcefacilitycode: 'HN01', destinationfacilitycode: 'NEW', distance: 20, estimatedtraveltime: 1, routestatus: 'ACTIVE' });
  assert.equal(state.routes.at(-1).sourcefacilitycode, 'HN01');
  assert.throws(() => performSorting(state, manager, 'saveServiceArea', { serviceareacode: 'SA2', provincecode: 'HCM', districtcode: 'Q1', facilitycode: 'NEW', serviceareatype: 'BOTH', serviceareastatus: 'ACTIVE' }));
  assert.throws(() => performSorting(state, user, 'recordMeasurements', { parcelcode: parcel.parcelcode, actualweight: -1 }));
  performSorting(state, user, 'recordMeasurements', { parcelcode: parcel.parcelcode, actualweight: 2, actuallength: 10, actualwidth: 20, actualheight: 30 });
  assert.equal(parcel.actualweight, 2);
  assert.equal(parcel.actualheight, 30);
  assert.equal(parcel.measuredbyusercode, user.usercode);
  assert.ok(parcel.measuredat);
  const route = state.routes.find(r => r.routecode === 'RT001');
  assert.throws(() => performSorting(state, manager, 'saveRoute', { ...route, destinationfacilitycode: 'CT01' }));
  performSorting(state, manager, 'saveVehicle', { vehiclecode: 'XE099', vehicletype: 'Xe thử', payloadcapacity: 100, volumecapacity: 1, vehiclestatus: 'AVAILABLE' });
  assert.equal(state.vehicles.at(-1).vehiclecode, 'XE099');
  assert.throws(() => performSorting(state, manager, 'saveVehicle', { vehiclecode: 'XE001', vehicletype: 'Xe thử', payloadcapacity: 1, volumecapacity: 1, vehiclestatus: 'AVAILABLE' }));
}
console.log('Warehouse sorting/master data checks passed');

{
  let state = createSeed();
  const user = state.users.find(u => u.usercode === 'U004');
  const request = state.returns.find(r => r.returnrequestcode === 'HH004');
  const run = (action, payload) => { state = perform(state, user, action, payload).state; };
  run('createReturnHandover', { returnrequestcode: request.returnrequestcode, recipienttype: 'SHOP', recipientname: 'Đại diện Shop' });
  const handover = state.returnHandovers.at(-1);
  assert.equal(handover.handoverstatus, 'PENDING');
  assert.equal(state.returns.find(r => r.returnrequestcode === request.returnrequestcode).returnstatus, 'AT_RETURN_FACILITY');
  assert.throws(() => perform(state, user, 'confirmReturnHandover', { returnhandovercode: handover.returnhandovercode, handoverstatus: 'UNKNOWN', receivedbyname: 'Shop' }));
  const withoutReceipt = structuredClone(state);
  withoutReceipt.receipts = [];
  assert.throws(() => perform(withoutReceipt, user, 'confirmReturnHandover', { returnhandovercode: handover.returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: 'Shop' }));
  run('confirmReturnHandover', { returnhandovercode: handover.returnhandovercode, handoverstatus: 'REJECTED' });
  assert.equal(state.returns.find(r => r.returnrequestcode === request.returnrequestcode).returnstatus, 'AT_RETURN_FACILITY');
  assert.throws(() => perform(state, user, 'confirmReturnHandover', { returnhandovercode: handover.returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: 'Shop' }));
  run('createReturnHandover', { returnrequestcode: request.returnrequestcode, recipienttype: 'SHOP' });
  const second = state.returnHandovers.at(-1);
  run('confirmReturnHandover', { returnhandovercode: second.returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: 'Đại diện Shop' });
  assert.equal(state.returns.find(r => r.returnrequestcode === request.returnrequestcode).returnstatus, 'COMPLETED');
  assert.equal(state.parcels.find(p => p.parcelcode === request.parcelcode).parcelstatus, 'RETURNED');
}
console.log('Return handover integration checks passed');

{
  let state = createSeed();
  const user = state.users.find(u => u.usercode === 'U006');
  const request = state.returns.find(r => r.returnrequestcode === 'HH002');
  const parcel = state.parcels.find(p => p.parcelcode === request.parcelcode);
  const trip = state.trips.find(t => t.tripcode === 'CH003');
  trip.tripstatus = 'READY';
  trip.parcels = [{ parcelcode: parcel.parcelcode, parceltripstatus: 'LOADED' }];
  state = perform(state, user, 'cancelReturn', { returnrequestcode: request.returnrequestcode, reason: 'Shop tiếp tục giao' }).state;
  assert.equal(state.returns.find(r => r.returnrequestcode === request.returnrequestcode).returnstatus, 'CANCELLED');
  assert.equal(state.parcels.find(p => p.parcelcode === parcel.parcelcode).parcelstatus, 'AT_DESTINATION');
  assert.throws(() => perform(state, user, 'assignDelivery', { parcelcode: parcel.parcelcode, shipperusercode: 'U008' }));
  const manager = state.users.find(u => u.role === 'DISPATCH');
  const destination = state.facilities.find(f => f.facilitycode === 'HCM01');
  state.parcels = [];
  state.trips = [{ ...trip, tripstatus: 'ARRIVED' }];
  assert.throws(() => performSorting(state, manager, 'saveFacility', { ...destination, operatingstatus: 'INACTIVE' }));
}
console.log('Return cancellation checks passed');
