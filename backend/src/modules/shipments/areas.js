import { invalid } from '../../lib/errors.js';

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
  const detailed = areas.filter(a => a.districtcode);
  if (!areas.length || district.length > 16 || (detailed.length && !detailed.some(a => a.districtcode === district))) {
    throw invalid(kind === 'PICKUP' ? 'Kiểm tra lại vùng lấy hàng.' : 'Kiểm tra lại vùng giao hàng.');
  }
}
