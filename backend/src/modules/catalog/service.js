import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { positive, text } from '../../lib/list.js';

const ownFacility = (user, code) => {
  if (user.role === 'ADMIN') return;
  if (!user.facilities.includes(code)) throw notFound('Kho ngoài phạm vi điều phối.');
};
const required = (value, name) => {
  const result = text(value);
  if (!result) throw invalid(`Cần nhập ${name}.`);
  return result;
};
const listed = (value, choices, name) => {
  if (!choices.includes(value)) throw invalid(`${name} không hợp lệ.`);
  return value;
};
const pathCode = (params, code) => {
  if (params.code !== code) throw invalid('Mã trong đường dẫn và nội dung phải trùng nhau.');
};

export async function saveFacility({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH', 'ADMIN']);
  const code = required(p.facilitycode, 'mã kho');
  pathCode(params, code);
  const existing = (await client.query('SELECT * FROM facilities WHERE facilitycode = $1 FOR UPDATE', [code])).rows[0];
  if (existing) ownFacility(user, code);
  const status = listed(p.operatingstatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái kho');
  if (status === 'INACTIVE') {
    const active = await client.query(`SELECT 1 FROM parcels WHERE currentfacilitycode = $1 AND parcelstatus NOT IN ('DELIVERED','RETURNED','CANCELLED','LOST') LIMIT 1`, [code]);
    const trips = await client.query(`SELECT 1 FROM trips t JOIN routes r USING (routecode) WHERE $1 IN (r.sourcefacilitycode, r.destinationfacilitycode)
      AND t.tripstatus NOT IN ('ARRIVED','CANCELLED') LIMIT 1`, [code]);
    if (active.rowCount || trips.rowCount) throw conflict('Kho còn kiện hoặc chuyến đang hoạt động.');
  }
  const values = [code, required(p.facilityname, 'tên kho'), required(p.provincecode, 'tỉnh'), text(p.districtcode), text(p.address),
    listed(p.facilitytype, ['HUB', 'BRANCH'], 'Loại kho'), status];
  const { rows } = await client.query(`INSERT INTO facilities (facilitycode, facilityname, provincecode, districtcode, address, facilitytype, operatingstatus)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (facilitycode) DO UPDATE SET facilityname=$2, provincecode=$3, districtcode=$4,
    address=$5, facilitytype=$6, operatingstatus=$7 RETURNING *`, values);
  return { data: rows[0], entity: code, message: 'Đã lưu kho.' };
}

export async function saveServiceArea({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH', 'ADMIN']);
  const code = required(p.serviceareacode, 'mã vùng');
  pathCode(params, code);
  const existing = (await client.query('SELECT facilitycode FROM service_areas WHERE serviceareacode = $1 FOR UPDATE', [code])).rows[0];
  if (existing) ownFacility(user, existing.facilitycode);
  ownFacility(user, p.facilitycode);
  if (!(await client.query(`SELECT 1 FROM facilities WHERE facilitycode = $1 AND operatingstatus = 'ACTIVE'`, [p.facilitycode])).rowCount)
    throw notFound('Kho phụ trách không hoạt động.');
  const province = required(p.provincecode, 'tỉnh');
  const district = required(p.districtcode, 'quận/huyện');
  const { rows } = await client.query(`INSERT INTO service_areas (serviceareacode, provincecode, provincename, districtcode, districtname,
    facilitycode, serviceareatype, serviceareastatus) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (serviceareacode) DO UPDATE SET provincecode=$2, provincename=$3, districtcode=$4, districtname=$5,
    facilitycode=$6, serviceareatype=$7, serviceareastatus=$8 RETURNING *`,
  [code, province, text(p.provincename) || province, district, text(p.districtname) || district, p.facilitycode,
    listed(p.serviceareatype, ['PICKUP', 'DELIVERY', 'BOTH'], 'Phạm vi phục vụ'), listed(p.serviceareastatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái vùng')]);
  return { data: rows[0], entity: code, message: 'Đã lưu vùng phục vụ.' };
}

export async function saveRoute({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH', 'ADMIN']);
  const code = required(p.routecode, 'mã tuyến');
  pathCode(params, code);
  const existing = (await client.query('SELECT sourcefacilitycode FROM routes WHERE routecode = $1 FOR UPDATE', [code])).rows[0];
  if (existing) ownFacility(user, existing.sourcefacilitycode);
  ownFacility(user, p.sourcefacilitycode);
  if (p.sourcefacilitycode === p.destinationfacilitycode) throw invalid('Kho đi và kho đến phải khác nhau.');
  const { rows } = await client.query(`INSERT INTO routes (routecode, sourcefacilitycode, destinationfacilitycode, distance, estimatedtraveltime, routestatus)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (routecode) DO UPDATE SET sourcefacilitycode=$2, destinationfacilitycode=$3,
    distance=$4, estimatedtraveltime=$5, routestatus=$6 RETURNING *`,
  [code, p.sourcefacilitycode, required(p.destinationfacilitycode, 'kho đến'), positive(p.distance, 'Khoảng cách'),
    positive(p.estimatedtraveltime, 'Thời gian dự kiến'), listed(p.routestatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái tuyến')]);
  return { data: rows[0], entity: code, message: 'Đã lưu tuyến.' };
}

export async function saveVehicle({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH', 'ADMIN']);
  const code = required(p.vehiclecode, 'mã phương tiện');
  pathCode(params, code);
  const existing = (await client.query('SELECT * FROM vehicles WHERE vehiclecode = $1 FOR UPDATE', [code])).rows[0];
  const status = listed(p.vehiclestatus, ['AVAILABLE', 'MAINTENANCE', 'INACTIVE', 'IN_USE'], 'Trạng thái phương tiện');
  if (status === 'IN_USE' && existing?.vehiclestatus !== 'IN_USE') throw invalid('Trạng thái đang sử dụng do chuyến vận tải quản lý.');
  if (existing?.vehiclestatus === 'IN_USE' && status !== 'IN_USE') throw conflict('Xe đang có chuyến, chưa thể đổi trạng thái.');
  const { rows } = await client.query(`INSERT INTO vehicles (vehiclecode, vehicletype, payloadcapacity, volumecapacity, vehiclestatus)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (vehiclecode) DO UPDATE SET vehicletype=$2, payloadcapacity=$3,
    volumecapacity=$4, vehiclestatus=$5 RETURNING *`,
  [code, required(p.vehicletype, 'loại phương tiện'), positive(p.payloadcapacity, 'Tải trọng'),
    positive(p.volumecapacity, 'Sức chứa'), status]);
  return { data: rows[0], entity: code, message: 'Đã lưu phương tiện.' };
}

export async function saveShop({ client, user, params, body: p }) {
  requireRole(user, ['ADMIN']);
  const code = required(p.shopcode, 'mã Shop');
  pathCode(params, code);
  const status = listed(p.cooperationstatus, ['ACTIVE', 'INACTIVE'], 'Trạng thái hợp tác');
  if (status === 'INACTIVE' && (await client.query(`SELECT 1 FROM parcels p JOIN shipments s USING (shipmentcode)
    WHERE s.shopcode=$1 AND p.parcelstatus NOT IN ('DELIVERED','RETURNED','CANCELLED','LOST') LIMIT 1`, [code])).rowCount)
    throw conflict('Shop còn kiện đang vận hành.');
  const existing=(await client.query('SELECT * FROM shops WHERE shopcode=$1',[code])).rows[0];
  const setting=(name,fallback='')=>Object.hasOwn(p,name)?text(p[name]):(existing?.[name]??fallback);
  const province=setting('defaultpickupprovincecode'), district=setting('defaultpickupdistrictcode');
  const source=setting('defaultordersource','MANUAL')||'MANUAL';
  if(province.length>16||district.length>16||source.length>64)throw invalid('Mã tỉnh/quận hoặc nguồn đơn quá dài.');
  if(district&&!province)throw invalid('Hãy nhập tỉnh lấy hàng trước quận/huyện.');
  const { rows } = await client.query(`INSERT INTO shops (shopcode, shopname, contactname, contactphone, defaultpickupaddress, cooperationstatus, defaultpickupprovincecode, defaultpickupdistrictcode, defaultordersource)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (shopcode) DO UPDATE SET shopname=$2, contactname=$3, contactphone=$4,
    defaultpickupaddress=$5, cooperationstatus=$6, defaultpickupprovincecode=$7, defaultpickupdistrictcode=$8, defaultordersource=$9 RETURNING *`,
  [code, required(p.shopname, 'tên Shop'), text(p.contactname), text(p.contactphone), text(p.defaultpickupaddress), status, province, district, source]);
  return { data: rows[0], entity: code, message: 'Đã lưu Shop.' };
}
