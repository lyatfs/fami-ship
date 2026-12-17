import { nextCode } from '../../lib/codes.js';
import { notFound } from '../../lib/errors.js';
import { paged } from '../../lib/list.js';

// Sum of money collected on successful attempts for every parcel of a shipment.
export async function collectedForShipment(client, shipmentcode) {
  const { rows } = await client.query(`SELECT coalesce(sum(a.amountcollected), 0) AS n FROM delivery_attempts a
    JOIN delivery_tasks t ON t.deliverytaskcode = a.deliverytaskcode JOIN parcels p ON p.parcelcode = t.parcelcode
    WHERE a.deliveryresult = 'SUCCESS' AND p.shipmentcode = $1`, [shipmentcode]);
  return rows[0].n;
}

// Mirrors codAfterDelivery() in core.js: one COD per shipment, only once every parcel is delivered.
export async function recordCodAfterDelivery(client, { shipmentcode, task, attempt }) {
  const shipment = (await client.query('SELECT shipmentstatus, codamount FROM shipments WHERE shipmentcode = $1', [shipmentcode])).rows[0];
  const existing = (await client.query('SELECT * FROM cod_transactions WHERE shipmentcode = $1', [shipmentcode])).rows[0];
  if (existing) return existing;
  if (shipment.shipmentstatus !== 'DELIVERED' || Number(shipment.codamount) <= 0) return null;
  const collected = await collectedForShipment(client, shipmentcode);
  const codtransactioncode = await nextCode(client, 'cod_transactions', 'codtransactioncode', 'COD');
  const { rows } = await client.query(`INSERT INTO cod_transactions (codtransactioncode, shipmentcode, deliverytaskcode, deliveryattemptcode, amountrequired,
    amountcollected, collectionmethod, collectedat, shipperusercode, collectionstatus) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
  [codtransactioncode, shipmentcode, task.deliverytaskcode, attempt.deliveryattemptcode, shipment.codamount, collected, attempt.collectionmethod,
    attempt.collectedat, task.shipperusercode, collected >= shipment.codamount ? 'COLLECTED' : 'PARTIALLY_COLLECTED']);
  return rows[0];
}

const COD_SELECT = `SELECT c.*, s.shopcode,
  c.amountcollected - coalesce((SELECT sum(d.allocatedamount) FROM cash_handover_details d WHERE d.codtransactioncode = c.codtransactioncode), 0) AS outstanding
  FROM cod_transactions c JOIN shipments s ON s.shipmentcode = c.shipmentcode`;

function codWhere(user, params) {
  if (user.role === 'SHIPPER') { params.push(user.usercode); return `c.shipperusercode = $${params.length}`; }
  return 'TRUE';
}

export async function listCod(db, user, filters) {
  const params = [];
  let where = codWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND c.collectionstatus = $${params.length}`; }
  if (filters.shopcode) { params.push(filters.shopcode); where += ` AND s.shopcode = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (c.codtransactioncode ILIKE $${params.length} OR c.shipmentcode ILIKE $${params.length})`; }
  return paged(db, `${COD_SELECT} WHERE ${where}`, params, { orderBy: 'collectedat DESC NULLS LAST, codtransactioncode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getCod(db, user, code) {
  const params = [code];
  const where = codWhere(user, params);
  const { rows } = await db.query(`${COD_SELECT} WHERE c.codtransactioncode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Giao dịch COD không tồn tại hoặc ngoài phạm vi.');
  rows[0].allocations = (await db.query(`SELECT d.*, h.handoverstatus, h.submittedat FROM cash_handover_details d
    JOIN cash_handovers h USING (cashhandovercode) WHERE d.codtransactioncode = $1 ORDER BY h.submittedat`, [code])).rows;
  return rows[0];
}
