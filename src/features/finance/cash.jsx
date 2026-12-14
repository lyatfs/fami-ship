import { text, link, tag, infoGrid, panel, btn, runBtn } from '../../ui/primitives.jsx';
import { money, date } from '../../domain/core.js';

export default function CashPage({ context }) {
  const { state, user, table, head, denied, userName } = context;
  const { id } = context.route;
  const rows = state.cashHandovers.filter((h) =>
    user.role === 'SHIPPER' ? h.shipperusercode === user.usercode : true,
  );
  if (id) {
    const h = rows.find((x) => x.cashhandovercode === id);
    if (!h) return denied();
    return (
      <>
        {head(
          'Chi tiết nộp tiền',
          'Số nộp và phần phân bổ được lưu trên từng giao dịch COD.',
          user.role === 'ACCOUNTANT' && h.handoverstatus === 'SUBMITTED'
            ? runBtn(
                'Xác nhận khoản nộp',
                'confirmCash',
                {
                  cashhandovercode: id,
                },
                'primary',
                `Xác nhận khoản nộp ${id} với số thực nộp ${money(h.amountsubmitted)}?`,
              )
            : '',
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(h.handoverstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Lần nộp',
            infoGrid([
              ['Shipper', text(userName(h.shipperusercode))],
              ['Phải nộp', text(money(h.amountrequired))],
              ['Thực nộp', text(money(h.amountsubmitted))],
              ['Chênh lệch', text(money(h.discrepancyamount))],
              ['Thời điểm', text(date(h.submittedat))],
              ['Người xác nhận', text(userName(h.confirmedbyusercode))],
            ]),
          )}
          {panel(
            'Phân bổ',
            h.details.map((d, _index) => (
              <div key={_index} className="queue-row">
                {link('cod', d.codtransactioncode)}
                <strong>{text(money(d.allocatedamount))}</strong>
              </div>
            )),
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Nộp tiền COD',
        'Shipper ghi nhận khoản nộp; kế toán xác nhận hoặc ghi nhận chênh lệch.',
        user.role === 'SHIPPER' ? btn('Tạo lần nộp', 'createCash', '', 'primary') : '',
      )}
      {table(
        rows,
        [
          {
            key: 'cashhandovercode',
            title: 'Mã nộp',
            render: (h) => link('cash', h.cashhandovercode),
          },
          {
            key: 'shipperusercode',
            title: 'Shipper',
            render: (h) => text(userName(h.shipperusercode)),
          },
          {
            key: 'amountrequired',
            title: 'Phải nộp',
            render: (h) => text(money(h.amountrequired)),
          },
          {
            key: 'amountsubmitted',
            title: 'Thực nộp',
            render: (h) => text(money(h.amountsubmitted)),
          },
          {
            key: 'discrepancyamount',
            title: 'Chênh lệch',
            render: (h) => text(money(h.discrepancyamount)),
          },
          {
            key: 'handoverstatus',
            title: 'Trạng thái',
            render: (h) => tag(h.handoverstatus),
          },
        ],
        {
          status: (h) => h.handoverstatus,
          search: (h) => `${h.cashhandovercode} ${h.shipperusercode}`,
          dateValue: (h) => h.submittedat,
        },
      )}
    </>
  );
}
