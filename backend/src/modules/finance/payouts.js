import { randomUUID } from 'node:crypto';
import { requireRole } from '../../lib/access.js';
import { conflict, notFound } from '../../lib/errors.js';

// Local simulator only. Real bank requests must run after commit, using reference as
// their idempotency key. A timeout must stay pending until reconciled by reference.
function simulator() {
  if ((process.env.PAYOUT_PROVIDER || 'sandbox') !== 'sandbox' || process.env.NODE_ENV === 'production')
    throw conflict('Chưa cấu hình kết nối ngân hàng. Mô phỏng bị tắt trong production.');
  const result = process.env.PAYOUT_SANDBOX_RESULT || 'SUCCEEDED';
  const lookup = process.env.PAYOUT_SANDBOX_LOOKUP_RESULT || result;
  if (![result,lookup].every(status => ['SUCCEEDED','PENDING','FAILED'].includes(status))) throw conflict('Cấu hình mô phỏng không hợp lệ.');
  return {
    name: 'sandbox',
    submit: transfer => ({ ...transfer, status: result }),
    lookup: transfer => ({ ...transfer, status: lookup }),
  };
}

async function processPayout({ client, user, params }, checking) {
  requireRole(user, ['ACCOUNTANT']);
  const bank = simulator();
  const s = (await client.query('SELECT * FROM settlements WHERE settlementcode=$1 FOR UPDATE', [params.code])).rows[0];
  if (!s) throw notFound('Đợt đối soát không tồn tại.');
  if (s.settlementstatus !== 'APPROVED') throw conflict('Chỉ chi tiền cho đợt đã duyệt và chưa thanh toán.');
  let attempt = (await client.query(`SELECT * FROM payout_attempts WHERE settlementcode=$1 AND status='PENDING' FOR UPDATE`,
    [params.code])).rows[0];
  if (checking && !attempt) throw conflict('Không có lệnh chờ xác minh.');
  if (!checking && attempt) throw conflict('Đã có lệnh đang chờ. Hãy kiểm tra kết quả.');
  if (!attempt) {
    const reference = 'SIM-' + randomUUID();
    attempt = (await client.query(`INSERT INTO payout_attempts
      (reference,settlementcode,shopcode,amount,provider,status,requestedby)
      VALUES ($1,$2,$3,$4,$5,'PENDING',$6) RETURNING *`,
    [reference, params.code, s.shopcode, s.amountpayable, bank.name, user.usercode])).rows[0];
  }
  const { reference, shopcode, amount, currency } = attempt;
  const transfer = { reference, shopcode, amount, currency };
  const result = amount === 0 ? { ...transfer, status: 'SUCCEEDED' }
    : checking ? bank.lookup(transfer) : bank.submit(transfer);
  if (result.reference !== reference || result.amount !== s.amountpayable || result.shopcode !== s.shopcode ||
      result.currency !== 'VND' || attempt.provider !== bank.name) throw conflict('Kết quả giao dịch không khớp lệnh chi.');
  if (result.status !== 'PENDING') {
    attempt = (await client.query(`UPDATE payout_attempts SET status=$2, completedat=now(), providerreference=$3
      WHERE reference=$1 AND status='PENDING' RETURNING *`, [reference, result.status, reference])).rows[0];
  }
  if (result.status === 'SUCCEEDED') {
    await client.query(`UPDATE settlements SET amountpaid=amountpayable, settlementstatus='PAID' WHERE settlementcode=$1`, [params.code]);
    s.amountpaid = amount;
    s.settlementstatus = 'PAID';
  }
  const message = { SUCCEEDED: amount ? 'Mô phỏng chuyển khoản thành công.' : 'Đã đối soát, không cần chi tiền.',
    PENDING: 'Lệnh mô phỏng đang chờ xác minh.', FAILED: 'Chuyển khoản mô phỏng thất bại. Có thể thử lại.' };
  return { data: { ...s, payout: attempt }, message: message[result.status], entity: params.code,
    detail: { reference, status: result.status, amount, provider: attempt.provider } };
}

export const markSettlementPaid = args => processPayout(args, false);
export const checkPayout = args => processPayout(args, true);
