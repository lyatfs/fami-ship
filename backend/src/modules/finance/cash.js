import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { paged, positive } from '../../lib/list.js';

const SELECT = `SELECT h.*, coalesce((SELECT json_agg(json_build_object('codtransactioncode', d.codtransactioncode, 'allocatedamount', d.allocatedamount)
  ORDER BY d.codtransactioncode) FROM cash_handover_details d WHERE d.cashhandovercode = h.cashhandovercode), '[]') AS details FROM cash_handovers h`;

function where(user, params) {
  if (user.role === 'SHIPPER') { params.push(user.usercode); return `h.shipperusercode = $${params.length}`; }
  return 'TRUE';
}

export async function listCash(db, user, filters) {
  const params = [];
  let w = where(user, params);
  if (filters.status) { params.push(filters.status); w += ` AND h.handoverstatus = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); w += ` AND h.cashhandovercode ILIKE $${params.length}`; }
  return paged(db, `${SELECT} WHERE ${w}`, params, { orderBy: 'submittedat DESC, cashhandovercode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getCash(db, user, code) {
  const params = [code];
  const w = where(user, params);
  const { rows } = await db.query(`${SELECT} WHERE h.cashhandovercode = $1 AND ${w}`, params);
  if (!rows[0]) throw notFound('Lần nộp không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const reload = async (client, code) => (await client.query(`${SELECT} WHERE h.cashhandovercode = $1`, [code])).rows[0];

// Mirrors createCash in core.js: one COD per handover, the outstanding balance is what must be paid.
export async function createCash({ client, user, body: p }) {
  requireRole(user, ['SHIPPER']);
  const cod = (await client.query('SELECT * FROM cod_transactions WHERE codtransactioncode = $1 FOR UPDATE', [p.codtransactioncode])).rows[0];
  if (!cod || cod.shipperusercode !== user.usercode) throw notFound('Giao dịch COD không tồn tại hoặc không thuộc bạn.');
  const allocated = (await client.query('SELECT coalesce(sum(allocatedamount), 0) AS n FROM cash_handover_details WHERE codtransactioncode = $1', [cod.codtransactioncode])).rows[0].n;
  const outstanding = cod.amountcollected - allocated;
  const amount = positive(p.amountsubmitted, 'Số tiền nộp');
  if (!Number.isSafeInteger(amount)) throw invalid('Số tiền nộp phải là số nguyên đồng.');
  if (outstanding <= 0) throw conflict('Giao dịch COD này đã được phân bổ đủ.');
  const cashhandovercode = await nextCode(client, 'cash_handovers', 'cashhandovercode', 'NT');
  await client.query(`INSERT INTO cash_handovers (cashhandovercode, shipperusercode, amountrequired, amountsubmitted, discrepancyamount, submittedat, handoverstatus)
    VALUES ($1,$2,$3,$4,$5,now(),'SUBMITTED')`, [cashhandovercode, user.usercode, outstanding, amount, amount - outstanding]);
  await client.query('INSERT INTO cash_handover_details (cashhandovercode, codtransactioncode, allocatedamount) VALUES ($1,$2,$3)',
    [cashhandovercode, cod.codtransactioncode, Math.min(amount, outstanding)]);
  return { status: 201, data: await reload(client, cashhandovercode), entity: cashhandovercode, message: `Đã ghi nhận lần nộp ${cashhandovercode}.` };
}

export async function confirmCash({ client, user, params }) {
  requireRole(user, ['ACCOUNTANT']);
  const row = (await client.query('SELECT * FROM cash_handovers WHERE cashhandovercode = $1 FOR UPDATE', [params.code])).rows[0];
  if (!row) throw notFound('Lần nộp không tồn tại hoặc ngoài phạm vi.');
  if (row.handoverstatus !== 'SUBMITTED') throw conflict('Khoản nộp đã được xử lý.');
  const status = Number(row.discrepancyamount) === 0 ? 'CONFIRMED' : 'DISCREPANCY';
  await client.query('UPDATE cash_handovers SET confirmedbyusercode = $2, confirmedat = now(), handoverstatus = $3 WHERE cashhandovercode = $1', [row.cashhandovercode, user.usercode, status]);
  return { data: await reload(client, row.cashhandovercode), entity: row.cashhandovercode,
    message: status === 'CONFIRMED' ? 'Đã xác nhận nộp đủ.' : 'Đã ghi nhận chênh lệch để xử lý.' };
}
