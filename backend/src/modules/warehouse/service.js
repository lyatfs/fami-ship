import { priceShipment } from '../../lib/pricing.js';
import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel } from '../../lib/scope.js';
import { setParcelStatus, track, assertNoBlockingIncident } from '../../lib/events.js';
import { paged, positive, text } from '../../lib/list.js';

const RESULTS = ['MATCHED', 'MISSING', 'EXTRA', 'WRONG_CODE', 'WRONG_FACILITY', 'DAMAGED', 'PENDING_REVIEW'];
const HELD = ['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION', 'RETURN_APPROVED', 'RETURN_IN_TRANSIT'];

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
    receivedat, parcelcondition, reconciliationresult, discrepancydescription, actualweight, actuallength, actualwidth, actualheight,
    scannedcode, deliverytaskcode) VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $8 IN ('MATCHED','DAMAGED') THEN now() END,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
  [warehousereceiptcode, row.parcelcode, row.facilitycode, row.pickuptaskcode ?? null, row.tripcode ?? null, row.confirmedbyusercode,
    row.parcelcondition, row.reconciliationresult, row.discrepancydescription ?? '', row.actualweight ?? null,
    row.actuallength ?? null, row.actualwidth ?? null, row.actualheight ?? null, row.scannedcode ?? row.parcelcode,
    row.deliverytaskcode ?? null]);
  return rows[0];
}
export { insertReceipt };

export async function receiptConfirm({ client, user, body: p }) {
  if (!p.pickuptaskcode && !p.tripcode) throw invalid('Cần chọn nguồn bàn giao.');
  requireRole(user, ['WAREHOUSE']);
  if (!!p.pickuptaskcode === !!p.tripcode) throw invalid('Chọn đúng một nguồn bàn giao.');
  if (!user.facilities.includes(p.facilitycode)) throw notFound('Kho ngoài phạm vi của bạn.');
  const scan = text(p.parcelcode).toUpperCase();
  if (!scan) throw invalid('Cần mã kiện đã quét.');
  const parcel = (await client.query('SELECT * FROM parcels WHERE parcelcode=$1 FOR UPDATE', [scan])).rows[0];
  let expected = false;
  let sourceFacility;
  let pickup = null;
  let trip = null;
  if (p.pickuptaskcode) {
    pickup = (await client.query('SELECT * FROM pickup_tasks WHERE pickuptaskcode=$1 FOR UPDATE', [p.pickuptaskcode])).rows[0];
    if (!pickup || !['HANDED_OVER', 'CONFIRMED'].includes(pickup.handoverstatus)) throw conflict('Nhiệm vụ lấy chưa bàn giao.');
    sourceFacility = pickup.sourcefacilitycode;
    expected = !!(await client.query(`SELECT 1 FROM pickup_task_parcels WHERE pickuptaskcode=$1 AND parcelcode=$2 AND pickupresult='SUCCESS'`,
      [pickup.pickuptaskcode, scan])).rowCount;
  } else {
    trip = (await client.query(`SELECT t.*, r.sourcefacilitycode, r.destinationfacilitycode FROM trips t JOIN routes r USING (routecode)
      WHERE t.tripcode=$1 FOR UPDATE OF t`, [p.tripcode])).rows[0];
    if (!trip || trip.tripstatus !== 'ARRIVED') throw conflict('Chuyến chưa đến kho.');
    sourceFacility = trip.destinationfacilitycode;
    expected = !!(await client.query(`SELECT 1 FROM trip_parcels WHERE tripcode=$1 AND parcelcode=$2 AND parceltripstatus='LOADED'`,
      [trip.tripcode, scan])).rowCount;
  }
  let result = p.reconciliationresult || 'MATCHED';
  if (!RESULTS.includes(result)) throw invalid('Kết quả đối chiếu không hợp lệ.');
  if (sourceFacility !== p.facilitycode) result = 'WRONG_FACILITY';
  else if (!parcel) result = result === 'PENDING_REVIEW' ? result : 'WRONG_CODE';
  else if (!expected) result = 'EXTRA';
  else if (p.parcelcondition === 'DAMAGED' && result === 'MATCHED') result = 'DAMAGED';
  const sourceCode = pickup ? pickup.pickuptaskcode : trip.tripcode;
  const sourceColumn = pickup ? 'pickuptaskcode' : 'tripcode';
  if (parcel && (await client.query(`SELECT 1 FROM warehouse_receipts WHERE parcelcode=$1 AND ${sourceColumn}=$2
    AND reconciliationresult IN ('MATCHED','DAMAGED') AND receivedat IS NOT NULL`, [parcel.parcelcode, sourceCode])).rowCount)
    throw conflict('Kiện đã được kho nhận theo nguồn này.');
  const accepted = ['MATCHED', 'DAMAGED'].includes(result);
  if (accepted) {
    if (pickup && parcel.parcelstatus !== 'PICKED_UP' || trip && !['IN_TRANSIT', 'RETURN_IN_TRANSIT'].includes(parcel.parcelstatus))
      throw conflict('Kiện không ở trạng thái chờ nhận theo nguồn này.');
    if (trip && parcel.currentfacilitycode !== trip.sourcefacilitycode) throw conflict('Kiện không ở kho xuất của chuyến.');
  }
  const dimensions = ['weight', 'length', 'width', 'height'];
  const values = dimensions.map(key => {
    const value = p['actual' + key];
    return accepted && value != null && value !== '' ? positive(value, key) : null;
  });
  const kind = p.measurementreason ?? 'STANDARD';
  if (!['STANDARD', 'BULKY', 'MISMATCH'].includes(kind)) throw invalid('Lý do cân đo không hợp lệ.');
  const mismatch = values.some((v, i) => v !== null && parcel[dimensions[i]] != null && v !== Number(parcel[dimensions[i]]));
  const reasons = [];
  if (kind === 'BULKY') reasons.push('Hàng cồng kềnh');
  if (kind === 'MISMATCH' || mismatch) reasons.push('Sai lệch thông tin khai báo');
  if (accepted && reasons.length && values.includes(null))
    throw invalid(reasons.join(', ') + '. Cần nhập đủ khối lượng, chiều dài, rộng và cao thực tế.');
  if (parcel?.length == null && values.slice(1).some(v => v !== null) && values.slice(1).includes(null))
    throw invalid('Nhập đủ dài, rộng và cao hoặc để trống cả ba để cân đo sau.');
  const receipt = await insertReceipt(client, { parcelcode: parcel?.parcelcode ?? null, scannedcode: scan, facilitycode: p.facilitycode,
    pickuptaskcode: pickup?.pickuptaskcode, tripcode: trip?.tripcode, confirmedbyusercode: user.usercode,
    parcelcondition: result === 'DAMAGED' ? 'DAMAGED' : p.parcelcondition === 'DAMAGED' ? 'DAMAGED' : 'NORMAL',
    reconciliationresult: result, discrepancydescription: [...reasons, text(p.discrepancydescription)].filter(Boolean).join(' · '),
    actualweight: values[0], actuallength: values[1], actualwidth: values[2], actualheight: values[3] });
  if (parcel && result !== 'MATCHED' && result !== 'PENDING_REVIEW') {
    const incidentcode = await nextCode(client, 'incidents', 'incidentcode', 'SC');
    await client.query(`INSERT INTO incidents (incidentcode, parcelcode, warehousereceiptcode, incidenttype, description,
      reportedbyusercode, reportedat, incidentstatus, blocksflow) VALUES ($1,$2,$3,$4,$5,$6,now(),'OPEN',$7)`,
    [incidentcode, parcel.parcelcode, receipt.warehousereceiptcode, result, text(p.discrepancydescription) || `Sai lệch tiếp nhận: ${result}`,
      user.usercode, result === 'DAMAGED']);
  }
  if (accepted) {
    await client.query(`UPDATE parcels SET currentfacilitycode=$2, parcelcondition=$3, nextroutecode=NULL, nextfacilitycode=NULL,
      actualweight=coalesce($4,actualweight), actuallength=coalesce($5,actuallength), actualwidth=coalesce($6,actualwidth),
      actualheight=coalesce($7,actualheight), measuredbyusercode=CASE WHEN $4::numeric IS NOT NULL OR $5::numeric IS NOT NULL THEN $8 ELSE measuredbyusercode END,
      measuredat=CASE WHEN $4::numeric IS NOT NULL OR $5::numeric IS NOT NULL THEN now() ELSE measuredat END WHERE parcelcode=$1`,
    [parcel.parcelcode, p.facilitycode, receipt.parcelcondition, ...values, user.usercode]);
    if (values.some(v => v !== null)) await priceShipment(client, parcel.shipmentcode);
    if (trip) await client.query(`UPDATE trip_parcels SET parceltripstatus='UNLOADED', unloadingtime=now() WHERE tripcode=$1 AND parcelcode=$2`,
      [trip.tripcode, parcel.parcelcode]);
    if (pickup) {
      const missing = await client.query(`SELECT 1 FROM pickup_task_parcels x WHERE x.pickuptaskcode=$1 AND x.pickupresult='SUCCESS'
        AND NOT EXISTS (SELECT 1 FROM warehouse_receipts r WHERE r.pickuptaskcode=x.pickuptaskcode AND r.parcelcode=x.parcelcode
          AND r.reconciliationresult IN ('MATCHED','DAMAGED') AND r.receivedat IS NOT NULL) LIMIT 1`, [pickup.pickuptaskcode]);
      if (!missing.rowCount) await client.query(`UPDATE pickup_tasks SET handoverstatus='CONFIRMED' WHERE pickuptaskcode=$1`, [pickup.pickuptaskcode]);
    }
    const ret = trip ? (await client.query(`SELECT * FROM return_requests WHERE parcelcode=$1 AND returnstatus='IN_TRANSIT' FOR UPDATE`,
      [parcel.parcelcode])).rows[0] : null;
    let status = pickup ? 'AT_SOURCE_FACILITY' : parcel.finalfacilitycode === p.facilitycode ? 'AT_DESTINATION' : 'AT_TRANSIT_FACILITY';
    if (ret) {
      status = ret.returnfacilitycode === p.facilitycode && result !== 'DAMAGED' ? 'AT_RETURN_FACILITY' : 'RETURN_IN_TRANSIT';
      if (status === 'AT_RETURN_FACILITY') await client.query(`UPDATE return_requests SET returnstatus='AT_RETURN_FACILITY' WHERE returnrequestcode=$1`, [ret.returnrequestcode]);
    }
    await setParcelStatus(client, { parcel, status, user, note: 'Kho kiểm đếm và xác nhận kiện thực nhận', tripcode: trip?.tripcode });
  } else if (parcel) {
    await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
      usercode: user.usercode, facilitycode: p.facilitycode, tripcode: trip?.tripcode, ispublic: false, note: `Đối chiếu: ${result}` });
  }
  return { status: 201, data: receipt, entity: receipt.warehousereceiptcode,
    message: accepted ? 'Đã xác nhận kiện thực nhận.' : 'Đã lưu sai lệch; kiện chưa chuyển trạng thái.' };
}

export async function closeReceivingSession({ client, user, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  if (!!p.pickuptaskcode === !!p.tripcode || !user.facilities.includes(p.facilitycode)) throw invalid('Chọn nguồn bàn giao thuộc kho của bạn.');
  let expected;
  if (p.pickuptaskcode) {
    const task = (await client.query('SELECT * FROM pickup_tasks WHERE pickuptaskcode=$1 FOR UPDATE', [p.pickuptaskcode])).rows[0];
    if (!task || task.sourcefacilitycode !== p.facilitycode || !['HANDED_OVER','CONFIRMED'].includes(task.handoverstatus))
      throw conflict('Nhiệm vụ lấy chưa bàn giao đúng kho.');
    expected = (await client.query(`SELECT parcelcode FROM pickup_task_parcels WHERE pickuptaskcode=$1 AND pickupresult='SUCCESS'`, [task.pickuptaskcode])).rows;
  } else {
    const trip = (await client.query(`SELECT t.*, r.destinationfacilitycode FROM trips t JOIN routes r USING (routecode)
      WHERE tripcode=$1 FOR UPDATE OF t`, [p.tripcode])).rows[0];
    if (!trip || trip.tripstatus !== 'ARRIVED' || trip.destinationfacilitycode !== p.facilitycode) throw conflict('Chuyến chưa đến đúng kho.');
    expected = (await client.query(`SELECT parcelcode FROM trip_parcels WHERE tripcode=$1 AND parceltripstatus <> 'REMOVED'`, [trip.tripcode])).rows;
  }
  let count = 0;
  for (const { parcelcode } of expected) {
    const sourceColumn = p.pickuptaskcode ? 'pickuptaskcode' : 'tripcode';
    const sourceCode = p.pickuptaskcode || p.tripcode;
    const prior = await client.query(`SELECT 1 FROM warehouse_receipts WHERE parcelcode=$1 AND ${sourceColumn}=$2
      AND reconciliationresult IN ('MATCHED','DAMAGED','MISSING','PENDING_REVIEW') LIMIT 1`, [parcelcode, sourceCode]);
    if (prior.rowCount) continue;
    await receiptConfirm({ client, user, body: { ...p, parcelcode, reconciliationresult: 'MISSING' } });
    count++;
  }
  return { data: { missing: count }, entity: p.pickuptaskcode || p.tripcode, message: `Đã chốt kiểm đếm: ${count} kiện thiếu.` };
}

export async function resolveReceipt({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE', 'MANAGER']);
  const row = (await client.query('SELECT * FROM warehouse_receipts WHERE warehousereceiptcode = $1 FOR UPDATE', [params.code])).rows[0];
  if (!row || (user.role === 'WAREHOUSE' && !user.facilities.includes(row.facilitycode))) throw notFound('Phiếu nhận không tồn tại hoặc ngoài kho của bạn.');
  const resolution = text(p.resolution);
  if (!resolution) throw invalid('Cần nhập kết quả xử lý.');
  if (p.reconciliationresult && row.reconciliationresult !== 'PENDING_REVIEW') throw conflict('Chỉ kết luận lại phiếu đang chờ kiểm tra.');
  if (p.reconciliationresult && !RESULTS.includes(p.reconciliationresult)) throw invalid('Kết quả đối chiếu không hợp lệ.');
  if (['MATCHED', 'DAMAGED'].includes(p.reconciliationresult)) {
    requireRole(user, ['WAREHOUSE']);
    const scan = text(p.parcelcode) || row.parcelcode || row.scannedcode;
    await receiptConfirm({ client, user, body: { parcelcode: scan, facilitycode: row.facilitycode,
      pickuptaskcode: row.pickuptaskcode, tripcode: row.tripcode, reconciliationresult: p.reconciliationresult,
      parcelcondition: p.reconciliationresult === 'DAMAGED' ? 'DAMAGED' : row.parcelcondition,
      measurementreason: p.measurementreason, actualweight: p.actualweight, actuallength: p.actuallength,
      actualwidth: p.actualwidth, actualheight: p.actualheight, discrepancydescription: resolution } });
  }
  const updated = (await client.query(`UPDATE warehouse_receipts SET resolution=$2, resolvedbyusercode=$3, resolvedat=now(),
    reconciliationresult=CASE WHEN $4::text IS NULL OR $4 IN ('MATCHED','DAMAGED') THEN reconciliationresult ELSE $4 END,
    parcelcode=coalesce($5,parcelcode) WHERE warehousereceiptcode=$1 RETURNING *`,
  [row.warehousereceiptcode, resolution, user.usercode, p.reconciliationresult || null, p.parcelcode || null])).rows[0];
  if (row.parcelcode) {
    const parcel = await lockParcel(client, row.parcelcode);
    await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
      usercode: user.usercode, facilitycode: row.facilitycode, ispublic: false,
      note: `Ghi chú phiếu ${row.warehousereceiptcode}: ${resolution}` });
  }
  return { data: updated, entity: row.warehousereceiptcode, message: 'Đã lưu kết quả xử lý sai lệch.' };
}

async function sortable(client, user, code) {
  const parcel = await lockParcel(client, code);
  if (!user.facilities.includes(parcel.currentfacilitycode)) throw notFound('Kiện ngoài kho của bạn.');
  if (!HELD.includes(parcel.parcelstatus)) throw conflict('Kiện chưa ở bước phân loại.');
  if (!(await client.query(`SELECT 1 FROM warehouse_receipts WHERE parcelcode=$1 AND facilitycode=$2
    AND reconciliationresult IN ('MATCHED','DAMAGED')`, [parcel.parcelcode, parcel.currentfacilitycode])).rowCount)
    throw conflict('Kho hiện tại chưa xác nhận thực nhận kiện.');
  if ((await client.query(`SELECT 1 FROM trip_parcels tp JOIN trips t USING (tripcode) WHERE tp.parcelcode=$1
    AND tp.parceltripstatus IN ('ASSIGNED','LOADED') AND t.tripstatus <> 'CANCELLED'`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đang thuộc chuyến vận tải.');
  return parcel;
}

function firstRoute(routes, from, destination) {
  const queue = [{ facility: from, minutes: 0, legs: 0, first: null }];
  const best = new Map([[from, 0]]);
  while (queue.length) {
    queue.sort((a, b) => a.minutes - b.minutes || a.legs - b.legs || String(a.first?.routecode || '').localeCompare(String(b.first?.routecode || '')));
    const current = queue.shift();
    if (current.facility === destination) return current.first;
    for (const route of routes.filter(r => r.sourcefacilitycode === current.facility)) {
      const minutes = current.minutes + Number(route.estimatedtraveltime);
      if (!(minutes < (best.get(route.destinationfacilitycode) ?? Infinity))) continue;
      best.set(route.destinationfacilitycode, minutes);
      queue.push({ facility: route.destinationfacilitycode, minutes, legs: current.legs + 1, first: current.first || route });
    }
  }
  return null;
}

export async function sortParcel({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE', 'DISPATCH']);
  const parcel = await sortable(client, user, params.code);
  await assertNoBlockingIncident(client, parcel.parcelcode);
  const returning = (await client.query(`SELECT * FROM return_requests WHERE parcelcode=$1 AND returnstatus IN ('APPROVED','IN_TRANSIT')
    ORDER BY createdat DESC LIMIT 1`, [parcel.parcelcode])).rows[0];
  let destination = returning?.returnfacilitycode;
  if (!destination) {
    const shipment = (await client.query('SELECT * FROM shipments WHERE shipmentcode=$1', [parcel.shipmentcode])).rows[0];
    const areas = (await client.query(`SELECT DISTINCT a.facilitycode, a.districtcode FROM service_areas a JOIN facilities f USING (facilitycode)
      WHERE a.serviceareastatus='ACTIVE' AND a.serviceareatype IN ('DELIVERY','BOTH') AND f.operatingstatus='ACTIVE'
      AND a.provincecode=$1 AND (a.districtcode=$2 OR a.districtcode IS NULL)`, [shipment.deliveryprovincecode, shipment.deliverydistrictcode])).rows;
    const matching = areas.some(a => a.districtcode === shipment.deliverydistrictcode && a.districtcode !== null)
      ? areas.filter(a => a.districtcode === shipment.deliverydistrictcode) : areas.filter(a => a.districtcode === null);
    const facilities = [...new Set(matching.map(a => a.facilitycode))];
    if (facilities.length !== 1) throw conflict('Chưa xác định được duy nhất kho giao từ vùng phục vụ.');
    destination = facilities[0];
  }
  if (p.finalfacilitycode && p.finalfacilitycode !== destination) throw invalid('Kho đích khác vùng phục vụ.');
  const activeRoutes = (await client.query(`SELECT r.* FROM routes r JOIN facilities f ON f.facilitycode=r.destinationfacilitycode
    WHERE r.routestatus='ACTIVE' AND f.operatingstatus='ACTIVE' AND r.estimatedtraveltime > 0 ORDER BY r.routecode`)).rows;
  const route = parcel.currentfacilitycode === destination ? null : firstRoute(activeRoutes, parcel.currentfacilitycode, destination);
  if (parcel.currentfacilitycode !== destination && !route) throw conflict('Không có tuyến hoạt động đến kho cần đến.');
  const { rows } = await client.query(`UPDATE parcels SET finalfacilitycode=CASE WHEN $2 THEN finalfacilitycode ELSE $3 END,
    nextroutecode=$4, nextfacilitycode=$5, storagelocation=$6 WHERE parcelcode=$1 RETURNING *`,
  [parcel.parcelcode, !!returning, destination, route?.routecode ?? null, route?.destinationfacilitycode ?? destination, text(p.storagelocation)]);
  if (!returning && !route && ['AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY'].includes(parcel.parcelstatus)) {
    await setParcelStatus(client, { parcel: rows[0], status: 'AT_DESTINATION', user, note: 'Phân loại tại kho đích, sẵn sàng giao hàng' });
  } else {
    await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
      usercode: user.usercode, facilitycode: parcel.currentfacilitycode, ispublic: false, note: `Phân loại ${route?.routecode || destination}` });
  }
  return { data: rows[0], entity: parcel.parcelcode, message: route ? `Chặng tiếp theo: ${route.routecode}.` : 'Kiện đã ở kho cần đến.' };
}

export async function recordMeasurements({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const parcel = await sortable(client, user, params.code);
  const values = ['actualweight', 'actuallength', 'actualwidth', 'actualheight'].map((key) => positive(p[key], key));
  const { rows } = await client.query(`UPDATE parcels SET actualweight=$2, actuallength=$3, actualwidth=$4, actualheight=$5,
    measuredbyusercode=$6, measuredat=now() WHERE parcelcode=$1 RETURNING *`, [parcel.parcelcode, ...values, user.usercode]);
  await priceShipment(client, parcel.shipmentcode);
  await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
    usercode: user.usercode, facilitycode: parcel.currentfacilitycode, ispublic: false, note: 'Kho ghi nhận số đo thực tế' });
  return { data: rows[0], entity: parcel.parcelcode, message: 'Đã lưu số đo thực tế.' };
}

export async function releaseHeldParcel({ client, user, params }) {
  requireRole(user, ['WAREHOUSE']);
  const parcel = await lockParcel(client, params.code);
  if (!user.facilities.includes(parcel.currentfacilitycode)) throw notFound('Kiện ngoài kho của bạn.');
  await assertNoBlockingIncident(client, parcel.parcelcode);
  if (!(await client.query(`SELECT 1 FROM warehouse_receipts WHERE parcelcode=$1 AND facilitycode=$2
    AND reconciliationresult IN ('MATCHED','DAMAGED') AND receivedat IS NOT NULL`, [parcel.parcelcode, parcel.currentfacilitycode])).rowCount)
    throw conflict('Kho chưa xác nhận thực nhận kiện.');
  const returning = (await client.query(`SELECT * FROM return_requests WHERE parcelcode=$1 AND returnstatus='IN_TRANSIT' FOR UPDATE`,
    [parcel.parcelcode])).rows[0];
  let status;
  if (returning && parcel.parcelstatus === 'RETURN_IN_TRANSIT' && parcel.currentfacilitycode === returning.returnfacilitycode) {
    status = 'AT_RETURN_FACILITY';
    await client.query(`UPDATE return_requests SET returnstatus='AT_RETURN_FACILITY' WHERE returnrequestcode=$1`, [returning.returnrequestcode]);
  } else if (!returning && parcel.parcelstatus === 'IN_TRANSIT' && parcel.currentfacilitycode === parcel.finalfacilitycode) {
    status = 'AT_DESTINATION';
  } else throw conflict('Kiện không chờ giải phóng tại kho đích hoặc kho hoàn.');
  await setParcelStatus(client, { parcel, status, user, note: 'Đã xử lý sự cố chặn và giải phóng kiện' });
  return { data: { parcelcode: parcel.parcelcode, parcelstatus: status }, entity: parcel.parcelcode, message: 'Đã giải phóng kiện.' };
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
