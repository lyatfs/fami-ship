import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { lockParcel, parcelScope, assertParcelInScope } from '../../lib/scope.js';
import { setParcelStatus, track, assertNoBlockingIncident } from '../../lib/events.js';
import { paged, positive, text } from '../../lib/list.js';
import { insertReceipt } from '../warehouse/service.js';

const RETURN_SELECT = `SELECT r.*, coalesce((SELECT json_agg(h ORDER BY h.handedoverat) FROM return_handovers h
  WHERE h.returnrequestcode = r.returnrequestcode), '[]') AS handovers FROM return_requests r JOIN parcels p ON p.parcelcode = r.parcelcode`;

function visibleWhere(user, params) {
  const scope = parcelScope(user, 'p', params.length);
  params.push(...scope.params);
  if (user.role !== 'WAREHOUSE') return scope.sql;
  // Warehouse staff also see returns heading to their return facility.
  params.push(user.facilities);
  return `(${scope.sql} OR r.returnfacilitycode = ANY($${params.length}))`;
}
export async function listReturns(db, user, filters) {
  const params = [];
  let where = visibleWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND r.returnstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (r.returnrequestcode ILIKE $${params.length} OR r.parcelcode ILIKE $${params.length})`; }
  return paged(db, `${RETURN_SELECT} WHERE ${where}`, params, { orderBy: 'createdat DESC, returnrequestcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getReturn(db, user, code) {
  const params = [code];
  const where = visibleWhere(user, params);
  const { rows } = await db.query(`${RETURN_SELECT} WHERE r.returnrequestcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Yêu cầu hoàn không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

async function lockReturn(client, code) {
  const { rows } = await client.query('SELECT * FROM return_requests WHERE returnrequestcode = $1 FOR UPDATE', [code]);
  if (!rows[0]) throw notFound('Yêu cầu hoàn không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const reload = async (client, code) => (await client.query(RETURN_SELECT + ' WHERE r.returnrequestcode = $1', [code])).rows[0];

export async function createReturn({ client, user, body: p }) {
  requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
  const parcel = await lockParcel(client, p.parcelcode);
  await assertParcelInScope(client, user, parcel.parcelcode);
  if (parcel.parcelstatus !== 'AT_DESTINATION') throw conflict('Yêu cầu hoàn chỉ được tạo khi kiện ở kho đích.');
  if ((await client.query(`SELECT 1 FROM return_requests WHERE parcelcode = $1 AND returnstatus NOT IN ('REJECTED','CANCELLED')`, [parcel.parcelcode])).rowCount)
    throw conflict('Kiện đã có yêu cầu hoàn đang hoạt động.');
  const reason = text(p.returnreason);
  if (!reason) throw invalid('Cần nhập lý do hoàn.');
  if (!text(p.returnaddress)) throw invalid('Cần nhập địa chỉ nhận lại.');
  const facility = text(p.returnfacilitycode);
  if (!facility) throw invalid('Cần chọn kho nhận hoàn.');
  if (!(await client.query('SELECT 1 FROM facilities WHERE facilitycode = $1', [facility])).rowCount) throw notFound('Kho nhận hoàn không tồn tại.');
  const returnfee = p.returnfee === undefined || p.returnfee === null || p.returnfee === '' ? null : positive(p.returnfee, 'Phí hoàn', true);
  if (returnfee !== null && !Number.isSafeInteger(returnfee)) throw invalid('Phí hoàn phải là số nguyên đồng.');
  if (p.returnfeepayer !== undefined && !['SHOP', 'RECEIVER'].includes(p.returnfeepayer)) throw invalid('Bên trả phí hoàn không hợp lệ.');
  if (p.returnrecipienttype !== undefined && !['SHOP', 'SENDER'].includes(p.returnrecipienttype)) throw invalid('Bên nhận hoàn không hợp lệ.');
  const attempt = (await client.query(`SELECT a.deliveryattemptcode FROM delivery_attempts a JOIN delivery_tasks t USING (deliverytaskcode)
    WHERE t.parcelcode = $1 ORDER BY a.deliverytime DESC, a.deliveryattemptcode DESC LIMIT 1`, [parcel.parcelcode])).rows[0];
  const returnrequestcode = await nextCode(client, 'return_requests', 'returnrequestcode', 'HH');
  await client.query(`INSERT INTO return_requests (returnrequestcode, shipmentcode, parcelcode, deliveryattemptcode, returnreason, returnfacilitycode,
    returnrecipienttype, returnaddress, returnfee, returnfeepayer, createdat, createdbyusercode, returnstatus)
    VALUES ($1,$2,$3,$4,$5,$6,$11,$7,$8,$9,now(),$10,'REQUESTED')`,
  [returnrequestcode, parcel.shipmentcode, parcel.parcelcode, attempt?.deliveryattemptcode ?? null, reason, facility, text(p.returnaddress), returnfee,
    p.returnfeepayer === 'RECEIVER' ? 'RECEIVER' : 'SHOP', user.usercode, p.returnrecipienttype === 'SENDER' ? 'SENDER' : 'SHOP']);
  return { status: 201, data: await reload(client, returnrequestcode), entity: returnrequestcode, message: `Đã tạo yêu cầu ${returnrequestcode}; chờ Quản lý duyệt.` };
}

export async function decideReturn({ client, user, params, body: p }) {
  requireRole(user, ['MANAGER']);
  const row = await lockReturn(client, params.code);
  if (row.returnstatus !== 'REQUESTED') throw conflict('Yêu cầu đã được xử lý.');
  const parcel = await lockParcel(client, row.parcelcode);
  if (parcel.parcelstatus !== 'AT_DESTINATION') throw conflict('Kiện phải ở kho đích để duyệt hoàn.');
  if (!['APPROVED', 'REJECTED'].includes(p.decision)) throw invalid('Quyết định duyệt hoàn không hợp lệ.');
  const status = p.decision;
  await client.query('UPDATE return_requests SET returnstatus = $2, approvedbyusercode = $3, approvedat = now() WHERE returnrequestcode = $1', [row.returnrequestcode, status, user.usercode]);
  if (status === 'APPROVED') await setParcelStatus(client, { parcel, status: 'RETURN_APPROVED', user, note: 'Quản lý đã duyệt yêu cầu hoàn', ispublic: false });
  return { data: await reload(client, row.returnrequestcode), entity: row.returnrequestcode, message: status === 'APPROVED' ? 'Đã duyệt hoàn.' : 'Đã từ chối yêu cầu hoàn.' };
}

export async function departReturn({ client, user, params }) {
  requireRole(user, ['DISPATCH']);
  const row = await lockReturn(client, params.code);
  const parcel = await lockParcel(client, row.parcelcode);
  if (!user.facilities.includes(parcel.currentfacilitycode)) throw notFound('Kho ngoài phạm vi điều phối.');
  if (row.returnstatus !== 'APPROVED') throw conflict('Yêu cầu chưa được duyệt.');
  await client.query(`UPDATE return_requests SET returnstatus = 'IN_TRANSIT' WHERE returnrequestcode = $1`, [row.returnrequestcode]);
  await setParcelStatus(client, { parcel, status: 'RETURN_IN_TRANSIT', user, note: 'Bắt đầu vận chuyển hoàn' });
  return { data: await reload(client, row.returnrequestcode), entity: row.returnrequestcode, message: 'Hàng hoàn đang vận chuyển.' };
}

export async function receiveReturn({ client, user, params }) {
  requireRole(user, ['WAREHOUSE']);
  const row = await lockReturn(client, params.code);
  if (!user.facilities.includes(row.returnfacilitycode)) throw notFound('Yêu cầu hoàn không tồn tại hoặc ngoài phạm vi.');
  if (row.returnstatus !== 'IN_TRANSIT') throw conflict('Chưa đến kho nhận hoàn trong phạm vi của bạn.');
  const parcel = await lockParcel(client, row.parcelcode);
  await client.query('UPDATE parcels SET currentfacilitycode = $2 WHERE parcelcode = $1', [parcel.parcelcode, row.returnfacilitycode]);
  await client.query(`UPDATE return_requests SET returnstatus = 'AT_RETURN_FACILITY' WHERE returnrequestcode = $1`, [row.returnrequestcode]);
  await insertReceipt(client, { parcelcode: parcel.parcelcode, facilitycode: row.returnfacilitycode, confirmedbyusercode: user.usercode,
    parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: 'Nhận hàng hoàn' });
  await setParcelStatus(client, { parcel, status: 'AT_RETURN_FACILITY', user, note: 'Kho nhận hoàn xác nhận nhận kiện' });
  return { data: await reload(client, row.returnrequestcode), entity: row.returnrequestcode, message: 'Đã nhận hàng hoàn tại kho.' };
}

export async function cancelReturn({ client, user, params, body: p }) {
  requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
  const row = await lockReturn(client, params.code);
  const parcel = await lockParcel(client, row.parcelcode);
  await assertParcelInScope(client, user, parcel.parcelcode);
  if (!['REQUESTED', 'APPROVED'].includes(row.returnstatus) || !['AT_DESTINATION', 'RETURN_APPROVED'].includes(parcel.parcelstatus))
    throw conflict('Chỉ hủy yêu cầu hoàn trước khi xuất chuyến.');
  if ((await client.query(`SELECT 1 FROM trip_parcels tp JOIN trips t USING (tripcode) WHERE tp.parcelcode=$1
    AND tp.parceltripstatus IN ('ASSIGNED','LOADED') AND t.tripstatus IN ('PLANNED','READY','DEPARTED')`, [parcel.parcelcode])).rowCount)
    throw conflict('Cần dỡ và bỏ kiện khỏi chuyến trước khi hủy hoàn.');
  const reason = text(p.reason);
  if (!reason) throw invalid('Cần lý do hủy yêu cầu hoàn.');
  await client.query(`UPDATE return_requests SET returnstatus='CANCELLED', cancelreason=$2, cancelledbyusercode=$3, cancelledat=now()
    WHERE returnrequestcode=$1`, [row.returnrequestcode, reason, user.usercode]);
  if (parcel.parcelstatus === 'RETURN_APPROVED') await setParcelStatus(client, { parcel, status: 'AT_DESTINATION', user,
    note: `Hủy yêu cầu hoàn: ${reason}`, ispublic: false });
  return { data: await reload(client, row.returnrequestcode), entity: row.returnrequestcode, message: 'Đã hủy yêu cầu hoàn.' };
}

export async function createReturnHandover({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const row = await lockReturn(client, params.code);
  if (!user.facilities.includes(row.returnfacilitycode) || row.returnstatus !== 'AT_RETURN_FACILITY') throw notFound('Hàng hoàn chưa ở kho của bạn.');
  const parcel = await lockParcel(client, row.parcelcode);
  if (parcel.parcelstatus !== 'AT_RETURN_FACILITY' || parcel.currentfacilitycode !== row.returnfacilitycode) throw conflict('Kiện chưa được kho nhận hoàn.');
  await assertNoBlockingIncident(client, parcel.parcelcode);
  if (!(await client.query(`SELECT 1 FROM warehouse_receipts WHERE parcelcode=$1 AND facilitycode=$2
    AND reconciliationresult IN ('MATCHED','DAMAGED') AND receivedat IS NOT NULL`, [parcel.parcelcode, row.returnfacilitycode])).rowCount)
    throw conflict('Kho chưa xác nhận thực nhận kiện.');
  if ((await client.query(`SELECT 1 FROM return_handovers WHERE returnrequestcode=$1 AND handoverstatus='PENDING'`, [row.returnrequestcode])).rowCount)
    throw conflict('Đã có phiếu bàn giao đang chờ xác nhận.');
  const recipienttype = p.recipienttype || row.returnrecipienttype;
  if (recipienttype !== row.returnrecipienttype) throw invalid('Bên nhận phải khớp yêu cầu hoàn.');
  const code = await nextCode(client, 'return_handovers', 'returnhandovercode', 'BG');
  const handover = (await client.query(`INSERT INTO return_handovers (returnhandovercode, returnrequestcode, facilitycode, recipienttype,
    recipientname, recipientphone, createdbyusercode, createdat, handoverstatus)
    VALUES ($1,$2,$3,$4,$5,$6,$7,now(),'PENDING') RETURNING *`,
  [code, row.returnrequestcode, row.returnfacilitycode, recipienttype, text(p.recipientname), text(p.recipientphone), user.usercode])).rows[0];
  await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
    usercode: user.usercode, facilitycode: row.returnfacilitycode, ispublic: false, note: `Lập phiếu bàn giao ${code}` });
  return { status: 201, data: handover, entity: code, message: 'Đã lập phiếu bàn giao hoàn.' };
}

export async function confirmReturnHandover({ client, user, params, body: p }) {
  requireRole(user, ['WAREHOUSE']);
  const handover = (await client.query('SELECT * FROM return_handovers WHERE returnhandovercode=$1 FOR UPDATE', [params.code])).rows[0];
  if (!handover || !user.facilities.includes(handover.facilitycode)) throw notFound('Phiếu bàn giao ngoài kho của bạn.');
  if (handover.handoverstatus !== 'PENDING') throw conflict('Phiếu đã chốt.');
  const row = await lockReturn(client, handover.returnrequestcode);
  if (row.returnstatus !== 'AT_RETURN_FACILITY') throw conflict('Yêu cầu hoàn không còn chờ bàn giao.');
  const parcel = await lockParcel(client, row.parcelcode);
  const status = p.handoverstatus;
  if (!['CONFIRMED', 'REJECTED'].includes(status)) throw invalid('Kết quả bàn giao không hợp lệ.');
  if (status === 'CONFIRMED' && !text(p.receivedbyname)) throw invalid('Cần tên người nhận thực tế.');
  const updated = (await client.query(`UPDATE return_handovers SET handoverstatus=$2, receivedbyname=$3, receivedbyphone=$4,
    handoverproof=$5, handedoverbyusercode=$6, handedoverat=now() WHERE returnhandovercode=$1 RETURNING *`,
  [handover.returnhandovercode, status, text(p.receivedbyname), text(p.receivedbyphone), text(p.handoverproof), user.usercode])).rows[0];
  if (status === 'CONFIRMED') {
    await client.query(`UPDATE return_requests SET returnstatus='COMPLETED' WHERE returnrequestcode=$1`, [row.returnrequestcode]);
    await setParcelStatus(client, { parcel, status: 'RETURNED', user, note: 'Đã bàn giao thực tế cho Shop/người gửi' });
  } else await track(client, { shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, newstatus: parcel.parcelstatus,
    usercode: user.usercode, facilitycode: row.returnfacilitycode, note: 'Bàn giao bị từ chối; kiện tiếp tục chờ ở kho' });
  return { data: updated, entity: handover.returnhandovercode,
    message: status === 'CONFIRMED' ? 'Đã hoàn tất bàn giao hàng hoàn.' : 'Đã ghi nhận từ chối bàn giao.' };
}
