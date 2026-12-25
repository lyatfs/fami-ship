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
  if (['PICKUP','SHIPPER'].includes(user.role)) { params.push(user.usercode); where += ` AND t.assignedusercode = $${params.length}`; }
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
  const candidates = (await client.query(`SELECT p.* FROM parcels p WHERE p.shipmentcode = $1 AND p.parcelstatus IN ('CREATED','PICKUP_ASSIGNED')
    AND NOT EXISTS (SELECT 1 FROM pickup_task_parcels x JOIN pickup_tasks t USING (pickuptaskcode)
      WHERE x.parcelcode = p.parcelcode AND (t.taskstatus IN ('ASSIGNED','IN_PROGRESS') OR x.pickupresult = 'SUCCESS'))
    ORDER BY p.parcelcode FOR UPDATE OF p`, [shipment.shipmentcode])).rows;
  const selected = p.parcelcodes === undefined ? candidates : candidates.filter(x => Array.isArray(p.parcelcodes) && p.parcelcodes.includes(x.parcelcode));
  if (!selected.length || p.parcelcodes !== undefined && (!Array.isArray(p.parcelcodes) || new Set(p.parcelcodes).size !== p.parcelcodes.length || selected.length !== p.parcelcodes.length))
    throw conflict('Không có kiện chưa lấy hợp lệ để phân công.');
  if (!user.facilities.includes(p.sourcefacilitycode)) throw notFound('Kho nguồn ngoài phạm vi điều phối.');
  if (!(await client.query(`SELECT 1 FROM facilities WHERE facilitycode=$1 AND operatingstatus='ACTIVE'`, [p.sourcefacilitycode])).rowCount)
    throw conflict('Kho nguồn chưa hoạt động.');
  const areas = (await client.query(`SELECT facilitycode,districtcode FROM service_areas WHERE serviceareastatus='ACTIVE'
    AND serviceareatype IN ('PICKUP','BOTH') AND provincecode=$1 AND (districtcode=$2 OR districtcode IS NULL)`,
  [shipment.pickupprovincecode, shipment.pickupdistrictcode])).rows;
  const exact = areas.filter(a => a.districtcode === shipment.pickupdistrictcode && a.districtcode !== null);
  if (!(exact.length ? exact : areas).some(a => a.facilitycode === p.sourcefacilitycode)) throw conflict('Kho nguồn không phụ trách vùng lấy hàng.');
  const worker = await loadUserProfile(client, String(p.assignedusercode ?? '')).catch(() => null);
  if (!worker || (!worker.roles.includes('PICKUP') && !worker.pickupenabled) || worker.accountstatus !== 'ACTIVE' || !worker.facilities.includes(p.sourcefacilitycode)
    || !worker.areas.includes(shipment.pickupprovincecode))
    throw invalid('Nhân viên lấy không thuộc kho nguồn.');
  const pickuptaskcode = await nextCode(client, 'pickup_tasks', 'pickuptaskcode', 'LH');
  await client.query(`INSERT INTO pickup_tasks (pickuptaskcode, shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime, taskstatus, handoverstatus)
    VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()),'ASSIGNED','PENDING')`, [pickuptaskcode, shipment.shipmentcode, worker.usercode, p.sourcefacilitycode, p.scheduledpickuptime || null]);
  for (const parcel of selected) {
    await client.query('INSERT INTO pickup_task_parcels (pickuptaskcode, parcelcode) VALUES ($1,$2)', [pickuptaskcode, parcel.parcelcode]);
    // Seed data keeps PICKUP_ASSIGNED parcels under the source facility; new parcels follow the same rule.
    await client.query('UPDATE parcels SET currentfacilitycode = coalesce(currentfacilitycode, $2) WHERE parcelcode = $1', [parcel.parcelcode, p.sourcefacilitycode]);
    await setParcelStatus(client, { parcel, status: 'PICKUP_ASSIGNED', user, note: `Đã giao nhiệm vụ ${pickuptaskcode}`, ispublic: false });
  }
  return { status: 201, data: await getPickupTask(client, user, pickuptaskcode), entity: pickuptaskcode, message: `Đã phân công ${pickuptaskcode}.` };
}

export async function pickupResult({ client, user, params, body: p }) {
  requireRole(user, user.pickupenabled ? ['PICKUP', 'SHIPPER'] : ['PICKUP']);
  const task = await lockTask(client, params.code);
  if (task.assignedusercode !== user.usercode) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)) throw conflict('Nhiệm vụ không thể cập nhật.');
  const links = (await client.query('SELECT * FROM pickup_task_parcels WHERE pickuptaskcode = $1 ORDER BY parcelcode FOR UPDATE', [task.pickuptaskcode])).rows;
  const results = Array.isArray(p.parcels) ? p.parcels : links.filter(x => x.pickupresult !== 'SUCCESS').map(x => ({ parcelcode: x.parcelcode, pickupresult: p.pickupresult, note: p.note }));
  if (!results.length || new Set(results.map(x => x.parcelcode)).size !== results.length) throw invalid('Cần kết quả của ít nhất một kiện, không trùng mã.');
  for (const result of results) {
    const link = links.find(x => x.parcelcode === result.parcelcode);
    if (!link || link.pickupresult === 'SUCCESS' || !['SUCCESS', 'FAILED'].includes(result.pickupresult)) throw invalid('Kiện hoặc kết quả lấy không hợp lệ.');
    if (result.pickupresult === 'FAILED' && !text(result.note)) throw invalid('Cần ghi lý do không lấy được kiện ' + result.parcelcode + '.');
    const parcel = (await client.query('SELECT * FROM parcels WHERE parcelcode = $1 FOR UPDATE', [result.parcelcode])).rows[0];
    if (!['CREATED', 'PICKUP_ASSIGNED'].includes(parcel.parcelstatus)) throw conflict('Kiện không còn chờ lấy.');
    await client.query('UPDATE pickup_task_parcels SET pickupresult = $3, note = $4 WHERE pickuptaskcode = $1 AND parcelcode = $2',
      [task.pickuptaskcode, result.parcelcode, result.pickupresult, text(result.note)]);
    link.pickupresult = result.pickupresult;
    if (result.pickupresult === 'SUCCESS') await setParcelStatus(client, { parcel, status: 'PICKED_UP', user, note: 'Nhân viên lấy đã nhận kiện' });
  }
  const complete = links.every(x => ['SUCCESS', 'FAILED'].includes(x.pickupresult));
  const success = links.some(x => x.pickupresult === 'SUCCESS');
  await client.query(`UPDATE pickup_tasks SET pickupresult = $2, actualpickuptime = now(), note = $3, taskstatus = $4 WHERE pickuptaskcode = $1`,
    [task.pickuptaskcode, complete ? success ? 'SUCCESS' : 'FAILED' : null, text(p.note), complete ? success ? 'PICKED_UP' : 'FAILED' : 'IN_PROGRESS']);
  return { data: await getPickupTask(client, user, task.pickuptaskcode), entity: task.pickuptaskcode,
    message: success ? 'Đã ghi nhận các kiện đã lấy. Kho cần xác nhận nhận thực tế.' : 'Đã lưu kết quả lấy hàng.' };
}

export async function pickupHandover({ client, user, params }) {
  requireRole(user, user.pickupenabled ? ['PICKUP', 'SHIPPER'] : ['PICKUP']);
  const task = await lockTask(client, params.code);
  if (task.assignedusercode !== user.usercode) throw notFound('Nhiệm vụ không tồn tại hoặc ngoài phạm vi.');
  if (task.taskstatus !== 'PICKED_UP' || task.handoverstatus !== 'PENDING') throw conflict('Chưa đủ điều kiện bàn giao.');
  await client.query(`UPDATE pickup_tasks SET handoverstatus = 'HANDED_OVER', handoverat = now() WHERE pickuptaskcode = $1`, [task.pickuptaskcode]);
  return { data: await getPickupTask(client, user, task.pickuptaskcode), entity: task.pickuptaskcode, message: 'Đã bàn giao; chờ kho kiểm đếm.' };
}
