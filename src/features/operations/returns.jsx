import {
  text,
  find,
  fmt,
  link,
  tag,
  infoGrid,
  panel,
  btn,
  runBtn,
  copy,
} from '../../ui/primitives.jsx';
import { inScope, money, date, label } from '../../domain/core.js';
import { timeline as renderTimeline } from '../timeline.jsx';

export default function ReturnsPage({ context }) {
  const {
    state,
    user,
    table,
    head,
    denied,
    shopName,
    facilityName,
    userName,
    parcelOf,
    shipmentOf,
  } = context;
  const { id } = context.route;
  const rows = state.returns.filter(
    (r) =>
      inScope(state, user, parcelOf(r.parcelcode)) ||
      (user.role === 'WAREHOUSE' &&
        ['IN_TRANSIT', 'AT_RETURN_FACILITY', 'COMPLETED'].includes(r.returnstatus) &&
        user.facilities.includes(r.returnfacilitycode)),
  );
  if (id) {
    const r = rows.find((x) => x.returnrequestcode === id);
    if (!r) return denied();
    const p = parcelOf(r.parcelcode),
      s = shipmentOf(r.shipmentcode);
    const actions =
      user.role === 'MANAGER' && r.returnstatus === 'REQUESTED' ? (
        <>
          {runBtn(
            'Duyệt hoàn',
            'decideReturn',
            {
              returnrequestcode: id,
              decision: 'APPROVED',
            },
            'primary',
            `Duyệt yêu cầu ${id} cho kiện ${r.parcelcode}? Luồng giao chiều đi sẽ dừng.`,
          )}
          {runBtn(
            'Từ chối',
            'decideReturn',
            {
              returnrequestcode: id,
              decision: 'REJECTED',
            },
            'danger',
            `Từ chối yêu cầu hoàn ${id}?`,
          )}
        </>
      ) : user.role === 'MANAGER' && r.returnstatus === 'APPROVED' ? (
        runBtn(
          'Hủy yêu cầu hoàn',
          'cancelReturn',
          {
            returnrequestcode: id,
          },
          'danger',
          'Hủy yêu cầu trước khi kiện rời kho đích?',
        )
      ) : user.role === 'DISPATCH' && r.returnstatus === 'APPROVED' ? (
        runBtn(
          'Bắt đầu vận chuyển hoàn',
          'departReturn',
          {
            returnrequestcode: id,
          },
          'primary',
          `Bắt đầu vận chuyển ngược kiện ${r.parcelcode} theo yêu cầu ${id}?`,
        )
      ) : user.role === 'WAREHOUSE' &&
        r.returnstatus === 'IN_TRANSIT' &&
        user.facilities.includes(r.returnfacilitycode) ? (
        runBtn(
          'Xác nhận nhận hàng hoàn',
          'receiveReturn',
          {
            returnrequestcode: id,
          },
          'primary',
          `Kho ${facilityName(r.returnfacilitycode)} đã kiểm đếm và nhận kiện ${r.parcelcode}?`,
        )
      ) : user.role === 'WAREHOUSE' &&
        r.returnstatus === 'AT_RETURN_FACILITY' &&
        user.facilities.includes(r.returnfacilitycode) ? (
        btn('Bàn giao hàng hoàn', 'handoverReturn', id, 'primary')
      ) : (
        ''
      );
    return (
      <>
        {head(
          'Chi tiết yêu cầu hoàn',
          'Chỉ hoàn tất khi người nhận xác nhận bàn giao thực tế.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(r.returnstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Yêu cầu',
            infoGrid([
              ['Vận đơn', link('shipments', r.shipmentcode)],
              ['Kiện', copy(r.parcelcode)],
              ['Shop', text(shopName(s.shopcode))],
              ['Lý do', text(r.returnreason)],
              ['Kho nhận hoàn', text(facilityName(r.returnfacilitycode))],
              ['Người nhận', text(r.returnrecipienttype)],
              ['Địa chỉ', fmt(r.returnaddress)],
              ['Phí hoàn', text(money(r.returnfee))],
              ['Bên trả phí', text(label(r.returnfeepayer))],
            ]),
          )}
          {panel(
            'Xử lý',
            infoGrid([
              ['Trạng thái kiện', tag(p.parcelstatus)],
              ['Người tạo', text(userName(r.createdbyusercode))],
              ['Ngày tạo', text(date(r.createdat))],
              ['Người duyệt', text(userName(r.approvedbyusercode))],
              ['Ngày duyệt', text(date(r.approvedat))],
              [
                'Bàn giao',
                (() => {
                  const handovers = state.returnHandovers.filter(
                    (item) => item.returnrequestcode === id,
                  );
                  return handovers.length
                    ? handovers.map((item) => (
                        <div key={item.returnhandovercode}>
                          {tag(item.handoverstatus)} {date(item.handedoverat)} ·{' '}
                          {item.receivedbyname}
                        </div>
                      ))
                    : 'Chưa có';
                })(),
              ],
            ]),
          )}
        </div>
        <div className="section">
          {panel(
            'Hành trình kiện',
            renderTimeline(
              state.tracking.filter((e) => e.parcelcode === r.parcelcode),
              false,
              userName,
            ),
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Hoàn hàng',
        'Tạo yêu cầu, phê duyệt, vận chuyển ngược và bàn giao thực tế.',
        user.role === 'SHOP' || user.role === 'DISPATCH'
          ? btn('Tạo yêu cầu hoàn', 'createReturn', '', 'primary')
          : '',
      )}
      {table(
        rows,
        [
          {
            key: 'returnrequestcode',
            title: 'Mã yêu cầu',
            render: (r) => link('returns', r.returnrequestcode),
          },
          {
            key: 'parcelcode',
            title: 'Kiện',
            render: (r) => copy(r.parcelcode),
          },
          {
            key: 'returnreason',
            title: 'Lý do',
            render: (r) => text(r.returnreason),
          },
          {
            key: 'returnfacilitycode',
            title: 'Kho nhận',
            render: (r) => text(facilityName(r.returnfacilitycode)),
          },
          {
            key: 'createdat',
            title: 'Ngày tạo',
            render: (r) => text(date(r.createdat)),
          },
          {
            key: 'returnstatus',
            title: 'Trạng thái',
            render: (r) => tag(r.returnstatus),
          },
        ],
        {
          status: (r) => r.returnstatus,
          search: (r) =>
            `${r.returnrequestcode} ${r.parcelcode} ${r.shipmentcode} ${r.returnreason}`,
          dateValue: (r) => r.createdat,
        },
      )}
    </>
  );
}
