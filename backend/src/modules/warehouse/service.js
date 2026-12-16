import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel } from '../../lib/scope.js';
import { setParcelStatus } from '../../lib/events.js';
import { paged, positive, text } from '../../lib/list.js';

const RESULTS = ['MATCHED', 'MISSING', 'EXTRA', 'WRONG_CODE', 'WRONG_FACILITY', 'DAMAGED', 'PENDING_REVIEW'];
const ARRIVING = ['PICKED_UP', 'IN_TRANSIT', 'AT_TRANSIT_FACILITY', 'DELIVERY_FAILED'];
const HELD = ['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION'];

function facilityWhere(user, params, column = 'r.facilitycode') {
  if (['MANAGER', 'ADMIN', 'ACCOUNTANT'].includes(user.role)) return 'TRUE';
  params.push(user.facilities);
  return `${column} = ANY($${params.length})`;
}

export async function listReceipts(db, user, filters) {
  const params = [];
  let where = facilityWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND r.reconciliationresult = $${params.length}`; }
  if (filters.facilitycode) { params.push(filters.facilitycode); where += ` AND r.facilitycode = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (r.warehousereceiptcode ILIKE $${params.length} OR r.parcelcode ILIKE $${params.length})`; }
  return paged(db, `SELECT r.* FROM warehouse_receipts r WHERE ${where}`, params, { orderBy: 'receivedat DESC, warehousereceiptcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getReceipt(db, user, code) {
  const params = [code];
  const where = facilityWhere(user, params);
  const { rows } = await db.query(`SELECT r.* FROM warehouse_receipts r WHERE r.warehousereceiptcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Phiếu nhận không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

async function insertReceipt(client, row) {
  const warehousereceiptcode = await nextCode(client, 'warehouse_receipts', 'warehousereceiptcode', 'PN');
  const { rows } = await client.query(`INSERT INTO warehouse_receipts (warehousereceiptcode, parcelcode, facilitycode, pickuptaskcode, tripcode, confirmedbyusercode,
    receivedat, parcelcondition, reconciliationresult, discrepancydescription, actualweight) VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8,$9,$10) RETURNING *`,
  [warehousereceiptcode, row.parcelcode, row.facilitycode, row.pickuptaskcode ?? null, row.tripcode ?? null, row.confirmedbyusercode,
    row.parcelcondition, row.reconciliationresult, row.discrepancydescription ?? '', row.actualweight ?? null]);
  return rows[0];
}
export { insertReceipt };

const arrivalStatus = (parcel, facilitycode, fromPickup) =>
  fromPickup ? 'AT_SOURCE_FACILITY' : facilitycode === parcel.finalfacilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY';

// Mirrors receiptConfirm in core.js.
export async function receiptConfirm({ client, user, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const parcel = await lockParcel(client, p.parcelcode);
  if (!user.facilities.includes(p.facilitycode)) throw notFound('Kho ngoài phạm vi của bạn.');
  if (!ARRIVING.includes(parcel.parcelstatus)) throw conflict('Kiện không chờ tiếp nhận tại bước này.');
  const result = p.reconciliationresult || 'MATCHED';
  if (!RESULTS.includes(result)) throw invalid('Kết quả đối chiếu không hợp lệ.');
  const actualweight = p.actualweight ? positive(p.actualweight, 'Khối lượng thực tế') : null;

  const pickup = (await client.query(`SELECT t.* FROM pickup_tasks t JOIN pickup_task_parcels x USING (pickuptaskcode)
    WHERE x.parcelcode = $1 ORDER BY (t.taskstatus = 'PICKED_UP') DESC, t.pickuptaskcode DESC LIMIT 1 FOR UPDATE OF t`, [parcel.parcelcode])).rows[0];
  const trip = (await client.query(`SELECT t.*, r.destinationfacilitycode FROM trips t JOIN trip_parcels tp USING (tripcode) JOIN routes r USING (routecode)
    WHERE tp.parcelcode = $1 AND t.tripstatus = 'ARRIVED' ORDER BY t.tripcode DESC LIMIT 1`, [parcel.parcelcode])).rows[0];

  if (parcel.parcelstatus === 'PICKED_UP' && (!pickup || pickup.handoverstatus !== 'HANDED_OVER' || pickup.sourcefacilitycode !== p.facilitycode))
    throw conflict('Nhân viên lấy phải bàn giao đúng kho trước.');
  if (parcel.parcelstatus === 'DELIVERY_FAILED' && p.facilitycode !== parcel.finalfacilitycode) throw conflict('Kiện giao thất bại phải về đúng kho đích.');
  if (parcel.parcelstatus === 'IN_TRANSIT' && (!trip || trip.destinationfacilitycode !== p.facilitycode)) throw conflict('Chuyến chưa đến đúng kho nhận.');

  const fromPickup = parcel.parcelstatus === 'PICKED_UP';
  const fromTrip = parcel.parcelstatus === 'IN_TRANSIT';
  const receipt = await insertReceipt(client, { parcelcode: parcel.parcelcode, facilitycode: p.facilitycode, pickuptaskcode: fromPickup ? pickup.pickuptaskcode : null,
    tripcode: fromTrip ? trip.tripcode : null, confirmedbyusercode: user.usercode, parcelcondition: result === 'DAMAGED' ? 'DAMAGED' : 'NORMAL',
    reconciliationresult: result, discrepancydescription: text(p.discrepancydescription), actualweight });

  if (result === 'MATCHED' || result === 'DAMAGED') {
    await client.query(`UPDATE parcels SET currentfacilitycode = $2, parcelcondition = CASE WHEN $3 THEN 'DAMAGED' ELSE parcelcondition END,
      actualweight = coalesce($4, actualweight), measuredbyusercode = CASE WHEN $4::numeric IS NULL THEN measuredbyusercode ELSE $5 END,
      measuredat = CASE WHEN $4::numeric IS NULL THEN measuredat ELSE now() END WHERE parcelcode = $1`,
    [parcel.parcelcode, p.facilitycode, result === 'DAMAGED', actualweight, user.usercode]);
    if (fromPickup) await client.query(`UPDATE pickup_tasks SET handoverstatus = 'CONFIRMED' WHERE pickuptaskcode = $1`, [pickup.pickuptaskcode]);
    if (fromTrip) await client.query(`UPDATE trip_parcels SET parceltripstatus = 'UNLOADED', unloadingtime = now() WHERE tripcode = $1 AND parcelcode = $2`, [trip.tripcode, parcel.parcelcode]);
    if (parcel.parcelstatus === 'DELIVERY_FAILED') await markFailedTaskReturned(client, parcel.parcelcode, user);
    await setParcelStatus(client, { parcel, status: arrivalStatus(parcel, p.facilitycode, fromPickup), user, note: 'Kho đã kiểm đếm và xác nhận nhận kiện' });
  }
  return { status: 201, data: receipt, entity: parcel.parcelcode,
    message: result === 'MATCHED' ? 'Kho đã xác nhận nhận thực tế.' : 'Đã lưu sai lệch; kiện chưa được tự động chuyển bước nếu chưa khớp.' };
}

export async function resolveReceipt({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE', 'MANAGER']);
  const row = (await client.query('SELECT * FROM warehouse_receipts WHERE warehousereceiptcode = $1 FOR UPDATE', [params.code])).rows[0];
  if (!row || (user.role === 'WAREHOUSE' && !user.facilities.includes(row.facilitycode))) throw notFound('Phiếu nhận không tồn tại hoặc ngoài kho của bạn.');
  if (row.reconciliationresult === 'MATCHED') throw conflict('Phiếu không có sai lệch cần xử lý.');
  const resolution = text(p.resolution);
  if (!resolution) throw invalid('Cần nhập kết quả xử lý.');
  const parcel = await lockParcel(client, row.parcelcode);
  const updated = (await client.query(`UPDATE warehouse_receipts SET discrepancydescription = $2, reconciliationresult = 'MATCHED', resolvedbyusercode = $3,
    resolvedat = now() WHERE warehousereceiptcode = $1 RETURNING *`, [row.warehousereceiptcode, resolution, user.usercode])).rows[0];
  await client.query('UPDATE parcels SET currentfacilitycode = $2 WHERE parcelcode = $1', [parcel.parcelcode, row.facilitycode]);
  if (row.pickuptaskcode) await client.query(`UPDATE pickup_tasks SET handoverstatus = 'CONFIRMED' WHERE pickuptaskcode = $1`, [row.pickuptaskcode]);
  await setParcelStatus(client, { parcel, status: arrivalStatus(parcel, row.facilitycode, !!row.pickuptaskcode), user, note: 'Đã xử lý sai lệch và xác nhận kiện' });
  return { data: updated, entity: row.warehousereceiptcode, message: 'Đã xử lý sai lệch.' };
}

export async function sortParcel({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const parcel = await lockParcel(client, params.code);
  if (!user.facilities.includes(parcel.currentfacilitycode)) throw notFound('Kiện không tồn tại hoặc ngoài phạm vi.');
  if (!HELD.includes(parcel.parcelstatus)) throw conflict('Chỉ phân loại kiện đã được kho nhận trong phạm vi của bạn.');
  if (!(await client.query('SELECT 1 FROM facilities WHERE facilitycode = $1', [p.finalfacilitycode])).rowCount) throw notFound('Kho đích không tồn tại.');
  const { rows } = await client.query('UPDATE parcels SET finalfacilitycode = $2 WHERE parcelcode = $1 RETURNING *', [parcel.parcelcode, p.finalfacilitycode]);
  return { data: rows[0], entity: parcel.parcelcode, message: 'Đã xác định kho đích cho kiện.' };
}

async function markFailedTaskReturned(client, parcelcode, user) {
  await client.query(`UPDATE delivery_tasks SET returnedtofacilityat = now(), returnedtofacilitybyusercode = $2
    WHERE deliverytaskcode = (SELECT deliverytaskcode FROM delivery_tasks WHERE parcelcode = $1 AND taskstatus = 'FAILED' AND returnedtofacilityat IS NULL
    ORDER BY assigneddate DESC LIMIT 1)`, [parcelcode, user.usercode]);
}

export async function receiveFailedDelivery({ client, user, params }) {
  requireRole(user, ['WAREHOUSE']);
  const parcel = await lockParcel(client, params.code);
  if (!user.facilities.includes(parcel.finalfacilitycode)) throw notFound('Chỉ kho đích được xác nhận kiện giao thất bại.');
  if (parcel.parcelstatus !== 'DELIVERY_FAILED') throw conflict('Chỉ kho đích được xác nhận kiện giao thất bại.');
  await client.query('UPDATE parcels SET currentfacilitycode = finalfacilitycode WHERE parcelcode = $1', [parcel.parcelcode]);
  const receipt = await insertReceipt(client, { parcelcode: parcel.parcelcode, facilitycode: parcel.finalfacilitycode, confirmedbyusercode: user.usercode,
    parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: 'Nhận lại sau giao thất bại' });
  await markFailedTaskReturned(client, parcel.parcelcode, user);
  await setParcelStatus(client, { parcel, status: 'AT_DESTINATION', user, note: 'Kho đích đã kiểm đếm và nhận lại kiện' });
  return { data: receipt, entity: parcel.parcelcode, message: 'Đã xác nhận nhận lại. Kiện có thể được giao lại hoặc chuyển hoàn.' };
}
