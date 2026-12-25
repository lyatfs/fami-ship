import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel, parcelScope, assertParcelInScope } from '../../lib/scope.js';
import { setParcelStatus, assertNoBlockingIncident } from '../../lib/events.js';
import { loadUserProfile } from '../../lib/users.js';
import { paged, positive, text } from '../../lib/list.js';
import { collectedForShipment, recordCodAfterDelivery } from '../finance/cod.js';

const TASK_SELECT = `SELECT t.*, p.shipmentcode, p.parcelstatus,
  coalesce((SELECT json_agg(a ORDER BY a.deliverytime) FROM delivery_attempts a WHERE a.deliverytaskcode = t.deliverytaskcode), '[]') AS attempts
  FROM delivery_tasks t JOIN parcels p ON p.parcelcode = t.parcelcode`;

function visibleWhere(user, params) {
  const scope = parcelScope(user, 'p', params.length);
  params.push(...scope.params);
  let where = scope.sql;
  if (user.role === 'SHIPPER') { params.push(user.usercode); where += ` AND t.shipperusercode = $${params.length}`; }
  return where;
}

export async function listDeliveryTasks(db, user, filters) {
  const params = [];
  let where = visibleWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND t.taskstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (t.deliverytaskcode ILIKE $${params.length} OR t.parcelcode ILIKE $${params.length})`; }
  return paged(db, `${TASK_SELECT} WHERE ${where}`, params, { orderBy: 'assigneddate DESC, deliverytaskcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getDeliveryTask(db, user, code) {
  const params = [code];
  const where = visibleWhere(user, params);
  const { rows } = await db.query(`${TASK_SELECT} WHERE t.deliverytaskcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Nhiệm vụ giao không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

async function assertShipper(client, usercode, parcel, deliveryprovincecode) {
  const worker = await loadUserProfile(client, String(usercode ?? '')).catch(() => null);
  if (!worker || worker.accountstatus !== 'ACTIVE' || !worker.roles.includes('SHIPPER') || !worker.areas.includes(deliveryprovincecode) || !worker.facilities.includes(parcel.finalfacilitycode))
    throw invalid('Shipper không hoạt động hoặc không thuộc khu vực và kho giao.');
  return worker;
}

const shipmentOf = async (client, parcel) => (await client.query('SELECT * FROM shipments WHERE shipmentcode = $1', [parcel.shipmentcode])).rows[0];

export async function assignDelivery({ client, user, body: p }) {
  requireRole(user, ['DISPATCH']);
  const parcel = await lockParcel(client, p.parcelcode);
  await assertParcelInScope(client, user, parcel.parcelcode);
  await assertNoBlockingIncident(client, parcel.parcelcode);
  if (parcel.parcelstatus !== 'AT_DESTINATION' || parcel.currentfacilitycode !== parcel.finalfacilitycode) throw conflict('Chỉ phân công sau khi kho đích đã nhận thực tế.');
  if ((await client.query(`SELECT 1 FROM delivery_tasks WHERE parcelcode = $1 AND taskstatus IN ('ASSIGNED','IN_PROGRESS')`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đã có nhiệm vụ giao đang hoạt động.');
  if ((await client.query(`SELECT 1 FROM return_requests WHERE parcelcode = $1 AND returnstatus NOT IN ('REJECTED','CANCELLED')`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đang trong luồng hoàn hàng.');
  const shipment = await shipmentOf(client, parcel);
  const worker = await assertShipper(client, p.shipperusercode, parcel, shipment.deliveryprovincecode);
  const deliverytaskcode = await nextCode(client, 'delivery_tasks', 'deliverytaskcode', 'GH');
  await client.query(`INSERT INTO delivery_tasks (deliverytaskcode, parcelcode, shipperusercode, assignedbyusercode, assigneddate, deliveryorder, taskstatus)
    VALUES ($1,$2,$3,$4,now(),(SELECT count(*) + 1 FROM delivery_tasks),'ASSIGNED')`, [deliverytaskcode, parcel.parcelcode, worker.usercode, user.usercode]);
  await setParcelStatus(client, { parcel, status: 'OUT_FOR_DELIVERY', user, note: `Phân công giao ${deliverytaskcode}` });
  return { status: 201, data: await getDeliveryTask(client, user, deliverytaskcode), entity: deliverytaskcode, message: `Đã phân công ${deliverytaskcode}.` };
}

async function lockTask(client, code) {
  const { rows } = await client.query('SELECT * FROM delivery_tasks WHERE deliverytaskcode = $1 FOR UPDATE', [code]);
  if (!rows[0]) throw notFound('Nhiệm vụ giao không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

export async function reassignDelivery({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH']);
  const task = await lockTask(client, params.code);
  const parcel = await lockParcel(client, task.parcelcode);
  await assertParcelInScope(client, user, parcel.parcelcode);
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw conflict('Nhiệm vụ đã kết thúc.');
  const shipment = await shipmentOf(client, parcel);
  const worker = await assertShipper(client, p.shipperusercode, parcel, shipment.deliveryprovincecode);
  await client.query('UPDATE delivery_tasks SET shipperusercode = $2 WHERE deliverytaskcode = $1', [task.deliverytaskcode, worker.usercode]);
  return { data: await getDeliveryTask(client, user, task.deliverytaskcode), entity: task.deliverytaskcode, detail: { before: task.shipperusercode, after: worker.usercode }, message: 'Đã đổi Shipper.' };
}

export async function startDelivery({ client, user, params }) {
  requireRole(user, ['SHIPPER']);
  const task = await lockTask(client, params.code);
  if (task.shipperusercode !== user.usercode || task.taskstatus !== 'ASSIGNED') throw notFound('Nhiệm vụ không thuộc bạn hoặc đã bắt đầu.');
  const parcel = await lockParcel(client, task.parcelcode);
  if (parcel.parcelstatus !== 'OUT_FOR_DELIVERY') throw conflict('Kiện chưa ở trạng thái đang giao.');
  await assertNoBlockingIncident(client, parcel.parcelcode);
  await client.query(`UPDATE delivery_tasks SET taskstatus='IN_PROGRESS' WHERE deliverytaskcode=$1`, [task.deliverytaskcode]);
  return { data: await getDeliveryTask(client, user, task.deliverytaskcode), entity: task.deliverytaskcode, message: 'Đã bắt đầu giao.' };
}

export async function cancelDelivery({ client, user, params }) {
  requireRole(user, ['DISPATCH']);
  const task = await lockTask(client, params.code);
  const parcel = await lockParcel(client, task.parcelcode);
  await assertParcelInScope(client, user, parcel.parcelcode);
  if (task.taskstatus !== 'ASSIGNED' || parcel.parcelstatus !== 'OUT_FOR_DELIVERY') throw conflict('Chỉ thu hồi nhiệm vụ chưa bắt đầu.');
  await client.query(`UPDATE delivery_tasks SET taskstatus='CANCELLED' WHERE deliverytaskcode=$1`, [task.deliverytaskcode]);
  await setParcelStatus(client, { parcel, status: 'AT_DESTINATION', user, note: `Thu hồi nhiệm vụ ${task.deliverytaskcode}`, ispublic: false });
  return { data: await getDeliveryTask(client, user, task.deliverytaskcode), entity: task.deliverytaskcode, message: 'Đã thu hồi nhiệm vụ.' };
}

// Mirrors deliveryResult in core.js, plus a cap so collected money never exceeds the shipment COD.
export async function deliveryResult({ client, user, params, body: p }) {
  requireRole(user, ['SHIPPER']);
  const task = await lockTask(client, params.code);
  if (task.shipperusercode !== user.usercode) throw notFound('Nhiệm vụ giao không tồn tại hoặc ngoài phạm vi.');
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw conflict('Nhiệm vụ không thuộc bạn hoặc đã kết thúc.');
  const parcel = await lockParcel(client, task.parcelcode);
  if (parcel.parcelstatus !== 'OUT_FOR_DELIVERY') throw conflict('Kiện chưa ở trạng thái đang giao.');
  const shipment = (await client.query('SELECT * FROM shipments WHERE shipmentcode = $1 FOR UPDATE', [parcel.shipmentcode])).rows[0];
  if (!['SUCCESS', 'FAILED'].includes(p.deliveryresult)) throw invalid('Kết quả giao hàng không hợp lệ.');
  const result = p.deliveryresult;
  const collected = positive(p.amountcollected || 0, 'Tiền thực thu', true);
  if (!Number.isSafeInteger(collected)) throw invalid('Tiền thực thu phải là số nguyên đồng.');
  if (result === 'FAILED' && collected !== 0) throw invalid('Giao thất bại không được ghi nhận tiền thu.');
  if (result === 'SUCCESS' && !text(p.deliveryproof)) throw invalid('Giao thành công cần bằng chứng giao.');
  if (result === 'FAILED' && !text(p.failurereason)) throw invalid('Giao thất bại cần lý do.');
  if (result === 'SUCCESS') {
    const already = await collectedForShipment(client, shipment.shipmentcode);
    const remaining = (await client.query(`SELECT count(*)::int AS n FROM parcels WHERE shipmentcode = $1 AND parcelcode <> $2 AND parcelstatus <> 'DELIVERED'`,
      [shipment.shipmentcode, parcel.parcelcode])).rows[0].n;
    if (already + collected > Number(shipment.codamount)) throw invalid('Tiền thực thu vượt số COD phải thu.');
    if (remaining === 0 && already + collected < Number(shipment.codamount)) throw invalid('Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.');
  }
  const deliveryattemptcode = await nextCode(client, 'delivery_attempts', 'deliveryattemptcode', 'LG');
  const attempt = (await client.query(`INSERT INTO delivery_attempts (deliveryattemptcode, deliverytaskcode, deliverytime, deliveryresult, failurereason, deliveryproof,
    note, amountcollected, collectionmethod, collectedat, updatedbyusercode) VALUES ($1,$2,now(),$3,$4,$5,$6,$7::bigint,$8,CASE WHEN $7::bigint > 0 THEN now() END,$9) RETURNING *`,
  [deliveryattemptcode, task.deliverytaskcode, result, result === 'FAILED' ? text(p.failurereason) : '', text(p.deliveryproof), text(p.note), collected,
    text(p.collectionmethod) || 'CASH', user.usercode])).rows[0];
  await client.query('UPDATE delivery_tasks SET taskstatus = $2 WHERE deliverytaskcode = $1', [task.deliverytaskcode, result === 'SUCCESS' ? 'COMPLETED' : 'FAILED']);
  await setParcelStatus(client, { parcel, status: result === 'SUCCESS' ? 'DELIVERED' : 'DELIVERY_FAILED', user,
    note: result === 'SUCCESS' ? 'Giao thành công' : 'Giao không thành công' });
  const cod = result === 'SUCCESS' ? await recordCodAfterDelivery(client, { shipmentcode: shipment.shipmentcode, task, attempt }) : null;
  return { status: 201, data: { attempt, codTransaction: cod }, entity: task.deliverytaskcode,
    message: result === 'SUCCESS' ? 'Đã giao thành công; COD được ghi nhận theo vận đơn nếu đủ điều kiện.' : 'Đã lưu lần giao thất bại. Kho đích phải xác nhận nhận lại.' };
}
