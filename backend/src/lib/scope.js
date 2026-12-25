import { notFound } from './errors.js';

// SQL equivalent of inScope() in fami-ship/dist/core.js for a parcel aliased as `alias`.
// `offset` is the number of parameters already used by the surrounding query.
export function parcelScope(user, alias = 'p', offset = 0) {
  const n = i => `$${offset + i}`;
  switch (user.role) {
    case 'SHOP':
      return { sql: `EXISTS (SELECT 1 FROM shipments ss WHERE ss.shipmentcode = ${alias}.shipmentcode AND ss.shopcode = ANY(${n(1)}))`, params: [user.shops] };
    case 'PICKUP':
    case 'SHIPPER': {
      const pickup = `EXISTS (SELECT 1 FROM pickup_task_parcels sp JOIN pickup_tasks st ON st.pickuptaskcode = sp.pickuptaskcode
        WHERE sp.parcelcode = ${alias}.parcelcode AND st.assignedusercode = ${n(1)})`;
      const delivery = `EXISTS (SELECT 1 FROM delivery_tasks sd WHERE sd.parcelcode = ${alias}.parcelcode AND sd.shipperusercode = ${n(1)})`;
      const sql = user.role === 'PICKUP' ? pickup : user.pickupenabled ? `(${pickup} OR ${delivery})` : delivery;
      return { sql, params: [user.usercode] };
    }
    case 'WAREHOUSE':
      return { sql: `${alias}.currentfacilitycode = ANY(${n(1)})`, params: [user.facilities] };
    case 'DISPATCH':
      // Parcels not yet at any facility (new orders) belong to the dispatcher of the pickup province.
      return { sql: `(${alias}.currentfacilitycode = ANY(${n(1)}) OR ${alias}.finalfacilitycode = ANY(${n(1)})
        OR (${alias}.currentfacilitycode IS NULL AND EXISTS (SELECT 1 FROM shipments ss WHERE ss.shipmentcode = ${alias}.shipmentcode
          AND ss.pickupprovincecode = ANY(${n(2)}))))`, params: [user.facilities, user.areas] };
    case 'ACCOUNTANT': case 'MANAGER': case 'ADMIN':
      return { sql: 'TRUE', params: [] };
    default:
      return { sql: 'FALSE', params: [] };
  }
}

export async function lockParcel(client, parcelcode) {
  const { rows } = await client.query('SELECT * FROM parcels WHERE parcelcode = $1 FOR UPDATE', [parcelcode]);
  if (!rows[0]) throw notFound('Kiện không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

export async function isParcelInScope(db, user, parcelcode) {
  const scope = parcelScope(user, 'p', 1);
  const { rowCount } = await db.query(`SELECT 1 FROM parcels p WHERE p.parcelcode = $1 AND ${scope.sql}`, [parcelcode, ...scope.params]);
  return rowCount > 0;
}

export async function assertParcelInScope(db, user, parcelcode) {
  if (!(await isParcelInScope(db, user, parcelcode))) throw notFound('Dữ liệu nằm ngoài phạm vi được phân công.');
}
