import { requireRole } from '../../lib/access.js';
import { conflict, invalid, notFound } from '../../lib/errors.js';
import { nextCode } from '../../lib/codes.js';
import { paged, text } from '../../lib/list.js';
import { settlementTotals, includedAmount } from '../../lib/settlement.js';

const SELECT = `SELECT st.*, coalesce((SELECT json_agg(d ORDER BY d.shipmentcode) FROM settlement_details d
  WHERE d.settlementcode = st.settlementcode), '[]') AS details FROM settlements st`;

function where(user, params) {
  if (user.role === 'SHOP') { params.push(user.shops); return `st.shopcode = ANY($${params.length})`; }
  return 'TRUE';
}

export async function listSettlements(db, user, filters) {
  const params = [];
  let w = where(user, params);
  if (filters.status) { params.push(filters.status); w += ` AND st.settlementstatus = $${params.length}`; }
  if (filters.shopcode) { params.push(filters.shopcode); w += ` AND st.shopcode = $${params.length}`; }
  if (filters.q) { params.push(`%${filters.q}%`); w += ` AND st.settlementcode ILIKE $${params.length}`; }
  return paged(db, `${SELECT} WHERE ${w}`, params, { orderBy: 'createdat DESC, settlementcode DESC', page: filters.page, pageSize: filters.pageSize });
}

export async function getSettlement(db, user, code) {
  const params = [code];
  const w = where(user, params);
  const { rows } = await db.query(`${SELECT} WHERE st.settlementcode = $1 AND ${w}`, params);
  if (!rows[0]) throw notFound('Đợt đối soát không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const reload = async (client, code) => (await client.query(`${SELECT} WHERE st.settlementcode = $1`, [code])).rows[0];

async function lockSettlement(client, code) {
  const { rows } = await client.query('SELECT * FROM settlements WHERE settlementcode = $1 FOR UPDATE', [code]);
  if (!rows[0]) throw notFound('Đợt đối soát không tồn tại hoặc ngoài phạm vi.');
  return rows[0];
}

const list = v => (Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => String(x).trim()).filter(Boolean);

// Mirrors createSettlement in core.js; totals are stored from the detail rows.
export async function createSettlement({ client, user, body: p }) {
  requireRole(user, ['ACCOUNTANT']);
  if (!(await client.query('SELECT 1 FROM shops WHERE shopcode = $1', [p.shopcode])).rowCount) throw notFound('Shop không tồn tại.');
  const selected = list(p.shipmentcodes);
  if (!selected.length) throw invalid('Chọn ít nhất một vận đơn.');
  if (new Set(selected).size !== selected.length) throw invalid('Danh sách vận đơn bị trùng.');
  const details = [];
  for (const code of [...selected].sort()) {
    const s = (await client.query('SELECT * FROM shipments WHERE shipmentcode = $1 FOR UPDATE', [code])).rows[0];
    if (!s) throw notFound(`Vận đơn ${code} không tồn tại.`);
    if (s.shopcode !== p.shopcode) throw invalid(`${code} không thuộc Shop đã chọn.`);
    const locked = await client.query(`SELECT 1 FROM settlement_details d JOIN settlements st USING (settlementcode)
      WHERE d.shipmentcode = $1 AND st.settlementstatus NOT IN ('DRAFT','CANCELLED')`, [code]);
    if (locked.rowCount) throw conflict(`${code} đã nằm trong đợt đối soát đã chốt.`);
    if (!['DELIVERED', 'COMPLETED_MIXED'].includes(s.shipmentstatus)) throw conflict(`${code} chưa hoàn tất giao để đối soát.`);
    const cod = (await client.query('SELECT * FROM cod_transactions WHERE shipmentcode = $1', [code])).rows[0];
    const returnfee = (await client.query(`SELECT coalesce(sum(returnfee), 0) AS n FROM return_requests WHERE shipmentcode = $1 AND returnfeepayer = 'SHOP'`, [code])).rows[0].n;
    details.push({ shipmentcode: code, codtransactioncode: cod?.codtransactioncode ?? null, codincludedamount: cod?.amountcollected ?? 0,
      shippingfeededuction: s.shippingfeepayer === 'SHOP' ? Number(s.actualshippingfee || 0) : 0, returnfeededuction: returnfee, otherdeduction: 0 });
  }
  const totals = settlementTotals(details);
  const period = text(p.settlementperiod) || new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', month: '2-digit', year: 'numeric' }).format(new Date());
  if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(period)) throw invalid('Kỳ đối soát phải theo dạng MM/YYYY.');
  const settlementcode = await nextCode(client, 'settlements', 'settlementcode', 'DS');
  await client.query(`INSERT INTO settlements (settlementcode, shopcode, settlementperiod, settlementstatus, totalcod, shippingfeedeductions, returnfeedeductions,
    otherdeductions, feesdeductions, amountpayable, shopreceivable, amountpaid) VALUES ($1,$2,$3,'DRAFT',$4,$5,$6,$7,$8,$9,$10,0)`,
  [settlementcode, p.shopcode, period, totals.totalcod, totals.shippingfeedeductions, totals.returnfeedeductions,
    totals.otherdeductions, totals.feesdeductions, totals.amountpayable, totals.shopreceivable]);
  for (const d of details) {
    await client.query(`INSERT INTO settlement_details (settlementcode, shipmentcode, codtransactioncode, codincludedamount, shippingfeededuction,
      returnfeededuction, otherdeduction, includedamount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [settlementcode, d.shipmentcode, d.codtransactioncode, d.codincludedamount, d.shippingfeededuction, d.returnfeededuction, d.otherdeduction, includedAmount(d)]);
  }
  return { status: 201, data: await reload(client, settlementcode), entity: settlementcode, message: `Đã tạo đợt đối soát ${settlementcode}.` };
}

export async function submitSettlement({ client, user, params }) {
  requireRole(user, ['ACCOUNTANT']);
  const row = await lockSettlement(client, params.code);
  if (row.settlementstatus !== 'DRAFT') throw conflict('Chỉ gửi duyệt bản nháp.');
  await client.query(`UPDATE settlements SET settlementstatus = 'PENDING_APPROVAL' WHERE settlementcode = $1`, [row.settlementcode]);
  return { data: await reload(client, row.settlementcode), entity: row.settlementcode, message: 'Đã gửi duyệt đối soát.' };
}

// Approval claims every shipment in settlement_locks inside the same transaction.
export async function approveSettlement({ client, user, params }) {
  requireRole(user, ['MANAGER']);
  const row = await lockSettlement(client, params.code);
  if (row.settlementstatus !== 'PENDING_APPROVAL') throw conflict('Đợt này chưa chờ duyệt.');
  const codes = (await client.query('SELECT shipmentcode FROM settlement_details WHERE settlementcode = $1', [row.settlementcode])).rows.map(r => r.shipmentcode);
  const taken = await client.query('SELECT 1 FROM settlement_locks WHERE shipmentcode = ANY($1) AND settlementcode <> $2 FOR UPDATE', [codes, row.settlementcode]);
  if (taken.rowCount) throw conflict('Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');
  for (const code of codes) await client.query('INSERT INTO settlement_locks (shipmentcode, settlementcode) VALUES ($1,$2) ON CONFLICT (shipmentcode) DO NOTHING', [code, row.settlementcode]);
  const mine = await client.query('SELECT count(*)::int AS n FROM settlement_locks WHERE settlementcode = $1', [row.settlementcode]);
  if (mine.rows[0].n !== codes.length) throw conflict('Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');
  await client.query(`UPDATE settlements SET settlementstatus = 'APPROVED', approvedbyusercode = $2, approvedat = now() WHERE settlementcode = $1`, [row.settlementcode, user.usercode]);
  return { data: await reload(client, row.settlementcode), entity: row.settlementcode, message: 'Đã duyệt đối soát.' };
}

export async function markSettlementPaid({ client, user, params }) {
  requireRole(user, ['ACCOUNTANT']);
  const row = await lockSettlement(client, params.code);
  if (row.settlementstatus !== 'APPROVED') throw conflict('Đợt chưa được duyệt.');
  await client.query(`UPDATE settlements SET amountpaid = amountpayable, settlementstatus = 'PAID' WHERE settlementcode = $1`, [row.settlementcode]);
  return { data: await reload(client, row.settlementcode), entity: row.settlementcode, message: 'Đã ghi nhận thanh toán.' };
}

export async function disputeSettlement({ client, user, params, body: p }) {
  requireRole(user, ['SHOP', 'ACCOUNTANT']);
  const row = await lockSettlement(client, params.code);
  if (user.role === 'SHOP' && !user.shops.includes(row.shopcode)) throw notFound('Đợt đối soát không tồn tại hoặc ngoài phạm vi.');
  if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(row.settlementstatus)) throw conflict('Không thể đánh dấu tranh chấp.');
  const reason = text(p.reason);
  if (!reason) throw invalid('Cần nhập lý do tranh chấp.');
  await client.query(`UPDATE settlements SET settlementstatus = 'DISPUTED', disputereason = $2 WHERE settlementcode = $1`, [row.settlementcode, reason]);
  return { data: await reload(client, row.settlementcode), entity: row.settlementcode, message: 'Đã ghi nhận tranh chấp.' };
}
