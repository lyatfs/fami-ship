import { invalid } from '../../lib/errors.js';

const fold = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

// Match explicit locations only. A province-wide service area needs no invented district.
export function addressArea(address, areas) {
  const normalized = fold(address);
  const parts = String(address ?? '').split(/[,;\n]/).map(fold);
  const provinces = new Set();
  for (const row of areas) {
    const name = fold(row.provincename).replace(/^(tinh|thanh pho|tp) /, '');
    const code = fold(row.provincecode);
    const names = [name, ...(code === 'hcm' ? ['tp hcm', 'tphcm', 'ho chi minh'] : [])].filter(Boolean);
    if (parts.includes(code) || names.some(n => parts.includes(n) || (' ' + normalized).endsWith(' ' + n))) {
      provinces.add(row.provincecode);
    }
  }
  if (provinces.size !== 1) return null;
  const [province] = provinces;
  const rows = areas.filter(row => row.provincecode === province);
  const hasPart = name => (' ' + normalized + ' ').includes(' ' + fold(name) + ' ');
  const districts = new Set(rows.filter(row => row.districtcode && (
    parts.includes(fold(row.districtcode)) || (row.districtname && hasPart(row.districtname)) ||
    row.wards?.some(hasPart)
  )).map(row => row.districtcode));
  if (districts.size > 1 || (!districts.size && !rows.some(row => !row.districtcode))) return null;
  return { province, district: [...districts][0] ?? '' };
}

export function deliveryAddress(address, areas) {
  const area = addressArea(address, areas);
  if (!area) return null;
  const row = areas.find(r => r.provincecode === area.province);
  const province = fold(row.provincename).replace(/^(?:tinh|thanh pho|tp) /, '');
  const names = [province,fold(area.province),...(area.province==='HCM'?['ho chi minh','tphcm','tp hcm']:[])];
  const detail = String(address).split(/[,;\n]/).map(fold).some(part => {
    const local = part.replace(/^(?:tinh|tp|thanh pho) /,'');
    if (!local || names.includes(local) || /^(?:phuong|xa|quan|huyen|thi tran) /.test(local)) return false;
    if (areas.some(r => r.provincecode === area.province && r.districtname && fold(r.districtname) === local)) return false;
    return /\d|\b(?:duong|pho|ngo|hem|thon|ap|ban|xom|to|khu|toa|chung cu|ktx)\b/.test(local);
  });
  return detail ? area : null;
}

export async function deliveryArea(db, address) {
  const area = deliveryAddress(address, await activeAreas(db, 'DELIVERY'));
  if (!area) throw invalid('Hãy ghi số nhà, đường hoặc thôn, phường/xã và tỉnh/thành trong vùng giao hàng.');
  return area;
}

export async function activeAreas(db, kind, province = null) {
  const { rows } = await db.query(`SELECT a.provincecode, a.provincename, a.districtcode, a.districtname,
      ARRAY(SELECT w.wardname FROM service_area_wards w WHERE w.serviceareacode=a.serviceareacode
        AND w.validfrom <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        AND (w.validuntil IS NULL OR w.validuntil > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)) AS wards
    FROM service_areas a JOIN facilities f USING (facilitycode)
    WHERE a.serviceareastatus='ACTIVE' AND f.operatingstatus='ACTIVE'
      AND a.serviceareatype IN ($1, 'BOTH') AND ($2::text IS NULL OR a.provincecode=$2)
    ORDER BY a.provincecode, a.districtcode`, [kind, province]);
  return rows;
}

export async function checkArea(db, province, district, kind) {
  const areas = await activeAreas(db, kind, province);
  if (district.length > 16 || !areas.some(a => !a.districtcode || a.districtcode === district)) {
    throw invalid(kind === 'PICKUP' ? 'Kiểm tra lại vùng lấy hàng.' : 'Kiểm tra lại vùng giao hàng.');
  }
}
