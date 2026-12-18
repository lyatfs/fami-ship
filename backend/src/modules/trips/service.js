import { requireRole } from '../../lib/access.js';
import { conflict, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel } from '../../lib/scope.js';
import { setParcelStatus, assertNoBlockingIncident, track } from '../../lib/events.js';
import { paged } from '../../lib/list.js';
import { insertReceipt } from '../warehouse/service.js';

const TRIP_SELECT = `SELECT t.*, r.sourcefacilitycode, r.destinationfacilitycode,
  coalesce((SELECT json_agg(json_build_object('parcelcode', tp.parcelcode, 'parceltripstatus', tp.parceltripstatus,
    'loadingtime', tp.loadingtime, 'unloadingtime', tp.unloadingtime) ORDER BY tp.position, tp.parcelcode)
    FROM trip_parcels tp WHERE tp.tripcode = t.tripcode), '[]') AS parcels
  FROM trips t JOIN routes r ON r.routecode = t.routecode`;

function tripWhere(user, params) {
  if (['MANAGER', 'ADMIN'].includes(user.role)) return 'TRUE';
  params.push(user.facilities);
  return `(r.sourcefacilitycode = ANY($${params.length}) OR r.destinationfacilitycode = ANY($${params.length}))`;
}

export async function listTrips(db, user, filters) {
  const params = [];
  let where = tripWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND t.tripstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (t.tripcode ILIKE $${params.length} OR t.routecode ILIKE $${params.length})`; }
  return paged(db, `${TRIP_SELECT} WHERE ${where}`, params, { orderBy: 'scheduleddeparture DESC, tripcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getTrip(db, user, code) {
  const params = [code];
  const where = tripWhere(user, params);
  const { rows } = await db.query(`${TRIP_SELECT} WHERE t.tripcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

async function lockTrip(client, code) {
  const { rows } = await client.query(`SELECT t.*, r.sourcefacilitycode, r.destinationfacilitycode FROM trips t JOIN routes r USING (routecode)
    WHERE t.tripcode = $1 FOR UPDATE OF t`, [code]);
  if (!rows[0]) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const ACTIVE_TRIP = `t.tripstatus NOT IN ('ARRIVED','CANCELLED')`;

export async function createTrip({ client, user, body: p }) {
  requireRole(user, ['DISPATCH']);
  const route = (await client.query('SELECT * FROM routes WHERE routecode = $1', [p.routecode])).rows[0];
  if (!route) throw notFound('Tuyến không tồn tại.');
  if (!user.facilities.includes(route.sourcefacilitycode)) throw notFound('Kho xuất ngoài phạm vi điều phối.');
  const vehicle = (await client.query('SELECT * FROM vehicles WHERE vehiclecode = $1 FOR UPDATE', [p.vehiclecode])).rows[0];
  if (!vehicle) throw notFound('Phương tiện không tồn tại.');
  if (vehicle.vehiclestatus !== 'AVAILABLE') throw conflict('Phương tiện chưa sẵn sàng.');
  if ((await client.query(`SELECT 1 FROM trips t WHERE t.vehiclecode = $1 AND ${ACTIVE_TRIP}`, [vehicle.vehiclecode])).rowCount) throw conflict('Xe đang có chuyến hoạt động khác.');
  const tripcode = await nextCode(client, 'trips', 'tripcode', 'CH');
  await client.query(`INSERT INTO trips (tripcode, routecode, vehiclecode, scheduleddeparture, scheduledarrival, tripstatus)
    VALUES ($1,$2,$3,coalesce($4::timestamptz, now()),$5::timestamptz,'PLANNED')`, [tripcode, route.routecode, vehicle.vehiclecode, p.scheduleddeparture || null, p.scheduledarrival || null]);
  return { status: 201, data: await getTrip(client, user, tripcode), entity: tripcode, message: `Đã tạo chuyến ${tripcode}.` };
}

export async function addTripParcel({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  if (trip.tripstatus !== 'PLANNED') throw conflict('Chỉ thêm kiện khi chuyến đang lập.');
  const parcel = await lockParcel(client, p.parcelcode);
  await assertNoBlockingIncident(client, parcel.parcelcode);
  if (parcel.currentfacilitycode !== trip.sourcefacilitycode || !['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'RETURN_APPROVED'].includes(parcel.parcelstatus))
    throw conflict('Kiện chưa ở đúng kho xuất hoặc chưa đủ điều kiện.');
  if ((await client.query(`SELECT 1 FROM trip_parcels tp JOIN trips t USING (tripcode) WHERE tp.parcelcode = $1 AND ${ACTIVE_TRIP}`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đã nằm trong chuyến đang hoạt động.');
  const load = (await client.query(`SELECT coalesce(sum(coalesce(p.actualweight, p.weight)), 0) AS w, count(*)::int AS n FROM trip_parcels tp
    JOIN parcels p USING (parcelcode) WHERE tp.tripcode = $1 AND tp.parceltripstatus <> 'REMOVED'`, [trip.tripcode])).rows[0];
  const capacity = (await client.query('SELECT payloadcapacity FROM vehicles WHERE vehiclecode = $1', [trip.vehiclecode])).rows[0].payloadcapacity;
  if (Number(load.w) + Number(parcel.actualweight || parcel.weight) > Number(capacity)) throw conflict('Vượt tải trọng phương tiện.');
  await client.query(`INSERT INTO trip_parcels (tripcode, parcelcode, parceltripstatus, position) VALUES ($1,$2,'ASSIGNED',$3)
    ON CONFLICT (tripcode, parcelcode) DO UPDATE SET parceltripstatus='ASSIGNED', loadingtime=NULL, unloadingtime=NULL`,
  [trip.tripcode, parcel.parcelcode, load.n]);
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Đã gán kiện vào chuyến.' };
}

export async function tripReady({ client, user, params }) {
  requireRole(user, ['DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến ngoài phạm vi.');
  const count = (await client.query(`SELECT count(*)::int AS n FROM trip_parcels WHERE tripcode = $1 AND parceltripstatus = 'ASSIGNED'`, [trip.tripcode])).rows[0].n;
  if (trip.tripstatus !== 'PLANNED' || !count) throw conflict('Chuyến phải đang lập và có kiện.');
  await client.query(`UPDATE trips SET tripstatus = 'READY' WHERE tripcode = $1`, [trip.tripcode]);
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Đã chốt danh sách chuyến.' };
}

export async function tripUnload({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến ngoài kho của bạn.');
  if (trip.tripstatus !== 'READY' || !String(p.reason || '').trim()) throw conflict('Cần lý do dỡ kiện trước khi xuất phát.');
  const item = (await client.query(`UPDATE trip_parcels SET parceltripstatus='ASSIGNED', unloadingtime=now()
    WHERE tripcode=$1 AND parcelcode=$2 AND parceltripstatus='LOADED' RETURNING *`, [trip.tripcode, p.parcelcode])).rows[0];
  if (!item) throw conflict('Chỉ dỡ kiện đã xếp.');
  const parcel = await lockParcel(client, p.parcelcode);
  await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
    usercode: user.usercode, tripcode: trip.tripcode, ispublic: false, note: String(p.reason).trim() });
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Kho đã xác nhận dỡ kiện.' };
}

export async function removeTripParcel({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến ngoài phạm vi.');
  if (!['PLANNED', 'READY'].includes(trip.tripstatus) || !String(p.reason || '').trim()) throw conflict('Cần lý do bỏ kiện trước khi xuất phát.');
  const item = (await client.query(`UPDATE trip_parcels SET parceltripstatus='REMOVED'
    WHERE tripcode=$1 AND parcelcode=$2 AND parceltripstatus='ASSIGNED' RETURNING *`, [trip.tripcode, p.parcelcode])).rows[0];
  if (!item) throw conflict('Chỉ bỏ kiện chưa xếp.');
  const parcel = await lockParcel(client, p.parcelcode);
  await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
    usercode: user.usercode, tripcode: trip.tripcode, ispublic: false, note: String(p.reason).trim() });
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Đã bỏ kiện khỏi chuyến.' };
}

export async function cancelTrip({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến ngoài phạm vi.');
  if (!['PLANNED', 'READY'].includes(trip.tripstatus) || !String(p.reason || '').trim()) throw conflict('Cần lý do hủy chuyến trước khi xuất phát.');
  if ((await client.query(`SELECT 1 FROM trip_parcels WHERE tripcode=$1 AND parceltripstatus='LOADED'`, [trip.tripcode])).rowCount)
    throw conflict('Kho phải dỡ hết kiện đã xếp.');
  await client.query(`UPDATE trip_parcels SET parceltripstatus='REMOVED' WHERE tripcode=$1 AND parceltripstatus='ASSIGNED'`, [trip.tripcode]);
  await client.query(`UPDATE trips SET tripstatus='CANCELLED' WHERE tripcode=$1`, [trip.tripcode]);
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Đã hủy chuyến.' };
}

export async function tripLoad({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  if (trip.tripstatus !== 'READY') throw conflict('Chuyến chưa chốt danh sách.');
  const { rowCount } = await client.query(`UPDATE trip_parcels SET parceltripstatus = 'LOADED', loadingtime = now()
    WHERE tripcode = $1 AND parcelcode = $2 AND parceltripstatus='ASSIGNED'`, [trip.tripcode, p.parcelcode]);
  if (!rowCount) throw notFound('Kiện không nằm trong chuyến.');
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Đã xác nhận xếp kiện.' };
}

export async function tripDepart({ client, user, params }) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  const items = (await client.query(`SELECT * FROM trip_parcels WHERE tripcode = $1 AND parceltripstatus <> 'REMOVED' ORDER BY position, parcelcode`, [trip.tripcode])).rows;
  if (trip.tripstatus !== 'READY' || !items.length || items.some(x => x.parceltripstatus !== 'LOADED')) throw conflict('Mọi kiện phải được xếp và chuyến phải sẵn sàng.');
  await client.query(`UPDATE trips SET tripstatus = 'DEPARTED', actualdeparture = now() WHERE tripcode = $1`, [trip.tripcode]);
  await client.query(`UPDATE vehicles SET vehiclestatus = 'IN_USE' WHERE vehiclecode = $1`, [trip.vehiclecode]);
  for (const item of items) {
    const parcel = await lockParcel(client, item.parcelcode);
    const status = parcel.parcelstatus === 'RETURN_APPROVED' ? 'RETURN_IN_TRANSIT' : 'IN_TRANSIT';
    await setParcelStatus(client, { parcel, status, user, note: `Xuất chuyến ${trip.tripcode}`, tripcode: trip.tripcode });
    await client.query(`UPDATE return_requests SET returnstatus = 'IN_TRANSIT' WHERE parcelcode = $1 AND returnstatus = 'APPROVED'`, [parcel.parcelcode]);
  }
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Chuyến đã xuất kho.' };
}

export async function tripArrive({ client, user, params }) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.destinationfacilitycode)) throw conflict('Chuyến chưa thể xác nhận đến tại kho này.');
  if (trip.tripstatus !== 'DEPARTED') throw conflict('Chuyến chưa thể xác nhận đến tại kho này.');
  await client.query(`UPDATE trips SET tripstatus = 'ARRIVED', actualarrival = now() WHERE tripcode = $1`, [trip.tripcode]);
  await client.query(`UPDATE vehicles SET vehiclestatus = 'AVAILABLE' WHERE vehiclecode = $1`, [trip.vehiclecode]);
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Chuyến đã đến. Kho cần dỡ và xác nhận từng kiện.' };
}

export async function tripReceive({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const trip = await lockTrip(client, params.code);
  if (trip.tripstatus !== 'ARRIVED' || !user.facilities.includes(trip.destinationfacilitycode)) throw conflict('Chuyến chưa đến đúng kho của bạn.');
  const item = (await client.query('SELECT * FROM trip_parcels WHERE tripcode = $1 AND parcelcode = $2 FOR UPDATE', [trip.tripcode, p.parcelcode])).rows[0];
  if (!item) throw notFound('Kiện không nằm trong chuyến.');
  if (item.parceltripstatus === 'UNLOADED') throw conflict('Kiện đã được xác nhận nhận.');
  const parcel = await lockParcel(client, p.parcelcode);
  const dest = trip.destinationfacilitycode;
  await client.query(`UPDATE trip_parcels SET parceltripstatus = 'UNLOADED', unloadingtime = now() WHERE tripcode = $1 AND parcelcode = $2`, [trip.tripcode, parcel.parcelcode]);
  await client.query('UPDATE parcels SET currentfacilitycode = $2 WHERE parcelcode = $1', [parcel.parcelcode, dest]);
  const ret = (await client.query(`SELECT * FROM return_requests WHERE parcelcode = $1 AND returnstatus = 'IN_TRANSIT' FOR UPDATE`, [parcel.parcelcode])).rows[0];
  if (ret) {
    if (ret.returnfacilitycode !== dest) throw conflict('Chưa đến kho nhận hoàn.');
    await client.query(`UPDATE return_requests SET returnstatus = 'AT_RETURN_FACILITY' WHERE returnrequestcode = $1`, [ret.returnrequestcode]);
    await setParcelStatus(client, { parcel, status: 'AT_RETURN_FACILITY', user, note: 'Kho nhận hoàn xác nhận nhận kiện', tripcode: trip.tripcode });
  } else {
    await setParcelStatus(client, { parcel, status: dest === parcel.finalfacilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY', user,
      note: 'Kho đến xác nhận nhận thực tế', tripcode: trip.tripcode });
  }
  await insertReceipt(client, { parcelcode: parcel.parcelcode, facilitycode: dest, tripcode: trip.tripcode, confirmedbyusercode: user.usercode,
    parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED' });
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: 'Kho đã xác nhận nhận kiện thực tế.' };
}
