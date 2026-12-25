import { parcelScope } from './scope.js';
import { PAGE_ACCESS, viewablePages } from './access.js';
import { invalid } from './errors.js';

// Page by shipment, never by parcel. Include incoming loads for destination
// warehouse staff before unloading changes the parcel's current facility.
export async function workspaceFor(db, user, query = {}) {
  const { sql, params } = parcelScope(user);
  const bind = value => '$' + params.push(value);
  const limit = Number(query.limit ?? 200);
  const after = query.after ?? '';
  if (!Number.isInteger(limit) || limit < 1 || limit > 250 || typeof after !== 'string' || after.length > 32)
    throw invalid('Con trỏ hoặc kích thước trang không hợp lệ.');
  const pages = await viewablePages(db,user);
  const allowed = page => pages.includes(page);
  const role = user.role;
  const first = !after;
  const facilities = bind(user.facilities) + '::varchar[]';
  const actor = bind(user.usercode);
  const shops = bind(user.shops) + '::varchar[]';
  const incoming = role === 'WAREHOUSE' ? ` OR p.parcelcode IN (
    SELECT tp.parcelcode FROM trip_parcels tp JOIN trips t USING(tripcode) JOIN routes r USING(routecode)
    WHERE r.destinationfacilitycode=ANY(${facilities}) AND t.tripstatus IN ('DEPARTED','ARRIVED') AND tp.parceltripstatus <> 'REMOVED'
    UNION SELECT parcelcode FROM return_requests WHERE returnfacilitycode=ANY(${facilities}) AND returnstatus NOT IN ('REJECTED','CANCELLED'))` : '';
  const pack = select => `coalesce((SELECT json_agg(item) FROM (${select}) item),'[]'::json)`;
  const shopColumns = ['SHOP','ADMIN','DISPATCH','MANAGER','ACCOUNTANT'].includes(role)
    ? '*' : 'shopcode,shopname,cooperationstatus';
  let history = '';
  if (query.history === 'none') history = ' AND FALSE';
  if (query.history === 'reviews') history = " AND eventtype='RECEIPT_REVIEW_NOTED'";
  if (typeof query.shipment === 'string') history = ' AND shipmentcode=' + bind(query.shipment);
  if (typeof query.return === 'string') history = ' AND parcelcode IN (SELECT parcelcode FROM returns WHERE returnrequestcode=' + bind(query.return) + ')';
  const { rows:[{ result }] } = await db.query(`
  WITH pool AS NOT MATERIALIZED (
    SELECT p.parcelcode,p.shipmentcode FROM parcels p
    WHERE p.shipmentcode > ${bind(after)} AND (${sql}${incoming})
  ), keys AS (SELECT DISTINCT shipmentcode FROM pool ORDER BY shipmentcode LIMIT ${limit+1}),
  orders AS (SELECT shipmentcode FROM keys ORDER BY shipmentcode LIMIT ${limit}),
  parts AS (SELECT parcelcode FROM pool JOIN orders USING(shipmentcode)),
  pick AS (SELECT * FROM pickup_tasks WHERE shipmentcode IN (SELECT shipmentcode FROM orders)
    AND (${!['PICKUP','SHIPPER'].includes(role)} OR assignedusercode=${actor})),
  picked AS (SELECT * FROM pickup_task_parcels WHERE pickuptaskcode IN (SELECT pickuptaskcode FROM pick) AND parcelcode IN (SELECT parcelcode FROM parts)),
  loads AS (SELECT * FROM trip_parcels WHERE parcelcode IN (SELECT parcelcode FROM parts)),
  deliveries AS (SELECT * FROM delivery_tasks WHERE parcelcode IN (SELECT parcelcode FROM parts)
    AND (${role !== 'SHIPPER'} OR shipperusercode=${actor})),
  returns AS (SELECT * FROM return_requests WHERE parcelcode IN (SELECT parcelcode FROM parts)),
  cod AS (SELECT * FROM cod_transactions WHERE ${allowed('cod')} AND shipmentcode IN (SELECT shipmentcode FROM orders)
    AND (${role !== 'SHIPPER'} OR shipperusercode=${actor})),
  allocations AS (SELECT * FROM cash_handover_details WHERE ${allowed('cash')} AND codtransactioncode IN (SELECT codtransactioncode FROM cod)),
  details AS (SELECT * FROM settlement_details WHERE ${allowed('settlements')} AND shipmentcode IN (SELECT shipmentcode FROM orders))
  SELECT json_build_object(
    'next', CASE WHEN (SELECT count(*) FROM keys) > ${limit} THEN (SELECT max(shipmentcode) FROM orders) END,
    'users',${pack(`SELECT u.usercode,u.fullname,u.accountstatus,
      (SELECT rolecode FROM user_roles WHERE usercode=u.usercode ORDER BY rolecode LIMIT 1) AS role
      FROM users u WHERE u.usercode IN (SELECT assignedusercode FROM pick UNION SELECT shipperusercode FROM deliveries
        UNION SELECT assignedbyusercode FROM deliveries) AND u.usercode<>${actor}`)},
    'shops',${pack(`SELECT ${shopColumns} FROM shops WHERE ${first} AND (${role!=='SHOP'} OR shopcode=ANY(${shops})) ORDER BY shopcode`)},
    'facilities',${pack(`SELECT * FROM facilities WHERE ${first} ORDER BY facilitycode`)},
    'routes',${pack(`SELECT * FROM routes WHERE ${first} ORDER BY routecode`)},
    'vehicles',${pack(`SELECT * FROM vehicles WHERE ${first} ORDER BY vehiclecode`)},
    'serviceAreas',${pack(`SELECT * FROM service_areas WHERE ${first} ORDER BY serviceareacode`)},
    'shipments',${pack('SELECT s.* FROM shipments s JOIN orders USING(shipmentcode) ORDER BY shipmentcode')},
    'parcels',${pack('SELECT p.* FROM parcels p JOIN parts USING(parcelcode) ORDER BY parcelcode')},
    'tracking',${pack('SELECT * FROM tracking_events WHERE shipmentcode IN (SELECT shipmentcode FROM orders) AND (parcelcode IS NULL OR parcelcode IN (SELECT parcelcode FROM parts))' + history + ' ORDER BY occurredat,trackingeventcode')},
    'pickupTasks',${pack('SELECT * FROM pick ORDER BY pickuptaskcode')},
    'pickupTaskParcels',${pack('SELECT * FROM picked ORDER BY pickuptaskcode,parcelcode')},
    'receipts',${pack(`SELECT * FROM warehouse_receipts WHERE (parcelcode IN (SELECT parcelcode FROM parts) OR
      (${first} AND parcelcode IS NULL AND (${['ADMIN','MANAGER'].includes(role)} OR facilitycode=ANY(${facilities}))))
      AND (${role!=='WAREHOUSE'} OR facilitycode=ANY(${facilities})) ORDER BY warehousereceiptcode`)},
    'trips',${pack(`SELECT t.* FROM trips t JOIN routes r USING(routecode) WHERE tripcode IN (SELECT tripcode FROM loads)
      OR (${first && ['ADMIN','MANAGER','DISPATCH','WAREHOUSE'].includes(role)} AND
        (${['MANAGER','ADMIN'].includes(role)} OR r.sourcefacilitycode=ANY(${facilities}) OR r.destinationfacilitycode=ANY(${facilities}))
        AND NOT EXISTS (SELECT 1 FROM trip_parcels x JOIN pool p USING(parcelcode) WHERE x.tripcode=t.tripcode))
      ORDER BY tripcode`)},
    'tripParcels',${pack('SELECT * FROM loads ORDER BY position,parcelcode')},
    'deliveryTasks',${pack('SELECT * FROM deliveries ORDER BY deliverytaskcode')},
    'deliveryAttempts',${pack('SELECT * FROM delivery_attempts WHERE deliverytaskcode IN (SELECT deliverytaskcode FROM deliveries) ORDER BY deliveryattemptcode')},
    'returns',${pack('SELECT * FROM returns ORDER BY returnrequestcode')},
    'returnHandovers',${pack('SELECT * FROM return_handovers WHERE returnrequestcode IN (SELECT returnrequestcode FROM returns) ORDER BY returnhandovercode')},
    'incidents',${pack('SELECT * FROM incidents WHERE parcelcode IN (SELECT parcelcode FROM parts) ORDER BY incidentcode')},
    'codTransactions',${pack('SELECT * FROM cod ORDER BY codtransactioncode')},
    'cashHandovers',${pack(`SELECT h.* FROM cash_handovers h WHERE cashhandovercode IN (SELECT cashhandovercode FROM allocations)
      AND (${role!=='SHIPPER'} OR shipperusercode=${actor}) ORDER BY cashhandovercode`)},
    'allocations',${pack('SELECT * FROM allocations')},
    'settlements',${pack(`SELECT s.*, (SELECT row_to_json(a) FROM payout_attempts a WHERE a.settlementcode=s.settlementcode
      ORDER BY requestedat DESC LIMIT 1) AS payout FROM settlements s
      WHERE settlementcode IN (SELECT settlementcode FROM details) AND (${role!=='SHOP'} OR shopcode=ANY(${shops})) ORDER BY settlementcode`)},
    'details',${pack('SELECT * FROM details ORDER BY shipmentcode')}
  ) AS result`,params);

  const link = (parents, children, id, key, map = x => x) => {
    const index = new Map(parents.map(row => [row[id], row[key] = []]));
    for (const row of children) index.get(row[id])?.push(map(row));
  };
  link(result.trips, result.tripParcels, 'tripcode', 'parcels');
  link(result.pickupTasks, result.pickupTaskParcels, 'pickuptaskcode', 'parcelcodes', p => p.parcelcode);
  link(result.cashHandovers, result.allocations, 'cashhandovercode', 'details');
  link(result.settlements, result.details, 'settlementcode', 'details');
  delete result.details;
  delete result.allocations;
  result.users = [user,...result.users.map(u => ({...u,shops:[],facilities:[],areas:[]}))];
  return { version:2, ...result, audit:[], rolePermissions:{ [role]:Object.fromEntries(Object.keys(PAGE_ACCESS).map(p => [p,allowed(p)])) } };
}
