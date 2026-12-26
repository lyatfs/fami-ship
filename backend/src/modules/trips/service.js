import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel } from '../../lib/scope.js';
import { setParcelStatus, assertNoBlockingIncident, track } from '../../lib/events.js';
import { paged } from '../../lib/list.js';
import { receiptConfirm } from '../warehouse/service.js';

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
  const { rows } = await client.query(`SELECT t.*, r.sourcefacilitycode, r.destinationfacilitycode, r.routestatus FROM trips t JOIN routes r USING (routecode)
    WHERE t.tripcode = $1 FOR UPDATE OF t FOR SHARE OF r`, [code]);
  if (!rows[0]) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const ACTIVE_TRIP = `t.tripstatus NOT IN ('ARRIVED','CANCELLED')`;

// datetime-local values in the dispatch form are Vietnam time. Keep explicit offsets for API clients.
function scheduleTime(value) {
  const parts = typeof value === 'string' && /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)?$/.exec(value);
  const ms = parts && Date.parse(parts[3] ? value : value + '+07:00');
  if (!Number.isFinite(ms) || new Date(parts[1]).toJSON()?.slice(0, 10) !== parts[1])
    throw invalid('Cần nhập ngày giờ đi và đến hợp lệ.');
  return new Date(ms);
}

function checkLeg(trip, parcel) {
  if (trip.routestatus !== 'ACTIVE' || parcel.currentfacilitycode !== trip.sourcefacilitycode ||
      parcel.nextroutecode !== trip.routecode || parcel.nextfacilitycode !== trip.destinationfacilitycode ||
      !['AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','RETURN_APPROVED','RETURN_IN_TRANSIT'].includes(parcel.parcelstatus))
    throw conflict('Kiện chưa được phân loại đúng chặng hoặc tuyến đã ngừng hoạt động.');
}

async function checkCapacity(client, trip) {
  const { rows: [vehicle] } = await client.query('SELECT * FROM vehicles WHERE vehiclecode=$1 FOR UPDATE', [trip.vehiclecode]);
  if (vehicle.vehiclestatus !== 'AVAILABLE') throw conflict('Phương tiện chưa sẵn sàng.');
  // For an unmeasured parcel use its rounded billable kg and the shipment's cm³/kg tariff.
  const { rows: [load] } = await client.query(`SELECT sum(coalesce(p.actualweight,p.weight)) > $2 AS overweight,
    sum(coalesce(coalesce(p.actuallength,p.length)*coalesce(p.actualwidth,p.width)*coalesce(p.actualheight,p.height),
        ceil(coalesce(p.actualweight,p.weight))*coalesce((s.pricingpolicy->>'divisor')::numeric,5000))) > $3::numeric*1000000 AS oversize
    FROM trip_parcels tp JOIN parcels p USING(parcelcode) JOIN shipments s USING(shipmentcode) WHERE tp.tripcode=$1 AND tp.parceltripstatus <> 'REMOVED'`,
  [trip.tripcode, vehicle.payloadcapacity, vehicle.volumecapacity]);
  if (load.overweight) throw conflict('Vượt tải trọng phương tiện.');
  if (load.oversize) throw conflict('Vượt sức chứa phương tiện.');
}

export async function createTrip({ client, user, body: p }) {
  requireRole(user, ['DISPATCH']);
  const departure = scheduleTime(p.scheduleddeparture);
  const arrival = scheduleTime(p.scheduledarrival);
  if (arrival <= departure) throw invalid('Giờ đến phải sau giờ đi.');
  const route = (await client.query('SELECT * FROM routes WHERE routecode = $1', [p.routecode])).rows[0];
  if (!route) throw notFound('Tuyến không tồn tại.');
  if (route.routestatus !== 'ACTIVE') throw conflict('Tuyến đã ngừng hoạt động.');
  if (!user.facilities.includes(route.sourcefacilitycode)) throw notFound('Kho xuất ngoài phạm vi điều phối.');
  const vehicle = (await client.query('SELECT * FROM vehicles WHERE vehiclecode = $1 FOR UPDATE', [p.vehiclecode])).rows[0];
  if (!vehicle) throw notFound('Phương tiện không tồn tại.');
  if (vehicle.vehiclestatus !== 'AVAILABLE') throw conflict('Phương tiện chưa sẵn sàng.');
  if ((await client.query(`SELECT 1 FROM trips t WHERE t.vehiclecode = $1 AND ${ACTIVE_TRIP}`, [vehicle.vehiclecode])).rowCount) throw conflict('Xe đang có chuyến hoạt động khác.');
  const tripcode = await nextCode(client, 'trips', 'tripcode', 'CH');
  await client.query(`INSERT INTO trips (tripcode, routecode, vehiclecode, scheduleddeparture, scheduledarrival, tripstatus)
    VALUES ($1,$2,$3,$4,$5,'PLANNED')`, [tripcode, route.routecode, vehicle.vehiclecode, departure, arrival]);
  return { status: 201, data: await getTrip(client, user, tripcode), entity: tripcode, message: `Đã tạo chuyến ${tripcode}.` };
}

export async function addTripParcel({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH']);
  const trip = await lockTrip(client, params.code);
  if (!user.facilities.includes(trip.sourcefacilitycode)) throw notFound('Chuyến không tồn tại hoặc ngoài phạm vi.');
  if (trip.tripstatus !== 'PLANNED') throw conflict('Chỉ thêm kiện khi chuyến đang lập.');
  const parcel = await lockParcel(client, p.parcelcode);
  await assertNoBlockingIncident(client, parcel.parcelcode);
  checkLeg(trip, parcel);
  if ((await client.query(`SELECT 1 FROM trip_parcels tp JOIN trips t USING (tripcode) WHERE tp.parcelcode = $1 AND ${ACTIVE_TRIP}`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đã nằm trong chuyến đang hoạt động.');
  const { rows: [slot] } = await client.query('SELECT coalesce(max(position)+1,0) AS n FROM trip_parcels WHERE tripcode=$1', [trip.tripcode]);
  await client.query(`INSERT INTO trip_parcels (tripcode, parcelcode, parceltripstatus, position) VALUES ($1,$2,'ASSIGNED',$3)
    ON CONFLICT (tripcode, parcelcode) DO UPDATE SET parceltripstatus='ASSIGNED', position=excluded.position, loadingtime=NULL, unloadingtime=NULL`,
  [trip.tripcode, parcel.parcelcode, slot.n]);
  await checkCapacity(client, trip);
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
  const parcels = [];
  for (const item of items) {
    const parcel = await lockParcel(client, item.parcelcode);
    checkLeg(trip, parcel);
    await assertNoBlockingIncident(client, parcel.parcelcode);
    parcels.push(parcel);
  }
  await checkCapacity(client, trip);
  await client.query(`UPDATE trips SET tripstatus = 'DEPARTED', actualdeparture = now() WHERE tripcode = $1`, [trip.tripcode]);
  await client.query(`UPDATE vehicles SET vehiclestatus = 'IN_USE' WHERE vehiclecode = $1`, [trip.vehiclecode]);
  for (const parcel of parcels) {
    const status = ['RETURN_APPROVED','RETURN_IN_TRANSIT'].includes(parcel.parcelstatus) ? 'RETURN_IN_TRANSIT' : 'IN_TRANSIT';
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
  const trip = await getTrip(client, user, params.code);
  if (trip.tripstatus !== 'ARRIVED' || !user.facilities.includes(trip.destinationfacilitycode)) throw conflict('Chuyến chưa đến đúng kho của bạn.');
  const item = trip.parcels.find(row => row.parcelcode === p.parcelcode);
  if (!item) throw notFound('Kiện không nằm trong chuyến.');
  if (item.parceltripstatus !== 'LOADED') throw conflict('Kiện không còn chờ dỡ.');
  if (p.facilitycode && p.facilitycode !== trip.destinationfacilitycode) throw conflict('Kho nhận khác kho đến của chuyến.');
  const result = await receiptConfirm({ client, user, body: { ...p, tripcode: trip.tripcode,
    facilitycode: trip.destinationfacilitycode } });
  return { data: await getTrip(client, user, trip.tripcode), entity: trip.tripcode, message: result.message };
}
