import { text, link, tag, infoGrid, panel } from '../../ui/primitives.jsx';
import { money, date } from '../../domain/core.js';

export default function CodPage({ context }) {
  const { state, user, table, head, denied, userName } = context;
  const { id } = context.route;
  const rows = state.codTransactions.filter((c) =>
    user.role === 'SHIPPER' ? c.shipperusercode === user.usercode : true,
  );
  if (id) {
    const c = rows.find((x) => x.codtransactioncode === id);
    if (!c) return denied();
    return (
      <>
        {head('Chi tiết COD', 'COD được ghi nhận một lần ở cấp vận đơn sau khi giao đủ kiện.')}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(c.collectionstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Giao dịch',
            infoGrid([
              ['Vận đơn', link('shipments', c.shipmentcode)],
              ['Nhiệm vụ giao', link('deliveries', c.deliverytaskcode)],
              ['Lần giao', text(c.deliveryattemptcode)],
              ['Shipper', text(userName(c.shipperusercode))],
              ['Phương thức', text(c.collectionmethod)],
              ['Thời điểm thu', text(date(c.collectedat))],
            ]),
          )}
          {panel(
            'Số tiền',
            infoGrid([
              ['Cần thu', text(money(c.amountrequired))],
              ['Thực thu', text(money(c.amountcollected))],
              [
                'Đã phân bổ nộp',
                text(
                  money(
                    state.cashHandovers
                      .flatMap((h) => h.details)
                      .filter((d) => d.codtransactioncode === id)
                      .reduce((n, d) => n + Number(d.allocatedamount), 0),
                  ),
                ),
              ],
            ]),
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head('Giao dịch COD', 'Theo dõi COD theo vận đơn. Đơn COD bằng 0 không tạo giao dịch.')}
      {table(
        rows,
        [
          {
            key: 'codtransactioncode',
            title: 'Mã COD',
            render: (c) => link('cod', c.codtransactioncode),
          },
          {
            key: 'shipmentcode',
            title: 'Vận đơn',
            render: (c) => link('shipments', c.shipmentcode),
          },
          {
            key: 'shipperusercode',
            title: 'Shipper',
            render: (c) => text(userName(c.shipperusercode)),
          },
          {
            key: 'amountrequired',
            title: 'Cần thu',
            render: (c) => text(money(c.amountrequired)),
          },
          {
            key: 'amountcollected',
            title: 'Thực thu',
            render: (c) => text(money(c.amountcollected)),
          },
          {
            key: 'collectedat',
            title: 'Thời điểm',
            render: (c) => text(date(c.collectedat)),
          },
          {
            key: 'collectionstatus',
            title: 'Trạng thái',
            render: (c) => tag(c.collectionstatus),
          },
        ],
        {
          status: (c) => c.collectionstatus,
          search: (c) => `${c.codtransactioncode} ${c.shipmentcode} ${c.shipperusercode}`,
          dateValue: (c) => c.collectedat,
        },
      )}
    </>
  );
}
