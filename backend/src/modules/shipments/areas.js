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
  const districts = new Set(rows.filter(row => row.districtcode &&
    (parts.includes(fold(row.districtcode)) || (row.districtname &&
      (' ' + normalized + ' ').includes(' ' + fold(row.districtname) + ' ')))).map(row => row.districtcode));
  if (districts.size > 1 || (!districts.size && !rows.some(row => !row.districtcode))) return null;
  return { province, district: [...districts][0] ?? '' };
}

export async function deliveryArea(db, address) {
  const area = addressArea(address, await activeAreas(db, 'DELIVERY'));
  if (!area) throw invalid('Hãy ghi rõ quận/huyện và tỉnh/thành thuộc vùng giao hàng trong địa chỉ nhận.');
  return area;
}

export async function activeAreas(db, kind, province = null) {
  const { rows } = await db.query(`SELECT a.provincecode, a.provincename, a.districtcode, a.districtname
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
