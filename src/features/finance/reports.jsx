import { text, tag, infoGrid, panel, empty, renderChildren } from '../../ui/primitives.jsx';
import { visibleShipments, visibleParcels, shipmentStatus, money } from '../../domain/core.js';

export default function ReportsPage({ context }) {
  const { state, user, head } = context;
  const shipments = visibleShipments(state, user);
  const parcels = visibleParcels(state, user);
  const delivered = shipments.filter(
    (s) => shipmentStatus(state, s.shipmentcode) === 'DELIVERED',
  ).length;
  const returned = parcels.filter((p) => p.parcelstatus === 'RETURNED').length;
  const inventory = parcels.filter((p) =>
    [
      'AT_SOURCE_FACILITY',
      'AT_TRANSIT_FACILITY',
      'AT_DESTINATION',
      'AT_RETURN_FACILITY',
    ].includes(p.parcelstatus),
  ).length;
  const counts = [
    ['Vận đơn', shipments.length, 'Đơn trong phạm vi'],
    ['Đã giao đủ kiện', delivered, 'Theo trạng thái tổng hợp'],
    ['Kiện đã hoàn', returned, 'Đã bàn giao hoàn'],
    ['Kiện trong kho', inventory, 'Trạng thái đang ở kho'],
  ];
  const summary = (
    <div className="section summary-strip">
      {renderChildren(
        counts.map(([title, value, hint]) => (
          <div key={title} className="summary-item">
            <small>{text(title)}</small>
            <strong>{value}</strong>
            <p>{text(hint)}</p>
          </div>
        )),
      )}
    </div>
  );
  const distribution = new Map();
  for (const parcel of parcels)
    distribution.set(parcel.parcelstatus, (distribution.get(parcel.parcelstatus) || 0) + 1);
  const rows = [...distribution]
    .sort((a, b) => b[1] - a[1])
    .map(([status, count]) => (
      <div key={status} className="queue-row">
        {tag(status)}
        <strong>
          {count}
          {' kiện'}
        </strong>
      </div>
    ));
  return (
    <>
      {head('Báo cáo quản lý', 'Số liệu mô phỏng theo phạm vi tài khoản.')}
      {summary}
      {user.role === 'DISPATCH' ? '' : reportFinance(state, user, shipments)}
      <div className="section">
        {panel(
          'Phân bố trạng thái kiện',
          rows ? (
            <div className="stack">{renderChildren(rows)}</div>
          ) : (
            empty('Không có kiện trong phạm vi', '')
          ),
        )}
      </div>
    </>
  );
}

function reportFinance(state, user, shipments) {
  const shipmentCodes = new Set(shipments.map((s) => s.shipmentcode));
  const cod = state.codTransactions.filter((c) => shipmentCodes.has(c.shipmentcode));
  const codCodes = new Set(cod.map((c) => c.codtransactioncode));
  const confirmed = state.cashHandovers.filter(
    (h) => h.confirmedbyusercode && h.details.some((d) => codCodes.has(d.codtransactioncode)),
  );
  const submitted = confirmed
    .flatMap((h) => h.details)
    .filter((d) => codCodes.has(d.codtransactioncode))
    .reduce((total, d) => total + Number(d.allocatedamount), 0);
  const settlements = state.settlements.filter(
    (s) => user.role !== 'SHOP' || user.shops.includes(s.shopcode),
  );
  return (
    <div className="section cols-2">
      {panel(
        'COD & nộp tiền',
        infoGrid([
          [
            'COD đã thu',
            text(money(cod.reduce((total, c) => total + Number(c.amountcollected), 0))),
          ],
          ['COD đã xác nhận nộp', text(money(submitted))],
          ['Lần nộp đã xác nhận', String(confirmed.length)],
        ]),
      )}
      {panel(
        'Đối soát',
        infoGrid([
          ['Số đợt', String(settlements.length)],
          [
            'Đã duyệt',
            String(settlements.filter((s) => s.settlementstatus === 'APPROVED').length),
          ],
          [
            'Đã quyết toán',
            text(money(settlements.reduce((total, s) => total + Number(s.amountpaid || 0), 0))),
          ],
        ]),
      )}
    </div>
  );
}
