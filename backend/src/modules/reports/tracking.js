import { notFound } from '../../lib/errors.js';

// Public lookup for receivers: shipment or parcel code in, public milestones out. No names, phones or addresses.
export async function publicTracking(db, code) {
  const { rows } = await db.query(`SELECT s.shipmentcode, s.shipmentstatus, s.deliveryprovincecode FROM shipments s
    WHERE s.shipmentcode = $1 OR s.shipmentcode = (SELECT shipmentcode FROM parcels WHERE parcelcode = $1)`, [String(code)]);
  if (!rows[0]) throw notFound('Không tìm thấy vận đơn.');
  const shipment = rows[0];
  const parcels = (await db.query('SELECT parcelcode, parcelstatus FROM parcels WHERE shipmentcode = $1 ORDER BY parcelcode', [shipment.shipmentcode])).rows;
  const events = (await db.query(`SELECT eventtype, newstatus, occurredat, facilitycode, note, parcelcode FROM tracking_events
    WHERE shipmentcode = $1 AND ispublic ORDER BY occurredat, trackingeventcode`, [shipment.shipmentcode])).rows;
  return { ...shipment, parcels, events };
}
