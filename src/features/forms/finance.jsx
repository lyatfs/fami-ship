import { CashChoices } from './CashChoices.jsx';
import { currentSettlementPeriod } from '../../domain/format.js';
import { cashBalanceRemaining } from '../../domain/core.js';
import { field } from '../../ui/controls.jsx';
import { shopOptions } from './fields.jsx';

function createCash(context) {
  const { state, user } = context;
  const title = 'Tạo lần nộp COD';
  const payload = {
    requestkey: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
  };
  const choices = state.codTransactions
    .filter((c) => c.shipperusercode === user.usercode)
    .map((c) => ({
      ...c,
      balance: cashBalanceRemaining(state, c),
    }))
    .filter((c) => c.balance > 0);
  const fields = (
    <>
      <CashChoices items={choices} />
      {field('amountsubmitted', 'Số thực nộp (₫)', '', {
        type: 'number',
        min: 1,
        required: true,
        help: 'Nếu nộp thiếu, tiền được phân bổ từ trên xuống theo danh sách đã chọn.',
      })}
    </>
  );
  return { title, payload, fields };
}

function createSettlement(context) {
  const { state } = context;
  const title = 'Tạo đợt đối soát';
  const fields = (
    <>
      {field('shopcode', 'Shop', '', {
        options: shopOptions(state),
        required: true,
      })}
      {field('settlementperiod', 'Kỳ đối soát', currentSettlementPeriod(), {
        required: true,
      })}
      {field('shipmentcodes', 'Mã vận đơn', '', {
        type: 'textarea',
        full: true,
        required: true,
        help: 'Nhập các mã vận đơn cùng Shop, cách nhau bằng dấu phẩy. Mỗi đơn chưa thuộc đợt đã chốt.',
      })}
      <div className="field full">
        <div className="hint">
          Phí vận chuyển và phí hoàn lấy từ dữ liệu mẫu đã có; không tự tính công thức cước chưa
          chốt.
        </div>
      </div>
    </>
  );
  return { title, fields };
}

function disputeSettlement(_context, id) {
  const title = `Báo tranh chấp ${id}`;
  const payload = {
    settlementcode: id,
  };
  const fields = field('reason', 'Lý do tranh chấp', '', {
    type: 'textarea',
    full: true,
    required: true,
  });
  return { title, payload, fields };
}

export const financeForms = { createCash, createSettlement, disputeSettlement };
