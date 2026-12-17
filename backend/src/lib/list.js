import { invalid } from './errors.js';

const int = (v, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export function parseListQuery(q = {}) {
  return {
    page: Math.max(1, int(q.page, 1)),
    pageSize: Math.min(100, Math.max(1, int(q.pageSize, 20))),
    q: str(q.q), status: str(q.status), from: str(q.from), to: str(q.to), shopcode: str(q.shopcode), facilitycode: str(q.facilitycode),
  };
}

// Runs a `SELECT ... FROM ... WHERE ...` (no ORDER BY / LIMIT) with paging and returns the list envelope.
export async function paged(db, baseSql, params, { orderBy, page, pageSize }) {
  const total = (await db.query(`SELECT count(*)::int AS n FROM (${baseSql}) x`, params)).rows[0].n;
  const { rows } = await db.query(`${baseSql} ORDER BY ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize]);
  return { data: rows, page, pageSize, total };
}

export function positive(value, name, allowZero = false) {
  const n = Number(value);
  if (!Number.isFinite(n) || (allowZero ? n < 0 : n <= 0)) throw invalid(`${name} phải là số ${allowZero ? 'không âm' : 'lớn hơn 0'}.`);
  return n;
}

export const text = v => String(v ?? '').trim();
