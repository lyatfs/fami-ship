import { PAGE_ACCESS, ROLES, pagePermission } from './access.js';
import { loadUserProfile } from './users.js';

const iso = v => (v instanceof Date ? v.toISOString() : v);
const clean = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, iso(v)]));
const all = async (db, sql) => (await db.query(sql)).rows.map(clean);

// Rebuilds the frontend's in-memory state (same shape as createSeed()) from the database.
// Used by dashboard and report endpoints, which port their logic directly from the frontend.
export async function loadSnapshot(db) {
  const users = [];
  for (const { usercode } of (await db.query('SELECT usercode FROM users ORDER BY usercode')).rows) users.push(await loadUserProfile(db, usercode));
  const granted = new Set((await db.query('SELECT rolecode, permissioncode FROM role_permissions')).rows.map(r => `${r.rolecode}|${r.permissioncode}`));
  const rolePermissions = Object.fromEntries(ROLES.map(role => [role, Object.fromEntries(Object.keys(PAGE_ACCESS)
    .filter(p => PAGE_ACCESS[p].includes(role)).map(p => [p, granted.has(`${role}|${pagePermission(p)}`)]))]));

  const pickupParcels = await all(db, 'SELECT * FROM pickup_task_parcels');
  const tripParcels = await all(db, 'SELECT * FROM trip_parcels ORDER BY position, parcelcode');
  const cashDetails = await all(db, 'SELECT * FROM cash_handover_details');
  const settlementDetails = await all(db, 'SELECT * FROM settlement_details');
  const by = (rows, key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) || []), r]), new Map());
  const pp = by(pickupParcels, 'pickuptaskcode');
  const tp = by(tripParcels, 'tripcode');
  const cd = by(cashDetails, 'cashhandovercode');
  const sd = by(settlementDetails, 'settlementcode');

  return {
    version: 2,
    users,
    shops: await all(db, 'SELECT * FROM shops ORDER BY shopcode'),
    facilities: await all(db, 'SELECT * FROM facilities ORDER BY facilitycode'),
    serviceAreas: await all(db, 'SELECT * FROM service_areas ORDER BY serviceareacode'),
    routes: await all(db, 'SELECT * FROM routes ORDER BY routecode'),
    vehicles: await all(db, 'SELECT * FROM vehicles ORDER BY vehiclecode'),
    shipments: await all(db, 'SELECT * FROM shipments ORDER BY shipmentcode'),
    parcels: await all(db, 'SELECT * FROM parcels ORDER BY parcelcode'),
    tracking: await all(db, 'SELECT * FROM tracking_events ORDER BY occurredat, trackingeventcode'),
    pickupTasks: (await all(db, 'SELECT * FROM pickup_tasks ORDER BY pickuptaskcode')).map(t => ({ ...t, parcelcodes: (pp.get(t.pickuptaskcode) || []).map(x => x.parcelcode) })),
    pickupTaskParcels: pickupParcels,
    receipts: await all(db, 'SELECT * FROM warehouse_receipts ORDER BY warehousereceiptcode'),
    trips: (await all(db, 'SELECT * FROM trips ORDER BY tripcode')).map(t => ({ ...t, parcels: tp.get(t.tripcode) || [] })),
    tripParcels,
    deliveryTasks: await all(db, 'SELECT * FROM delivery_tasks ORDER BY deliverytaskcode'),
    deliveryAttempts: await all(db, 'SELECT * FROM delivery_attempts ORDER BY deliveryattemptcode'),
    returns: await all(db, 'SELECT * FROM return_requests ORDER BY returnrequestcode'),
    returnHandovers: await all(db, 'SELECT * FROM return_handovers ORDER BY returnhandovercode'),
    incidents: await all(db, 'SELECT * FROM incidents ORDER BY incidentcode'),
    codTransactions: await all(db, 'SELECT * FROM cod_transactions ORDER BY codtransactioncode'),
    cashHandovers: (await all(db, 'SELECT * FROM cash_handovers ORDER BY cashhandovercode')).map(h => ({ ...h, details: cd.get(h.cashhandovercode) || [] })),
    settlements: (await all(db, 'SELECT * FROM settlements ORDER BY settlementcode')).map(s => ({ ...s, details: sd.get(s.settlementcode) || [] })),
    rolePermissions,
    audit: [],
  };
}

// Synchronous ports of canView() and inScope() from core.js, evaluated against a snapshot.
export function canViewIn(state, user, page) {
  if (!user || user.accountstatus !== 'ACTIVE') return false;
  if (!PAGE_ACCESS[page]?.includes(user.role)) return false;
  return state.rolePermissions?.[user.role]?.[page] !== false;
}

export function inScopeIn(state, user, parcel) {
  if (!parcel || !user) return false;
  const shipment = state.shipments.find(s => s.shipmentcode === parcel.shipmentcode);
  if (user.role === 'SHOP') return user.shops.includes(shipment?.shopcode);
  if (user.role === 'PICKUP') return state.pickupTasks.some(t => t.parcelcodes.includes(parcel.parcelcode) && t.assignedusercode === user.usercode);
  if (user.role === 'SHIPPER') return state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && t.shipperusercode === user.usercode);
  if (user.role === 'WAREHOUSE') return user.facilities.includes(parcel.currentfacilitycode);
  if (user.role === 'DISPATCH') return user.facilities.includes(parcel.currentfacilitycode) || user.facilities.includes(parcel.finalfacilitycode)
    || (!parcel.currentfacilitycode && user.areas.includes(shipment?.pickupprovincecode));
  return ['ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role);
}
