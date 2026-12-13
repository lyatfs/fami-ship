import {
  text,
  find,
  fmt,
  link,
  tag,
  infoGrid,
  panel,
  btn,
  copy,
} from '../../ui/primitives.jsx';
import { visibleParcels, date } from '../../domain/core.js';

export default function WarehousePage({ context }) {
  const { state, user, table, head, denied, facilityName, userName } = context;
  const { id } = context.route;
  const rows = state.receipts.filter((r) =>
    user.role === 'WAREHOUSE'
      ? user.facilities.includes(r.facilitycode)
      : user.role === 'DISPATCH'
        ? user.facilities.includes(r.facilitycode)
        : true,
  );
  const pending = visibleParcels(state, user).filter(
    (p) =>
      ['PICKED_UP', 'DELIVERY_FAILED'].includes(p.parcelstatus) ||
      (p.parcelstatus === 'IN_TRANSIT' &&
        state.trips.some(
          (t) =>
            t.tripstatus === 'ARRIVED' &&
            t.parcels.some(
              (x) => x.parcelcode === p.parcelcode && x.parceltripstatus !== 'UNLOADED',
            ),
        )),
  );
  if (id) {
    const r = rows.find((x) => x.warehousereceiptcode === id);
    if (!r) return denied();
    return (
      <>
        {head(
          'Phiếu tiếp nhận',
          'Đối chiếu kiện dự kiến và kiện thực tế.',
          r.reconciliationresult !== 'MATCHED' && user.role === 'WAREHOUSE'
            ? btn('Xử lý sai lệch', 'resolveReceipt', id, 'primary')
            : '',
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(r.reconciliationresult)}
        </div>
        <div className="section cols-2">
          {panel(
            'Thông tin tiếp nhận',
            infoGrid([
              ['Kiện', copy(r.parcelcode)],
              ['Kho nhận', text(facilityName(r.facilitycode))],
              [
                'Nguồn đến',
                r.pickuptaskcode
                  ? link('pickups', r.pickuptaskcode)
                  : r.tripcode
                    ? link('trips', r.tripcode)
                    : 'Nhận lại sau giao/hoàn',
              ],
              ['Người xác nhận', text(userName(r.confirmedbyusercode))],
              ['Thời điểm', text(date(r.receivedat))],
              ['Tình trạng', tag(r.parcelcondition)],
            ]),
          )}
          {panel(
            'Đối chiếu',
            infoGrid([
              ['Kết quả', tag(r.reconciliationresult)],
              ['Khối lượng thực tế', r.actualweight ? `${text(r.actualweight)} kg` : '—'],
              ['Mô tả sai lệch', fmt(r.discrepancydescription)],
              ['Người xử lý', text(userName(r.resolvedbyusercode))],
            ]),
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Tiếp nhận kho',
        'Kho chỉ ghi nhận kiện sau khi kiểm đếm thực tế.',
        user.role === 'WAREHOUSE'
          ? btn('Xác nhận tiếp nhận', 'receiptConfirm', '', 'primary')
          : '',
      )}
      {pending.length ? (
        <div className="section section-first">
          {panel(
            'Kiện chờ tiếp nhận',
            pending.slice(0, 8).map((p) => (
              <div key={p.parcelcode} className="queue-row">
                <div>
                  {copy(p.parcelcode)}
                  <small>
                    {text(p.shipmentcode)}
                    {' · '}
                    {text(facilityName(p.finalfacilitycode))}
                  </small>
                </div>
                <div className="inline-actions">
                  {tag(p.parcelstatus)}
                  {user.role === 'WAREHOUSE'
                    ? btn('Đối chiếu', 'receiptConfirm', p.parcelcode, 'small')
                    : ''}
                </div>
              </div>
            )),
          )}
        </div>
      ) : (
        ''
      )}
      <div className="section">
        <h2>Phiếu tiếp nhận</h2>
        {table(
          rows,
          [
            {
              key: 'warehousereceiptcode',
              title: 'Mã phiếu',
              render: (r) => link('warehouse', r.warehousereceiptcode),
            },
            {
              key: 'parcelcode',
              title: 'Kiện',
              render: (r) => copy(r.parcelcode),
            },
            {
              key: 'facilitycode',
              title: 'Kho nhận',
              render: (r) => text(facilityName(r.facilitycode)),
            },
            {
              key: 'receivedat',
              title: 'Thời điểm',
              render: (r) => text(date(r.receivedat)),
            },
            {
              key: 'reconciliationresult',
              title: 'Đối chiếu',
              render: (r) => tag(r.reconciliationresult),
            },
            {
              key: 'discrepancydescription',
              title: 'Ghi chú',
              render: (r) => fmt(r.discrepancydescription),
            },
          ],
          {
            status: (r) => r.reconciliationresult,
            search: (r) =>
              `${r.warehousereceiptcode} ${r.parcelcode} ${r.facilitycode} ${r.discrepancydescription}`,
            dateValue: (r) => r.receivedat,
          },
        )}
      </div>
    </>
  );
}
