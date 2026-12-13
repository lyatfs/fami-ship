export const ROLES = [
  'SHOP',
  'PICKUP',
  'WAREHOUSE',
  'DISPATCH',
  'SHIPPER',
  'ACCOUNTANT',
  'MANAGER',
  'ADMIN',
];

export const PAGE_ACCESS = {
  overview: ROLES,
  shipments: ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'ACCOUNTANT', 'MANAGER', 'ADMIN'],
  pickups: ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'MANAGER'],
  warehouse: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  inventory: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  trips: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  deliveries: ['SHIPPER', 'DISPATCH', 'MANAGER'],
  returns: ['SHOP', 'WAREHOUSE', 'DISPATCH', 'MANAGER'],
  incidents: ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER'],
  cod: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'],
  cash: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'],
  settlements: ['SHOP', 'ACCOUNTANT', 'MANAGER'],
  reports: ['SHOP', 'DISPATCH', 'ACCOUNTANT', 'MANAGER'],
  users: ['ADMIN'],
  permissions: ['ADMIN'],
  scopes: ['ADMIN'],
  tracking: ROLES,
};

export function canView(user, page, state) {
  if (!user || user.accountstatus !== 'ACTIVE') return false;
  if (!PAGE_ACCESS[page]?.includes(user.role)) return false;
  const overrides = state?.rolePermissions?.[user.role];
  return overrides && page in overrides ? !!overrides[page] : true;
}

export function shipmentOf(state, parcel) {
  return state.shipments.find((s) => s.shipmentcode === parcel.shipmentcode);
}

export function inScope(state, user, parcel) {
  if (!parcel || !user) return false;
  const shipment = shipmentOf(state, parcel);
  if (user.role === 'SHOP') return user.shops.includes(shipment?.shopcode);
  if (user.role === 'PICKUP')
    return state.pickupTasks.some(
      (t) => t.parcelcodes.includes(parcel.parcelcode) && t.assignedusercode === user.usercode,
    );
  if (user.role === 'SHIPPER')
    return state.deliveryTasks.some(
      (t) => t.parcelcode === parcel.parcelcode && t.shipperusercode === user.usercode,
    );
  if (user.role === 'WAREHOUSE') return user.facilities.includes(parcel.currentfacilitycode);
  if (user.role === 'DISPATCH')
    return (
      user.facilities.includes(parcel.currentfacilitycode) ||
      user.facilities.includes(parcel.finalfacilitycode)
    );
  return ['ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role);
}

export function visibleShipments(state, user) {
  return state.shipments.filter((s) =>
    state.parcels.some((p) => p.shipmentcode === s.shipmentcode && inScope(state, user, p)),
  );
}

export function visibleParcels(state, user) {
  return state.parcels.filter((p) => inScope(state, user, p));
}

export function visibleByParcel(state, user, rows, key = 'parcelcode') {
  return rows.filter((row) =>
    inScope(
      state,
      user,
      state.parcels.find((p) => p.parcelcode === row[key]),
    ),
  );
}
