import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { parcelScope, assertParcelInScope } from '../../lib/scope.js';
import { paged, text } from '../../lib/list.js';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
const SELECT = 'SELECT i.* FROM incidents i JOIN parcels p ON p.parcelcode = i.parcelcode';

function visibleWhere(user, params) {
  const scope = parcelScope(user, 'p', params.length);
  params.push(...scope.params);
  return scope.sql;
}

export async function listIncidents(db, user, filters) {
  const params = [];
  let where = visibleWhere(user, params);
  if (filters.status) { params.push(filters.status); where += ` AND i.incidentstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); where += ` AND (i.incidentcode ILIKE $${params.length} OR i.parcelcode ILIKE $${params.length} OR i.description ILIKE $${params.length})`; }
  return paged(db, `${SELECT} WHERE ${where}`, params, { orderBy: 'reportedat DESC, incidentcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getIncident(db, user, code) {
  const params = [code];
  const where = visibleWhere(user, params);
  const { rows } = await db.query(`${SELECT} WHERE i.incidentcode = $1 AND ${where}`, params);
  if (!rows[0]) throw notFound('Sự cố không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

export async function createIncident({ client, user, body: p }) {
  requireRole(user, ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER']);
  if (!(await client.query('SELECT 1 FROM parcels WHERE parcelcode = $1 FOR UPDATE', [p.parcelcode])).rowCount) throw notFound('Kiện không tồn tại hoặc ngoài phạm vi.');
  await assertParcelInScope(client, user, p.parcelcode);
  const description = text(p.description);
  if (!description) throw invalid('Cần mô tả sự cố.');
  const assigned = text(p.assignedusercode) || null;
  if (assigned && !(await client.query('SELECT 1 FROM users WHERE usercode = $1', [assigned])).rowCount) throw invalid('Người được phân công không tồn tại.');
  const incidentcode = await nextCode(client, 'incidents', 'incidentcode', 'SC');
  const { rows } = await client.query(`INSERT INTO incidents (incidentcode, parcelcode, incidenttype, description, reportedbyusercode, reportedat, assignedusercode,
    incidentstatus, blocksflow) VALUES ($1,$2,$3,$4,$5,now(),$6,'OPEN',$7) RETURNING *`,
  [incidentcode, p.parcelcode, text(p.incidenttype) || 'Khác', description, user.usercode, assigned, p.blocksflow === true || p.blocksflow === 'true']);
  return { status: 201, data: rows[0], entity: incidentcode, message: `Đã báo sự cố ${incidentcode}.` };
}

export async function updateIncident({ client, user, params, body: p }) {
  requireRole(user, ['DISPATCH', 'WAREHOUSE', 'MANAGER']);
  const row = (await client.query('SELECT * FROM incidents WHERE incidentcode = $1 FOR UPDATE', [params.code])).rows[0];
  if (!row) throw notFound('Sự cố không tồn tại hoặc ngoài phạm vi.');
  await assertParcelInScope(client, user, row.parcelcode);
  if (!['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(row.incidentstatus)) throw conflict('Sự cố đã đóng.');
  if (!STATUSES.includes(p.incidentstatus)) throw invalid('Trạng thái sự cố không hợp lệ.');
  const resolution = text(p.resolution);
  const closing = ['RESOLVED', 'CLOSED'].includes(p.incidentstatus);
  if (closing && !resolution) throw invalid('Cần nhập kết quả xử lý.');
  const { rows } = await client.query(`UPDATE incidents SET incidentstatus = $2, resolution = $3,
    resolvedbyusercode = CASE WHEN $4 THEN $5 ELSE resolvedbyusercode END, resolvedat = CASE WHEN $4 THEN now() ELSE resolvedat END
    WHERE incidentcode = $1 RETURNING *`, [row.incidentcode, p.incidentstatus, resolution, closing, user.usercode]);
  return { data: rows[0], entity: row.incidentcode, detail: { before: row.incidentstatus, after: p.incidentstatus }, message: 'Đã cập nhật sự cố.' };
}
