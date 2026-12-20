import { nextCode } from './codes.js';
import { conflict } from './errors.js';

export const TERMINAL_PARCEL = ['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'];

// Same rules as shipmentStatus() in fami-ship/dist/core.js.
export function deriveShipmentStatus(statuses) {
  if (!statuses.length) return 'CREATED';
  if (statuses.every(x => x === 'DELIVERED')) return 'DELIVERED';
  if (statuses.every(x => x === 'RETURNED')) return 'RETURNED';
  if (statuses.every(x => x === 'CANCELLED')) return 'CANCELLED';
  if (statuses.every(x => x === 'LOST')) return 'LOST';
  if (statuses.every(x => TERMINAL_PARCEL.includes(x))) return 'COMPLETED_MIXED';
  if (statuses.some(x => x === 'DELIVERED')) return 'PARTIALLY_DELIVERED';
  if (statuses.some(x => x === 'RETURNED')) return 'PARTIALLY_RETURNED';
  if (statuses.every(x => x === 'CREATED')) return 'CREATED';
  return 'IN_PROGRESS';
}

export async function track(client, row) {
  const trackingeventcode = await nextCode(client, 'tracking_events', 'trackingeventcode', 'TE');
  await client.query(`INSERT INTO tracking_events (trackingeventcode, shipmentcode, parcelcode, eventscope, eventtype, previousstatus, newstatus,
    occurredat, performedbyusercode, facilitycode, tripcode, ispublic, note) VALUES ($1,$2,$3,$4,$5,$6,$7,now(),$8,$9,$10,$11,$12)`,
  [trackingeventcode, row.shipmentcode, row.parcelcode ?? null, row.eventscope ?? 'PARCEL', row.newstatus, row.previousstatus ?? null, row.newstatus,
    row.usercode ?? null, row.facilitycode ?? null, row.tripcode ?? null, row.ispublic ?? true, row.note ?? '']);
}

export async function recomputeShipmentStatus(client, shipmentcode, user) {
  const { rows } = await client.query('SELECT shipmentstatus FROM shipments WHERE shipmentcode = $1 FOR UPDATE', [shipmentcode]);
  const statuses = (await client.query('SELECT parcelstatus FROM parcels WHERE shipmentcode = $1', [shipmentcode])).rows.map(r => r.parcelstatus);
  const next = deriveShipmentStatus(statuses);
  const previous = rows[0]?.shipmentstatus;
  if (previous !== next) {
    await client.query(`UPDATE shipments SET shipmentstatus = $2::varchar,
      deliveredat=CASE WHEN $2::varchar='DELIVERED' THEN now() ELSE NULL END WHERE shipmentcode = $1`, [shipmentcode, next]);
    await track(client, { shipmentcode, eventscope: 'SHIPMENT', previousstatus: previous, newstatus: next,
      usercode: user?.usercode, note: 'Hệ thống tổng hợp trạng thái vận đơn' });
  }
  return next;
}

// Mirrors event() in core.js: change parcel status, write tracking, then let the system re-derive shipmentstatus.
export async function setParcelStatus(client, { parcel, status, user, note, ispublic = true, tripcode = null }) {
  const previous = parcel.parcelstatus;
  const { rows } = await client.query('UPDATE parcels SET parcelstatus = $2 WHERE parcelcode = $1 RETURNING currentfacilitycode', [parcel.parcelcode, status]);
  parcel.parcelstatus = status;
  await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, previousstatus: previous, newstatus: status,
    usercode: user.usercode, facilitycode: rows[0].currentfacilitycode, tripcode, ispublic, note });
  await recomputeShipmentStatus(client, parcel.shipmentcode, user);
}

export async function assertNoBlockingIncident(db, parcelcode) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM incidents WHERE parcelcode = $1 AND blocksflow AND incidentstatus NOT IN ('RESOLVED','CLOSED')`, [parcelcode]);
  if (rowCount) throw conflict('Kiện đang có sự cố chặn luồng. Hãy xử lý sự cố trước.');
}
