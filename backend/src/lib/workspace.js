import { inScopeIn } from './snapshot.js';

// Read model for the existing UI. Rows are selected by the authenticated profile;
// the browser never receives the unrestricted database snapshot.
export function workspaceFor(state, user) {
  const parcelCodes = new Set(state.parcels.filter(p => inScopeIn(state, user, p)).map(p => p.parcelcode));
  if (user.role === 'WAREHOUSE') {
    const incomingTrips = state.trips.filter(t => {
      const route = state.routes.find(r => r.routecode === t.routecode);
      return user.facilities.includes(route?.destinationfacilitycode) && ['DEPARTED', 'ARRIVED'].includes(t.tripstatus);
    });
    for (const trip of incomingTrips) for (const part of trip.parcels) {
      if (part.parceltripstatus !== 'REMOVED') parcelCodes.add(part.parcelcode);
    }
    for (const request of state.returns) {
      if (user.facilities.includes(request.returnfacilitycode) && !['REJECTED', 'CANCELLED'].includes(request.returnstatus)) parcelCodes.add(request.parcelcode);
    }
  }
  const parcels = state.parcels.filter(p => parcelCodes.has(p.parcelcode));
  const shipmentCodes = new Set(parcels.map(p => p.shipmentcode));
  const pickupTasks = state.pickupTasks.filter(t => shipmentCodes.has(t.shipmentcode)
    && (user.role !== 'PICKUP' || t.assignedusercode === user.usercode));
  const pickupCodes = new Set(pickupTasks.map(t => t.pickuptaskcode));
  const trips = state.trips.filter(t => {
    if (t.parcels.some(p => parcelCodes.has(p.parcelcode))) return true;
    if (!['WAREHOUSE', 'DISPATCH', 'MANAGER', 'ADMIN'].includes(user.role)) return false;
    const route = state.routes.find(r => r.routecode === t.routecode);
    return user.role === 'MANAGER' || user.role === 'ADMIN'
      || user.facilities.includes(route?.sourcefacilitycode) || user.facilities.includes(route?.destinationfacilitycode);
  }).map(t => ({ ...t, parcels: t.parcels.filter(p => parcelCodes.has(p.parcelcode)) }));
  const tripCodes = new Set(trips.map(t => t.tripcode));
  const deliveryTasks = state.deliveryTasks.filter(t => parcelCodes.has(t.parcelcode)
    && (user.role !== 'SHIPPER' || t.shipperusercode === user.usercode));
  const deliveryCodes = new Set(deliveryTasks.map(t => t.deliverytaskcode));
  const returns = state.returns.filter(r => parcelCodes.has(r.parcelcode));
  const returnCodes = new Set(returns.map(r => r.returnrequestcode));
  const codTransactions = state.codTransactions.filter(c => shipmentCodes.has(c.shipmentcode)
    && (user.role !== 'SHIPPER' || c.shipperusercode === user.usercode));
  const codCodes = new Set(codTransactions.map(c => c.codtransactioncode));
  const cashHandovers = state.cashHandovers.filter(h => user.role === 'SHIPPER'
    ? h.shipperusercode === user.usercode : h.details.some(d => codCodes.has(d.codtransactioncode)))
    .map(h => ({ ...h, details: h.details.filter(d => codCodes.has(d.codtransactioncode)) }));
  const settlements = state.settlements.filter(s => user.role === 'SHOP' ? user.shops.includes(s.shopcode)
    : s.details.some(d => shipmentCodes.has(d.shipmentcode)))
    .map(s => ({ ...s, details: s.details.filter(d => shipmentCodes.has(d.shipmentcode)) }));
  const visibleUsers = new Set([user.usercode]);
  for (const task of pickupTasks) visibleUsers.add(task.assignedusercode);
  for (const task of deliveryTasks) { visibleUsers.add(task.shipperusercode); visibleUsers.add(task.assignedbyusercode); }
  const users = state.users.filter(u => visibleUsers.has(u.usercode)).map(u => u.usercode === user.usercode ? u : {
    usercode: u.usercode, fullname: u.fullname, role: u.role, accountstatus: u.accountstatus,
    shops: [], facilities: [], areas: [],
  });
  return {
    version: 2,
    users,
    shops: user.role === 'SHOP' ? state.shops.filter(s => user.shops.includes(s.shopcode))
      : ['ADMIN', 'DISPATCH', 'MANAGER', 'ACCOUNTANT'].includes(user.role) ? state.shops
        : state.shops.map(s => ({ shopcode: s.shopcode, shopname: s.shopname, cooperationstatus: s.cooperationstatus })),
    facilities: state.facilities,
    serviceAreas: state.serviceAreas,
    routes: state.routes,
    vehicles: state.vehicles,
    shipments: state.shipments.filter(s => shipmentCodes.has(s.shipmentcode)),
    parcels,
    tracking: state.tracking.filter(e => shipmentCodes.has(e.shipmentcode) && (!e.parcelcode || parcelCodes.has(e.parcelcode))),
    pickupTasks,
    pickupTaskParcels: state.pickupTaskParcels.filter(p => pickupCodes.has(p.pickuptaskcode) && parcelCodes.has(p.parcelcode)),
    receipts: state.receipts.filter(r => (parcelCodes.has(r.parcelcode)
      || !r.parcelcode && (['MANAGER','ADMIN'].includes(user.role) || user.facilities.includes(r.facilitycode)))
      && (user.role !== 'WAREHOUSE' || user.facilities.includes(r.facilitycode))),
    trips,
    tripParcels: state.tripParcels.filter(p => tripCodes.has(p.tripcode) && parcelCodes.has(p.parcelcode)),
    deliveryTasks,
    deliveryAttempts: state.deliveryAttempts.filter(a => deliveryCodes.has(a.deliverytaskcode)),
    returns,
    returnHandovers: state.returnHandovers.filter(h => returnCodes.has(h.returnrequestcode)),
    incidents: state.incidents.filter(i => parcelCodes.has(i.parcelcode)),
    codTransactions: codTransactions.filter(() => ['SHIPPER', 'ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role)),
    cashHandovers: ['SHIPPER', 'ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role) ? cashHandovers : [],
    settlements: ['SHOP', 'ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role) ? settlements : [],
    rolePermissions: { [user.role]: state.rolePermissions[user.role] },
    audit: [],
  };
}
