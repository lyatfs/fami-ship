import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { parcelScope } from '../../lib/scope.js';
import { setParcelStatus } from '../../lib/events.js';
import { loadUserProfile } from '../../lib/users.js';
import { paged, text } from '../../lib/list.js';

const TASK_SELECT = `SELECT t.*, coalesce((SELECT array_agg(parcelcode ORDER BY parcelcode) FROM pickup_task_parcels x
  WHERE x.pickuptaskcode = t.pickuptaskcode), '{}') AS parcelcodes FROM pickup_tasks t`;

function visibleWhere(user, params) {
  const scope = parcelScope(user, 'p', params.length);
  params.push(...scope.params);
  let where = `EXISTS (SELECT 1 FROM pickup_task_parcels x JOIN parcels p ON p.parcelcode = x.parcelcode WHERE x.pickuptaskcode = t.pickuptaskcode AND ${scope.sql})`;
  if (user.role === 'PICKUP') { params.push(user.usercode); where += ` AND t.assignedusercode = $${params.length}`; }
  return where;
}

export async function listPickupTasks(db, user, filters) {
  const params = [];
  let where = visibleWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND t.taskstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (t.pickuptaskcode ILIKE $${params.length} OR t.shipmentcode ILIKE $${params.length})`; }
  return paged(db, `${TASK_SELECT} WHERE ${where}`, params, { orderBy: 'scheduledpickuptime DESC, pickuptaskcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getPickupTask(db, user, code) {
  const params = [code];
  const where = visibleWhere(user, params);
  const { rows } = await db.query(`${TASK_SELECT} WHERE t.pickuptaskcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

async function lockTask(client, code) {
  const { rows } = await client.query('SELECT * FROM pickup_tasks WHERE pickuptaskcode = $1 FOR UPDATE', [code]);
  if (!rows[0]) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

export async function createPickup({ client, user, body: p }) {
  requireRole(user, ['DISPATCH']);
  const shipment = (await client.query('SELECT * FROM shipments WHERE shipmentcode = $1 FOR UPDATE', [p.shipmentcode])).rows[0];
  if (!shipment) throw notFound('Vận đơn không tồn tại hoặc ngoài phạm vi.');
  const parcels = (await client.query('SELECT * FROM parcels WHERE shipmentcode = $1 ORDER BY parcelcode FOR UPDATE', [shipment.shipmentcode])).rows;
  if (!parcels.length || parcels.some(x => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))) throw conflict('Chỉ phân công các kiện chưa được lấy.');
  if ((await client.query(`SELECT 1 FROM pickup_tasks WHERE shipmentcode = $1 AND taskstatus NOT IN ('FAILED','CANCELLED')`, [shipment.shipmentcode])).rowCount)
    throw conflict('Đã có nhiệm vụ lấy đang hoạt động.');
  if (!user.facilities.includes(p.sourcefacilitycode)) throw notFound('Kho nguồn ngoài phạm vi điều phối.');
  const worker = await loadUserProfile(client, String(p.assignedusercode ?? '')).catch(() => null);
  if (!worker || worker.role !== 'PICKUP' || worker.accountstatus !== 'ACTIVE' || !worker.facilities.includes(p.sourcefacilitycode))
    throw invalid('Nhân viên lấy không thuộc kho nguồn.');
  const pickuptaskcode = await nextCode(client, 'pickup_tasks', 'pickuptaskcode', 'LH');
  await client.query(`INSERT INTO pickup_tasks (pickuptaskcode, shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime, taskstatus, handoverstatus)
    VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()),'ASSIGNED','PENDING')`, [pickuptaskcode, shipment.shipmentcode, worker.usercode, p.sourcefacilitycode, p.scheduledpickuptime || null]);
  for (const parcel of parcels) {
    await client.query('INSERT INTO pickup_task_parcels (pickuptaskcode, parcelcode) VALUES ($1,$2)', [pickuptaskcode, parcel.parcelcode]);
    // Seed data keeps PICKUP_ASSIGNED parcels under the source facility; new parcels follow the same rule.
    await client.query('UPDATE parcels SET currentfacilitycode = coalesce(currentfacilitycode, $2) WHERE parcelcode = $1', [parcel.parcelcode, p.sourcefacilitycode]);
    await setParcelStatus(client, { parcel, status: 'PICKUP_ASSIGNED', user, note: `Đã giao nhiệm vụ ${pickuptaskcode}`, ispublic: false });
  }
  return { status: 201, data: await getPickupTask(client, user, pickuptaskcode), entity: pickuptaskcode, message: `Đã phân công ${pickuptaskcode}.` };
}

export async function pickupResult({ client, user, params, body: p }) {
  requireRole(user, ['PICKUP']);
  const task = await lockTask(client, params.code);
  if (task.assignedusercode !== user.usercode) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw conflict('Nhiệm vụ không thể cập nhật.');
  const result = p.pickupresult === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
  await client.query(`UPDATE pickup_tasks SET pickupresult = $2, actualpickuptime = now(), note = $3, taskstatus = $4 WHERE pickuptaskcode = $1`,
    [task.pickuptaskcode, result, text(p.note), result === 'SUCCESS' ? 'PICKED_UP' : 'FAILED']);
  await client.query('UPDATE pickup_task_parcels SET pickupresult = $2 WHERE pickuptaskcode = $1', [task.pickuptaskcode, result]);
  if (result === 'SUCCESS') {
    const parcels = (await client.query(`SELECT p.* FROM parcels p JOIN pickup_task_parcels x USING (parcelcode) WHERE x.pickuptaskcode = $1 ORDER BY p.parcelcode FOR UPDATE OF p`, [task.pickuptaskcode])).rows;
    for (const parcel of parcels) await setParcelStatus(client, { parcel, status: 'PICKED_UP', user, note: 'Nhân viên lấy đã nhận kiện' });
  }
  return { data: await getPickupTask(client, user, task.pickuptaskcode), entity: task.pickuptaskcode,
    message: result === 'SUCCESS' ? 'Đã ghi nhận lấy hàng. Kho cần xác nhận nhận thực tế.' : 'Đã lưu lần lấy không thành công.' };
}

export async function pickupHandover({ client, user, params }) {
  requireRole(user, ['PICKUP']);
  const task = await lockTask(client, params.code);
  if (task.assignedusercode !== user.usercode) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  if (task.taskstatus !== 'PICKED_UP' || task.handoverstatus !== 'PENDING') throw conflict('Chưa đủ điều kiện bàn giao.');
  await client.query(`UPDATE pickup_tasks SET handoverstatus = 'HANDED_OVER', handoverat = now() WHERE pickuptaskcode = $1`, [task.pickuptaskcode]);
  return { data: await getPickupTask(client, user, task.pickuptaskcode), entity: task.pickuptaskcode, message: 'Đã bàn giao; chờ kho kiểm đếm.' };
}
