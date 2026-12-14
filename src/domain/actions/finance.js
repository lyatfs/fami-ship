import { currentSettlementPeriod } from '../format.js';
import { now } from '../format.js';
import { shipmentStatus } from '../shipments.js';
import {
  cashBalanceRemaining,
  shipmentAlreadySettled,
  settlementTotals,
} from '../financeRules.js';
import { find, requireRole, positive, code } from '../actionSupport.js';

function createCash(state, user, p) {
  let message = 'Đã lưu thay đổi.';
  let go = null;
  requireRole(user, ['SHIPPER']);
  const selected =
    p.codtransactioncodes ?? (p.codtransactioncode ? [p.codtransactioncode] : []);
  if (!Array.isArray(selected) || !selected.length)
    throw new Error('Chọn ít nhất một giao dịch COD.');
  if (new Set(selected).size !== selected.length)
    throw new Error('Danh sách giao dịch COD bị trùng.');
  const amount = positive(p.amountsubmitted, 'Số tiền nộp');
  if (!Number.isSafeInteger(amount))
    throw new Error('Số tiền nộp phải là số nguyên đồng hợp lệ.');
  const requestkey = String(p.requestkey || '').trim();
  const existing =
    requestkey &&
    state.cashHandovers.find(
      (h) => h.shipperusercode === user.usercode && h.requestkey === requestkey,
    );
  if (existing) {
    if (
      existing.amountsubmitted !== amount ||
      JSON.stringify(existing.requestedcodtransactioncodes) !== JSON.stringify(selected)
    ) {
      throw new Error('Lần gửi này đã được dùng cho dữ liệu nộp tiền khác.');
    }
    message = `Lần nộp ${existing.cashhandovercode} đã được ghi nhận.`;
    go = `#cash/${existing.cashhandovercode}`;
    return { message, go };
  }
  const balances = selected.map((codtransactioncode) => {
    const cod = find(
      state.codTransactions,
      'codtransactioncode',
      codtransactioncode,
      'Giao dịch COD',
    );
    if (cod.shipperusercode !== user.usercode) throw new Error('COD không thuộc bạn.');
    const outstanding = cashBalanceRemaining(state, cod);
    if (outstanding <= 0)
      throw new Error(`Giao dịch ${codtransactioncode} đã được phân bổ đủ.`);
    return { codtransactioncode, outstanding };
  });
  const amountrequired = balances.reduce((total, balance) => total + balance.outstanding, 0);
  const details = [];
  let remaining = amount;
  for (const { codtransactioncode, outstanding } of balances) {
    if (remaining <= 0) break;
    const allocatedamount = Math.min(remaining, outstanding);
    details.push({ codtransactioncode, allocatedamount });
    remaining -= allocatedamount;
  }
  const row = {
    cashhandovercode: code(state.cashHandovers, 'cashhandovercode', 'NT'),
    shipperusercode: user.usercode,
    amountrequired,
    amountsubmitted: amount,
    submittedat: now(),
    confirmedbyusercode: null,
    discrepancyamount: amount - amountrequired,
    handoverstatus: 'SUBMITTED',
    details,
  };
  if (requestkey) Object.assign(row, { requestkey, requestedcodtransactioncodes: selected });
  state.cashHandovers.push(row);
  message = `Đã ghi nhận lần nộp ${row.cashhandovercode}.`;
  go = `#cash/${row.cashhandovercode}`;
  return { message, go };
}

function confirmCash(state, user, p) {
  requireRole(user, ['ACCOUNTANT']);
  const row = find(state.cashHandovers, 'cashhandovercode', p.cashhandovercode);
  if (row.handoverstatus !== 'SUBMITTED') throw new Error('Khoản nộp đã được xử lý.');
  row.confirmedbyusercode = user.usercode;
  row.confirmedat = now();
  row.handoverstatus = row.discrepancyamount === 0 ? 'CONFIRMED' : 'DISCREPANCY';
  const message =
    row.handoverstatus === 'CONFIRMED'
      ? 'Đã xác nhận nộp đủ.'
      : 'Đã ghi nhận chênh lệch để xử lý.';
  return { message };
}

function createSettlement(state, user, p) {
  requireRole(user, ['ACCOUNTANT']);
  find(state.shops, 'shopcode', p.shopcode, 'Shop');
  const selected = String(p.shipmentcodes || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  if (!selected.length) throw new Error('Chọn ít nhất một vận đơn.');
  const details = selected.map((c) => {
    const s = find(state.shipments, 'shipmentcode', c, 'Vận đơn');
    if (s.shopcode !== p.shopcode) throw new Error(`${c} không thuộc Shop đã chọn.`);
    if (shipmentAlreadySettled(state, c))
      throw new Error(`${c} đã nằm trong đợt đối soát đã chốt.`);
    if (!['DELIVERED', 'COMPLETED_MIXED'].includes(shipmentStatus(state, c)))
      throw new Error(`${c} chưa hoàn tất giao để đối soát.`);
    const cod = state.codTransactions.find((x) => x.shipmentcode === c);
    return {
      shipmentcode: c,
      codtransactioncode: cod?.codtransactioncode || null,
      codincludedamount: cod?.amountcollected || 0,
      shippingfeededuction:
        s.shippingfeepayer === 'SHOP' ? Number(s.actualshippingfee || 0) : 0,
      returnfeededuction: state.returns
        .filter((x) => x.shipmentcode === c && x.returnfeepayer === 'SHOP')
        .reduce((n, x) => n + Number(x.returnfee || 0), 0),
      otherdeduction: 0,
    };
  });
  if (new Set(selected).size !== selected.length)
    throw new Error('Danh sách vận đơn bị trùng.');
  const row = {
    settlementcode: code(state.settlements, 'settlementcode', 'DS'),
    shopcode: p.shopcode,
    settlementperiod: p.settlementperiod || currentSettlementPeriod(),
    details,
    settlementstatus: 'DRAFT',
    approvedbyusercode: null,
    amountpaid: 0,
  };
  state.settlements.push(row);
  const message = `Đã tạo đợt đối soát ${row.settlementcode}.`;
  const go = '#settlements';
  return { message, go };
}

function submitSettlement(state, user, p) {
  requireRole(user, ['ACCOUNTANT']);
  const row = find(state.settlements, 'settlementcode', p.settlementcode);
  if (row.settlementstatus !== 'DRAFT') throw new Error('Chỉ gửi duyệt bản nháp.');
  row.settlementstatus = 'PENDING_APPROVAL';
  const message = 'Đã gửi duyệt đối soát.';
  return { message };
}

function approveSettlement(state, user, p) {
  requireRole(user, ['MANAGER']);
  const row = find(state.settlements, 'settlementcode', p.settlementcode);
  if (row.settlementstatus !== 'PENDING_APPROVAL') throw new Error('Đợt này chưa chờ duyệt.');
  if (
    row.details.some((d) => shipmentAlreadySettled(state, d.shipmentcode, row.settlementcode))
  )
    throw new Error('Một vận đơn đã nằm trong đợt đối soát khác đã chốt.');
  row.settlementstatus = 'APPROVED';
  row.approvedbyusercode = user.usercode;
  row.approvedat = now();
  const message = 'Đã duyệt đối soát.';
  return { message };
}

function markSettlementPaid(state, user, p) {
  requireRole(user, ['ACCOUNTANT']);
  const row = find(state.settlements, 'settlementcode', p.settlementcode);
  if (row.settlementstatus !== 'APPROVED') throw new Error('Đợt chưa được duyệt.');
  row.amountpaid = settlementTotals(row).amountpayable;
  row.settlementstatus = 'PAID';
  const message = 'Đã ghi nhận quyết toán mô phỏng.';
  return { message };
}

function disputeSettlement(state, user, p) {
  requireRole(user, ['SHOP', 'ACCOUNTANT']);
  const row = find(state.settlements, 'settlementcode', p.settlementcode);
  if (user.role === 'SHOP' && !user.shops.includes(row.shopcode))
    throw new Error('Đợt đối soát ngoài phạm vi Shop.');
  if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(row.settlementstatus))
    throw new Error('Không thể đánh dấu tranh chấp.');
  row.settlementstatus = 'DISPUTED';
  row.disputereason = String(p.reason || '').trim();
  if (!row.disputereason) throw new Error('Cần nhập lý do tranh chấp.');
  const message = 'Đã ghi nhận tranh chấp.';
  return { message };
}

export const financeActions = {
  createCash,
  confirmCash,
  createSettlement,
  submitSettlement,
  approveSettlement,
  markSettlementPaid,
  disputeSettlement,
};
