import {
  text,
  find,
  fmt,
  link,
  tag,
  infoGrid,
  panel,
  empty,
  btn,
  runBtn,
  copy,
} from '../../ui/primitives.jsx';
import { visibleShipments, shipmentStatus, money, date, label } from '../../domain/core.js';
import { timeline as renderTimeline } from '../timeline.jsx';

export default function ShipmentsPage({ context }) {
  const { state, user, table, head, denied, shopName, userName } = context;
  const { id } = context.route;
  const rows = visibleShipments(state, user);
  if (id) {
    const s = rows.find((x) => x.shipmentcode === id);
    if (!s) return denied();
    const parcels = state.parcels.filter((p) => p.shipmentcode === id);
    const events = state.tracking.filter((e) => e.shipmentcode === id);
    const actions =
      user.role === 'SHOP' && parcels.every((p) => p.parcelstatus === 'CREATED') ? (
        <>
          {btn('Sửa vận đơn', 'editShipment', id)}
          {runBtn(
            'Hủy vận đơn',
            'cancelShipment',
            {
              shipmentcode: id,
            },
            'danger',
            `Hủy vận đơn ${id} và toàn bộ kiện chưa được lấy?`,
          )}
        </>
      ) : user.role === 'DISPATCH' && parcels.every((p) => p.parcelstatus === 'CREATED') ? (
        btn('Phân công lấy', 'createPickup', id, 'primary')
      ) : (
        ''
      );
    return (
      <>
        {head(
          'Chi tiết vận đơn',
          'Theo dõi kiện, nghiệp vụ liên quan và lịch sử trạng thái.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(shipmentStatus(state, id))}
        </div>
        <div className="detail-sub">
          <span>{text(shopName(s.shopcode))}</span>
          <span>
            {'Tạo '}
            {text(date(s.createddate))}
          </span>
          <span>
            {parcels.length}
            {' kiện'}
          </span>
        </div>
        <div className="section cols-2">
          {panel(
            'Người gửi',
            infoGrid([
              ['Họ tên', text(s.sendername)],
              ['Số điện thoại', text(s.senderphone)],
              ['Địa chỉ', text(s.senderaddress)],
            ]),
          )}
          {panel(
            'Người nhận',
            infoGrid([
              ['Họ tên', text(s.receivername)],
              ['Số điện thoại', text(s.receiverphone)],
              ['Địa chỉ', text(s.receiveraddress)],
            ]),
          )}
        </div>
        <div className="section cols-2">
          {panel(
            'Vận chuyển & tài chính',
            infoGrid([
              ['Nguồn đơn', fmt(s.ordersource)],
              ['Mã đơn ngoài', fmt(s.externalordercode)],
              ['Loại dịch vụ', s.servicetype ? text(s.servicetype) : 'Chưa chốt danh mục'],
              ['COD', text(money(s.codamount))],
              ['Giá trị khai báo', text(money(s.declaredvalue))],
              ['Phí vận chuyển', text(money(s.actualshippingfee))],
              ['Bên trả phí', text(label(s.shippingfeepayer))],
            ]),
          )}
          {panel(
            'Kiện trong vận đơn',
            parcels.map((p, _index) => (
              <div key={_index} className="queue-row">
                <div>
                  {copy(p.parcelcode)}
                  <small>
                    {text(p.parceldescription)}
                    {' · '}
                    {text(p.weight)}
                    {' kg'}
                  </small>
                </div>
                {tag(p.parcelstatus)}
              </div>
            )),
          )}
        </div>
        <div className="section split">
          {panel('Hành trình', renderTimeline(events, false, userName))}
          {panel(
            'Nghiệp vụ liên quan',
            <div className="stack">
              {[
                ...state.pickupTasks
                  .filter((x) => x.shipmentcode === id)
                  .map((x) => ['Lấy hàng', x.pickuptaskcode, 'pickups']),
                ...state.deliveryTasks
                  .filter((x) => parcels.some((p) => p.parcelcode === x.parcelcode))
                  .map((x) => ['Giao hàng', x.deliverytaskcode, 'deliveries']),
                ...state.returns
                  .filter((x) => x.shipmentcode === id)
                  .map((x) => ['Hoàn hàng', x.returnrequestcode, 'returns']),
                ...state.codTransactions
                  .filter((x) => x.shipmentcode === id)
                  .map((x) => ['COD', x.codtransactioncode, 'cod']),
              ].map(([t, c, p]) => (
                <div key={t} className="queue-row">
                  <span>{t}</span>
                  {link(p, c)}
                </div>
              )) || empty()}
            </div>,
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Vận đơn',
        'Tạo, tra cứu và theo dõi vận đơn trong phạm vi được cấp.',
        user.role === 'SHOP' ? btn('Tạo vận đơn', 'createShipment', '', 'primary') : '',
      )}
      {table(
        rows,
        [
          {
            key: 'shipmentcode',
            title: 'Mã vận đơn',
            render: (s) => link('shipments', s.shipmentcode),
          },
          {
            key: 'shopcode',
            title: 'Shop',
            render: (s) => text(shopName(s.shopcode)),
          },
          {
            key: 'receivername',
            title: 'Người nhận',
            render: (s) => text(s.receivername),
          },
          {
            key: 'createddate',
            title: 'Ngày tạo',
            render: (s) => text(date(s.createddate)),
          },
          {
            key: 'codamount',
            title: 'COD',
            render: (s) => text(money(s.codamount)),
          },
          {
            key: 'shipmentstatus',
            title: 'Trạng thái',
            render: (s) => tag(shipmentStatus(state, s.shipmentcode)),
          },
        ],
        {
          status: (s) => shipmentStatus(state, s.shipmentcode),
          search: (s) =>
            `${s.shipmentcode} ${s.externalordercode} ${s.receivername} ${s.receiverphone} ${s.shopcode}`,
          dateValue: (s) => s.createddate,
        },
      )}
    </>
  );
}
