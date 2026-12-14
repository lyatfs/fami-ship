import assert from 'node:assert/strict';
import { createSeed } from '../dist/data.js';
import { perform } from '../dist/core.js';

let state = createSeed();
// This fixture forces two transport legs in each direction without changing production master data.
state.routes = state.routes.filter(route => !['RT004', 'RT005'].includes(route.routecode));
state.users.push({ ...state.users.find(user => user.usercode === 'U004'), usercode: 'KHO_DN', username: 'kho.dn.test', facilities: ['DN01'] });
const who = code => state.users.find(user => user.usercode === code);
function run(code, action, payload) {
  const before = structuredClone(state);
  const result = perform(state, who(code), action, payload);
  assert.deepEqual(state, before, `Successful ${action} must preserve its input state`);
  state = result.state;
  return result;
}
function rejects(code, action, payload) {
  const before = structuredClone(state);
  assert.throws(() => perform(state, who(code), action, payload));
  assert.deepEqual(state, before, `Rejected ${action} must preserve all state`);
}
const physical = { actualweight: 1.5, actuallength: 25, actualwidth: 20, actualheight: 15 };
run('U001', 'createShipment', {
  sendername: 'Shop thử', senderphone: '0900000000', senderaddress: 'Hà Nội', senderprovincecode: 'HN', senderdistrictcode: 'BD',
  receivername: 'Khách thử', receiverphone: '0910000000', receiveraddress: 'TP.HCM', receiverprovincecode: 'HCM', receiverdistrictcode: 'Q1',
  pickupaddress: 'Hà Nội', deliveryaddress: 'TP.HCM', parceldescription: 'Kiện tích hợp', weight: 1, length: 20, width: 20, height: 10, codamount: 0, declaredvalue: 100000,
});
const shipmentcode = state.shipments.at(-1).shipmentcode;
const parcelcode = state.parcels.at(-1).parcelcode;
const parcel = () => state.parcels.find(row => row.parcelcode === parcelcode);
run('U006', 'createPickup', { shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
const pickuptaskcode = state.pickupTasks.at(-1).pickuptaskcode;
run('U003', 'pickupResult', { pickuptaskcode, pickupresult: 'SUCCESS' });
rejects('U004', 'receiptConfirm', { pickuptaskcode, facilitycode: 'HN01', parcelcode, ...physical });
run('U003', 'pickupHandover', { pickuptaskcode });
run('U004', 'receiptConfirm', { pickuptaskcode, facilitycode: 'HN01', parcelcode, reconciliationresult: 'MATCHED', ...physical });
assert.equal(parcel().parcelstatus, 'AT_SOURCE_FACILITY');
assert.equal(parcel().actualweight, physical.actualweight);
rejects('U004', 'receiptConfirm', { pickuptaskcode, facilitycode: 'HN01', parcelcode, reconciliationresult: 'MATCHED' });
run('U004', 'sortParcel', { parcelcode, storagelocation: 'A-02' });
assert.equal(parcel().finalfacilitycode, 'HCM01');
assert.equal(parcel().nextroutecode, 'RT001');
assert.equal(parcel().storagelocation, 'A-02');

function leg(routecode, sourceUser, destinationUser, day, expectedStatus, expectedReturnStatus = null) {
  run('U006', 'createTrip', { routecode, vehiclecode: 'XE003', scheduleddeparture: `2026-12-${day}T08:00:00+07:00`, scheduledarrival: `2026-12-${day}T20:00:00+07:00` });
  const tripcode = state.trips.at(-1).tripcode;
  run('U006', 'addTripParcel', { tripcode, parcelcode });
  assert.equal(state.trips.at(-1).tripstatus, 'PLANNED');
  rejects(sourceUser, 'tripLoad', { tripcode, parcelcode });
  run('U006', 'tripReady', { tripcode });
  rejects('U006', 'addTripParcel', { tripcode, parcelcode });
  rejects('U006', 'tripDepart', { tripcode });
  run(sourceUser, 'tripLoad', { tripcode, parcelcode });
  run('U006', 'tripDepart', { tripcode });
  const oldFacility = parcel().currentfacilitycode;
  const onRoad = parcel().parcelstatus;
  rejects(destinationUser, 'tripReceive', { tripcode, parcelcode });
  run(destinationUser, 'tripArrive', { tripcode });
  assert.equal(parcel().currentfacilitycode, oldFacility);
  assert.equal(parcel().parcelstatus, onRoad);
  run(destinationUser, 'tripReceive', { tripcode, parcelcode, reconciliationresult: 'MATCHED' });
  assert.equal(parcel().parcelstatus, expectedStatus);
  assert.equal(state.trips.find(trip => trip.tripcode === tripcode).parcels[0].parceltripstatus, 'UNLOADED');
  const receipt = state.receipts.at(-1);
  assert.equal(receipt.tripcode, tripcode);
  assert.equal(receipt.pickuptaskcode, null);
  assert(receipt.receivedat);
  if (expectedReturnStatus) assert.equal(state.returns.find(row => row.parcelcode === parcelcode).returnstatus, expectedReturnStatus);
  rejects(destinationUser, 'tripReceive', { tripcode, parcelcode });
}

leg('RT001', 'U004', 'KHO_DN', '20', 'AT_TRANSIT_FACILITY');
assert.equal(parcel().currentfacilitycode, 'DN01');
rejects('U006', 'assignDelivery', { parcelcode, shipperusercode: 'U007' });
run('KHO_DN', 'sortParcel', { parcelcode });
assert.equal(parcel().nextroutecode, 'RT002');
leg('RT002', 'KHO_DN', 'U005', '21', 'AT_DESTINATION');
assert.equal(parcel().currentfacilitycode, 'HCM01');

// Add reverse legs through the same public action used by the master-data screen.
run('U006', 'saveRoute', { routecode: 'RTHCMDN', sourcefacilitycode: 'HCM01', destinationfacilitycode: 'DN01', distance: 950, estimatedtraveltime: 960, routestatus: 'ACTIVE' });
run('U006', 'saveRoute', { routecode: 'RTDNHN', sourcefacilitycode: 'DN01', destinationfacilitycode: 'HN01', distance: 750, estimatedtraveltime: 780, routestatus: 'ACTIVE' });
run('U001', 'createReturn', { parcelcode, returnreason: 'Khách đề nghị hoàn', returnfacilitycode: 'HN01' });
const returnrequestcode = state.returns.at(-1).returnrequestcode;
rejects('U005', 'sortParcel', { parcelcode: 'UNKNOWN' });
run('U010', 'decideReturn', { returnrequestcode, decision: 'APPROVED' });
rejects('U006', 'departReturn', { returnrequestcode });
rejects('U004', 'receiveReturn', { returnrequestcode });
run('U005', 'sortParcel', { parcelcode });
assert.equal(parcel().nextroutecode, 'RTHCMDN');
leg('RTHCMDN', 'U005', 'KHO_DN', '22', 'RETURN_IN_TRANSIT', 'IN_TRANSIT');
assert.equal(parcel().finalfacilitycode, 'HCM01');
assert.equal(parcel().currentfacilitycode, 'DN01');
run('KHO_DN', 'sortParcel', { parcelcode });
assert.equal(parcel().nextroutecode, 'RTDNHN');
leg('RTDNHN', 'KHO_DN', 'U004', '23', 'AT_RETURN_FACILITY', 'AT_RETURN_FACILITY');
assert.equal(parcel().currentfacilitycode, 'HN01');
assert.equal(parcel().finalfacilitycode, 'HCM01');
run('U004', 'createReturnHandover', { returnrequestcode, recipienttype: 'SHOP', recipientname: 'Shop thử', recipientphone: '0900000000' });
let returnhandovercode = state.returnHandovers.at(-1).returnhandovercode;
rejects('U005', 'confirmReturnHandover', { returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: 'Shop thử' });
rejects('U004', 'confirmReturnHandover', { returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: '' });
run('U004', 'confirmReturnHandover', { returnhandovercode, handoverstatus: 'REJECTED' });
assert.equal(parcel().parcelstatus, 'AT_RETURN_FACILITY');
run('U004', 'createReturnHandover', { returnrequestcode, recipienttype: 'SHOP', recipientname: 'Shop thử' });
returnhandovercode = state.returnHandovers.at(-1).returnhandovercode;
run('U004', 'confirmReturnHandover', { returnhandovercode, handoverstatus: 'CONFIRMED', receivedbyname: 'Đại diện Shop', handoverproof: 'Biên nhận thử' });
assert.equal(parcel().parcelstatus, 'RETURNED');
assert.equal(state.returns.find(row => row.returnrequestcode === returnrequestcode).returnstatus, 'COMPLETED');
rejects('U004', 'confirmReturnHandover', { returnhandovercode, handoverstatus: 'REJECTED' });
const journey = state.tracking.filter(event => event.parcelcode === parcelcode);
assert.equal(journey.filter(event => event.eventtype === 'PARCEL_RECEIVED').length, 5);
assert(journey.some(event => event.eventtype === 'RETURN_HANDOVER_CONFIRMED'));
assert.equal(new Set(state.receipts.map(receipt => receipt.warehousereceiptcode)).size, state.receipts.length);
assert.equal(new Set(state.tracking.map(event => event.trackingeventcode)).size, state.tracking.length);
console.log('Warehouse integration checks passed: immutable transactions, pickup, measured receipt, forward/return transfer legs, status boundaries and handover.');
