import { randomUUID } from 'node:crypto';
import { COD_MAX, nationalPhone } from '../../lib/shipment-input.js';
import { defaultPolicy, priceShipment, quote } from '../../lib/pricing.js';
import { requireRole, canView } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode, vnStamp } from '../../lib/codes.js';
import { parcelScope } from '../../lib/scope.js';
import { setParcelStatus, track } from '../../lib/events.js';
import { paged, text } from '../../lib/list.js';
import { activeAreas, addressArea, checkArea, deliveryArea } from './areas.js';

const REQUIRED = ['sendername', 'senderphone', 'senderaddress', 'senderprovincecode', 'senderdistrictcode',
  'receivername', 'receiverphone', 'receiveraddress', 'receiverprovincecode', 'receiverdistrictcode',
  'pickupaddress', 'deliveryaddress', 'parceldescription'];
const VN_DAY = col => `(${col} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

const PARCELS_JSON = `coalesce((SELECT json_agg(json_build_object('parcelcode', p2.parcelcode, 'parcelstatus', p2.parcelstatus,
  'weight', p2.weight, 'length', p2.length, 'width', p2.width, 'height', p2.height,
  'actualweight', p2.actualweight, 'actuallength', p2.actuallength, 'actualwidth', p2.actualwidth, 'actualheight', p2.actualheight,
  'currentfacilitycode', p2.currentfacilitycode, 'finalfacilitycode', p2.finalfacilitycode) ORDER BY p2.parcelcode)
  FROM parcels p2 WHERE p2.shipmentcode = s.shipmentcode), '[]') AS parcels`;

function visibleWhere(user, filters, params) {
  const scope = parcelScope(user, 'p', params.length);
  params.push(...scope.params);
  const where = [`EXISTS (SELECT 1 FROM parcels p WHERE p.shipmentcode = s.shipmentcode AND ${scope.sql})`];
  const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (filters.q) add(`(s.shipmentcode ILIKE ? OR s.externalordercode ILIKE ? OR s.receivername ILIKE ? OR s.receiverphone ILIKE ?)`, `%${filters.q}%`);
  if (filters.status) add('s.shipmentstatus = ?', filters.status);
  if (filters.shopcode) add('s.shopcode = ?', filters.shopcode);
  if (filters.from) add(`${VN_DAY('s.createddate')} >= ?::date`, filters.from);
  if (filters.to) add(`${VN_DAY('s.createddate')} <= ?::date`, filters.to);
  return where.join(' AND ');
}

export async function listShipments(db, user, filters) {
  const params = [];
  const where = visibleWhere(user, filters, params);
  return paged(db, `SELECT s.*, ${PARCELS_JSON} FROM shipments s WHERE ${where}`, params,
    { orderBy: 'createddate DESC, shipmentcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getShipment(db, user, code) {
  const params = [code];
  const where = visibleWhere(user, {}, params);
  const { rows } = await db.query(`SELECT s.*, ${PARCELS_JSON} FROM shipments s WHERE s.shipmentcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Vận đơn không tồn tại hoặc ngoài phạm vi.');
  const shipment = rows[0];
  shipment.tracking = (await db.query('SELECT * FROM tracking_events WHERE shipmentcode = $1 ORDER BY occurredat, trackingeventcode', [code])).rows;
  shipment.pickupTasks = (await db.query(`SELECT t.*, coalesce((SELECT array_agg(parcelcode ORDER BY parcelcode) FROM pickup_task_parcels x
    WHERE x.pickuptaskcode = t.pickuptaskcode), '{}') AS parcelcodes FROM pickup_tasks t WHERE t.shipmentcode = $1 ORDER BY t.pickuptaskcode`, [code])).rows;
  shipment.codTransaction = (await canView(db, user, 'cod'))
    ? (await db.query('SELECT * FROM cod_transactions WHERE shipmentcode = $1', [code])).rows[0] ?? null
    : undefined;
  return shipment;
}

async function lockOwnShipment(client, user, code) {
  const { rows } = await client.query('SELECT * FROM shipments WHERE shipmentcode = $1 FOR UPDATE', [code]);
  if (!rows[0] || !user.shops.includes(rows[0].shopcode)) throw notFound('Vận đơn không tồn tại hoặc ngoài phạm vi Shop.');
  return rows[0];
}

// The compact form has six fields. Sender and area still come from the Shop.
const hasDeclaredSize = p => ['length', 'width', 'height'].some(key => p?.[key] != null);

async function shopForm(db, user, body) {
  const { rows: [shop] } = await db.query(`SELECT contactname, contactphone, defaultpickupaddress
    FROM shops WHERE shopcode=$1 AND cooperationstatus='ACTIVE'`, [user.shops[0]]);
  if (!shop) throw conflict('Không tìm thấy hồ sơ Shop đang hoạt động.');
  const sendername = text(shop.contactname);
  const senderphone = text(shop.contactphone);
  const pickupaddress = text(shop.defaultpickupaddress);
  if (!sendername || !nationalPhone(senderphone) || !pickupaddress)
    throw invalid('Hồ sơ Shop cần có người liên hệ, số điện thoại hợp lệ và địa chỉ lấy hàng. Hãy nhờ quản trị viên cập nhật.');
  const pickup = addressArea(pickupaddress, await activeAreas(db, 'PICKUP'));
  if (!pickup) throw invalid('Cần cập nhật địa chỉ trong vùng lấy hàng ở hồ sơ Shop.');
  const delivery = await deliveryArea(db, body.receiveraddress);
  return {
    sendername, senderphone, senderaddress: pickupaddress, pickupaddress,
    senderprovincecode: pickup.province, senderdistrictcode: pickup.district,
    receivername: body.receivername, receiverphone: body.receiverphone,
    receiveraddress: body.receiveraddress, deliveryaddress: body.receiveraddress,
    receiverprovincecode: delivery.province, receiverdistrictcode: delivery.district,
    parceldescription: body.parceldescription, weight: body.weight, codamount: body.codamount,
    declaredvalue: 0, shippingfeepayer: 'SHOP',
  };
}

export async function estimateShipment(db, user, body) {
  requireRole(user, ['SHOP']);
  await requireActiveShop(db, user);
  const p = hasDeclaredSize(body) ? body : await shopForm(db, user, body);
  const policy = defaultPolicy();
  const result = quote(p.senderprovincecode, p.receiverprovincecode, [declaredParcel(p)], policy);
  const quoteid = randomUUID();
  await db.query('DELETE FROM shop_form_quotes WHERE expiresat<=now()');
  const { rows: [row] } = await db.query(`INSERT INTO shop_form_quotes(quoteid,usercode,shopcode,inputs,policy,expiresat)
    VALUES($1,$2,$3,$4,$5,now()+interval '15 minutes') RETURNING expiresat`,
    [quoteid, user.usercode, user.shops[0], quoteInputs(p), policy]);
  return { ...result, quoteid, expiresat: row.expiresat };
}

function quoteInputs(p) {
  return { from: text(p.senderprovincecode), to: text(p.receiverprovincecode),
    payer: p.shippingfeepayer ?? 'SHOP', weight: Number(p.weight),
    size: ['length','width','height'].map(k => p[k] == null ? null : Number(p[k])) };
}

async function redeemQuote(client, user, id, p) {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
    throw invalid('Hãy xem báo giá trước khi xác nhận.');
  // The DELETE rolls back with the shipment on failure. Only one creation can use the quote.
  const { rows: [row] } = await client.query(`DELETE FROM shop_form_quotes WHERE quoteid=$1
    AND usercode=$2 AND shopcode=$3 AND inputs=$4::jsonb AND expiresat>clock_timestamp() RETURNING policy`,
  [id,user.usercode,user.shops[0],quoteInputs(p)]);
  if (!row) throw conflict('Báo giá đã hết hạn, đã dùng hoặc thông tin tính cước đã đổi. Vui lòng xem lại cước.');
  return row.policy;
}

function declaredParcel({ weight, length, width, height }) {
  return { weight, length, width, height };
}

export async function requireActiveShop(client, user) {
  requireRole(user, ['SHOP']);
  const shopcode = user.shops[0];
  if (!shopcode) throw notFound('Tài khoản chưa được liên kết Shop.');
  const { rows } = await client.query(`SELECT cooperationstatus FROM shops JOIN user_shops USING (shopcode)
    WHERE shopcode=$1 AND usercode=$2 AND linkstatus='ACTIVE' FOR SHARE`, [shopcode, user.usercode]);
  if (!rows[0]) throw notFound('Tài khoản chưa được liên kết Shop.');
  if (rows[0].cooperationstatus !== 'ACTIVE') throw conflict('Shop ngừng hoạt động.');
}

async function createdShipment(client, user, shipmentcode) {
  const data = await getShipment(client, user, shipmentcode);
  if (data.shopcode !== user.shops[0]) throw notFound();
  return { data, message: `Đã tạo vận đơn ${shipmentcode}.` };
}

export function replayShipment(client, user, { shipmentcode }) {
  return createdShipment(client, user, shipmentcode);
}

function formNumber(value, field, min, max, pattern = /^\d+$/) {
  if (!['string', 'number'].includes(typeof value) || !pattern.test(String(value)) || Number(value) < min || Number(value) > max)
    throw invalid(`Giá trị ${field} không hợp lệ.`);
  return Number(value);
}

export async function createShipment({ client, user, body }) {
  requireRole(user, ['SHOP']);
  const shopcode = user.shops[0];
  const declared = hasDeclaredSize(body);
  if (!declared && (body.shippingfeepayer && body.shippingfeepayer !== 'SHOP' || Number(body.declaredvalue ?? 0) !== 0))
    throw invalid('Biểu mẫu Shop chưa hỗ trợ khai giá hoặc chuyển cước cho người nhận.');
  const p = declared ? {...body} : await shopForm(client, user, body);
  for (const field of REQUIRED) {
    if (!declared && field.endsWith('districtcode')) continue;
    if (typeof p[field] !== 'string' || !text(p[field])) throw invalid(`Vui lòng nhập ${field}.`);
  }
  for (const field of ['senderphone','receiverphone']) {
    p[field] = nationalPhone(p[field]);
    if (!p[field]) throw invalid('Số điện thoại không hợp lệ.');
  }
  formNumber(p.weight, 'weight', 0.01, 99999999.99, /^\d+(?:\.\d{1,2})?$/);
  const dimensions = ['length', 'width', 'height'].map(field => declared ? formNumber(p[field], field, 1, 99999999) : null);
  const codamount = formNumber(p.codamount, 'COD', 0, COD_MAX);
  const declaredvalue = formNumber(p.declaredvalue, 'Giá trị khai báo', 0, Number.MAX_SAFE_INTEGER);
  if (p.shippingfeepayer !== undefined && !['SHOP', 'RECEIVER'].includes(p.shippingfeepayer)) throw invalid('Bên trả phí không hợp lệ.');
  const senderprovince = text(p.senderprovincecode);
  const receiverprovince = text(p.receiverprovincecode);
  await checkArea(client, senderprovince, text(p.senderdistrictcode), 'PICKUP');
  await checkArea(client, receiverprovince, text(p.receiverdistrictcode), 'DELIVERY');
  const externalordercode = text(p.externalordercode);
  if (externalordercode && (await client.query('SELECT 1 FROM shipments WHERE shopcode = $1 AND externalordercode = $2', [shopcode, externalordercode])).rowCount)
    throw conflict('Mã đơn ngoài đã tồn tại trong Shop này.');

  const quotedPolicy = body.quoteid === undefined ? undefined : await redeemQuote(client,user,body.quoteid,p);
  quote(senderprovince, receiverprovince, [declaredParcel(p)], quotedPolicy);
  const stamp = vnStamp();
  const shipmentcode = await nextCode(client, 'shipments', 'shipmentcode', `VD${stamp}`);
  const parcelcode = await nextCode(client, 'parcels', 'parcelcode', `K${stamp}`);
  await client.query(`INSERT INTO shipments (shipmentcode, shopcode, createddate, ordersource, externalordercode, sendername, senderphone, senderaddress,
    senderprovincecode, senderdistrictcode, receivername, receiverphone, receiveraddress, receiverprovincecode, receiverdistrictcode, pickupaddress,
    deliveryaddress, pickupprovincecode, pickupdistrictcode, deliveryprovincecode, deliverydistrictcode, shippingfeepayer, codamount, declaredvalue, shipmentstatus)
    VALUES ($1,$2,now(),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$8,$9,$13,$14,$17,$18,$19,'CREATED')`,
  [shipmentcode, shopcode, text(p.ordersource) || 'MANUAL', externalordercode, text(p.sendername), String(p.senderphone), text(p.senderaddress),
    senderprovince, text(p.senderdistrictcode), text(p.receivername), String(p.receiverphone), text(p.receiveraddress), receiverprovince,
    text(p.receiverdistrictcode), text(p.pickupaddress), text(p.deliveryaddress), p.shippingfeepayer === 'RECEIVER' ? 'RECEIVER' : 'SHOP', codamount, declaredvalue]);
  await client.query(`INSERT INTO parcels (parcelcode, shipmentcode, parceldescription, weight, length, width, height, parcelcondition, parcelstatus)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'NORMAL','CREATED')`, [parcelcode, shipmentcode, text(p.parceldescription), Number(p.weight), ...dimensions]);
  await priceShipment(client, shipmentcode, { initial: true, quotedPolicy });
  await track(client, { shipmentcode, parcelcode, newstatus: 'CREATED', usercode: user.usercode, note: 'Đã tạo vận đơn' });
  return { status: 201, entity: shipmentcode, ...await createdShipment(client, user, shipmentcode) };
}

export async function editShipment({ client, user, params, body: p }) {
  requireRole(user, ['SHOP']);
  const shipment = await lockOwnShipment(client, user, params.code);
  if ((await client.query(`SELECT 1 FROM parcels WHERE shipmentcode = $1 AND parcelstatus <> 'CREATED'`, [shipment.shipmentcode])).rowCount)
    throw conflict('Chỉ sửa vận đơn khi mọi kiện còn ở trạng thái mới tạo.');
  const singleAddress = p.receiverprovincecode === undefined && p.deliveryaddress === undefined;
  if (singleAddress) {
    const delivery = await deliveryArea(client, p.receiveraddress);
    p = { ...p, deliveryaddress: p.receiveraddress, receiverprovincecode: delivery.province, receiverdistrictcode: delivery.district };
  }
  for (const field of ['receivername', 'receiverphone', 'receiveraddress', 'receiverprovincecode', 'deliveryaddress'])
    if (!text(p[field])) throw invalid(`Vui lòng nhập ${field}.`);
  if (!singleAddress && !text(p.receiverdistrictcode)) throw invalid('Vui lòng nhập receiverdistrictcode.');
  p.receiverphone = nationalPhone(p.receiverphone);
  if (!p.receiverphone) throw invalid('Số điện thoại người nhận không hợp lệ.');
  await client.query(`UPDATE shipments SET receivername=$2, receiverphone=$3, receiveraddress=$4, deliveryaddress=$5,
    receiverprovincecode=$6, receiverdistrictcode=$7, deliveryprovincecode=$6, deliverydistrictcode=$7 WHERE shipmentcode=$1`,
  [shipment.shipmentcode, text(p.receivername), text(p.receiverphone), text(p.receiveraddress), text(p.deliveryaddress),
    text(p.receiverprovincecode), text(p.receiverdistrictcode)]);
  await priceShipment(client, shipment.shipmentcode, { edit: true });
  return { data: await getShipment(client, user, shipment.shipmentcode), entity: shipment.shipmentcode, message: 'Đã lưu thay đổi.' };
}

export async function cancelShipment({ client, user, params }) {
  requireRole(user, ['SHOP']);
  const shipment = await lockOwnShipment(client, user, params.code);
  const parcels = (await client.query('SELECT * FROM parcels WHERE shipmentcode = $1 ORDER BY parcelcode FOR UPDATE', [shipment.shipmentcode])).rows;
  if (parcels.some(x => !['CREATED', 'PICKUP_ASSIGNED'].includes(x.parcelstatus))) throw conflict('Không thể hủy sau khi kiện đã được lấy.');
  for (const parcel of parcels) await setParcelStatus(client, { parcel, status: 'CANCELLED', user, note: 'Shop hủy vận đơn' });
  await client.query(`UPDATE pickup_tasks SET taskstatus = 'CANCELLED' WHERE shipmentcode = $1 AND taskstatus = 'ASSIGNED'`, [shipment.shipmentcode]);
  return { data: await getShipment(client, user, shipment.shipmentcode), entity: shipment.shipmentcode, message: 'Đã hủy vận đơn.' };
}

export async function listParcels(db, user, filters) {
  const params = [];
  const scope = parcelScope(user, 'p', 0);
  params.push(...scope.params);
  const where = [scope.sql];
  const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (filters.status) add('p.parcelstatus = ?', filters.status);
  if (filters.facilitycode) add('p.currentfacilitycode = ?', filters.facilitycode);
  if (filters.q) add('(p.parcelcode ILIKE ? OR p.shipmentcode ILIKE ?)', `%${filters.q}%`);
  return paged(db, `SELECT p.* FROM parcels p WHERE ${where.join(' AND ')}`, params, { orderBy: 'parcelcode', page: filters.page, pageSize: filters.pageSize });
}

export async function getParcel(db, user, code) {
  const scope = parcelScope(user, 'p', 1);
  const { rows } = await db.query(`SELECT p.* FROM parcels p WHERE p.parcelcode = $1 AND ${scope.sql}`, [code, ...scope.params]);
  if (!rows[0]) throw notFound('Kiện không tồn tại hoặc ngoài phạm vi.');
  const parcel = rows[0];
  parcel.tracking = (await db.query('SELECT * FROM tracking_events WHERE parcelcode = $1 ORDER BY occurredat, trackingeventcode', [code])).rows;
  parcel.trips = (await db.query('SELECT tp.*, t.routecode, t.tripstatus FROM trip_parcels tp JOIN trips t USING (tripcode) WHERE tp.parcelcode = $1 ORDER BY tp.tripcode', [code])).rows;
  parcel.receipts = (await db.query('SELECT * FROM warehouse_receipts WHERE parcelcode = $1 ORDER BY receivedat', [code])).rows;
  parcel.incidents = (await db.query('SELECT * FROM incidents WHERE parcelcode = $1 ORDER BY reportedat', [code])).rows;
  return parcel;
}
