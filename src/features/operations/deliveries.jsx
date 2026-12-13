import {
  text,
  find,
  link,
  tag,
  infoGrid,
  panel,
  empty,
  btn,
  runBtn,
  copy,
  renderChildren,
} from '../../ui/primitives.jsx';
import {
  visibleParcels,
  activeDelivery,
  attemptsForParcel,
  deliveryBlock,
  MAX_DELIVERY_ATTEMPTS,
  money,
  date,
} from '../../domain/core.js';

export default function DeliveriesPage({ context }) {
  const { state, user, table, head, denied, facilityName, userName, parcelOf, shipmentOf } =
    context;
  const { id } = context.route;
  const rows = state.deliveryTasks.filter((t) =>
    user.role === 'SHIPPER'
      ? t.shipperusercode === user.usercode
      : user.role === 'DISPATCH'
        ? user.facilities.includes(parcelOf(t.parcelcode)?.finalfacilitycode)
        : true,
  );
  const waiting = visibleParcels(state, user).filter((p) => !deliveryBlock(state, p));
  if (id) {
    const t = rows.find((x) => x.deliverytaskcode === id);
    if (!t) return denied();
    const p = parcelOf(t.parcelcode),
      s = shipmentOf(p.shipmentcode);
    const attempts = attemptsForParcel(state, p.parcelcode);
    let actions = '';
    if (user.role === 'SHIPPER' && t.shipperusercode === user.usercode && activeDelivery(t)) {
      actions = btn('Nhập kết quả giao', 'deliveryResult', id, 'primary');
      if (t.taskstatus === 'ASSIGNED')
        actions = (
          <>
            {runBtn('Bắt đầu giao', 'startDelivery', {
              deliverytaskcode: id,
            })}
            {actions}
          </>
        );
    }
    if (user.role === 'DISPATCH' && t.taskstatus === 'ASSIGNED') {
      actions = (
        <>
          {btn('Đổi Shipper', 'reassignDelivery', id)}
          {runBtn(
            'Thu hồi nhiệm vụ',
            'cancelDelivery',
            {
              deliverytaskcode: id,
            },
            'danger',
            'Thu hồi và đưa kiện về hàng chờ giao?',
          )}
        </>
      );
    }
    return (
      <>
        {head(
          'Nhiệm vụ giao hàng',
          'Mỗi lần giao được lưu riêng và không ghi đè lịch sử.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(t.taskstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Thông tin giao',
            infoGrid([
              ['Kiện', copy(p.parcelcode)],
              ['Vận đơn', link('shipments', p.shipmentcode)],
              ['Người nhận', text(s.receivername)],
              ['Điện thoại', text(s.receiverphone)],
              ['Địa chỉ giao', text(s.deliveryaddress)],
              ['COD cần thu', text(money(s.codamount))],
              ['Shipper', text(userName(t.shipperusercode))],
              ['Thời điểm phân công', text(date(t.assigneddate))],
              ['Số lần đã giao', `${attempts.length}/${MAX_DELIVERY_ATTEMPTS}`],
              [
                'Kho xác nhận nhận lại',
                t.returnedtofacilityat
                  ? `${text(date(t.returnedtofacilityat))} · ${text(userName(t.returnedtofacilitybyusercode))}`
                  : 'Chưa xác nhận',
              ],
            ]),
          )}
          {panel(
            'Lịch sử lần giao',
            attempts.length ? (
              <div className="stack">
                {renderChildren(
                  attempts.map((a) => (
                    <div key={a.deliveryattemptcode} className="queue-row">
                      <div>
                        <strong className="mono">{text(a.deliveryattemptcode)}</strong>
                        <small>
                          {text(date(a.deliverytime))}
                          {' · '}
                          {text(a.failurereason || a.deliveryproof || '')}
                        </small>
                      </div>
                      {tag(a.deliveryresult)}
                    </div>
                  )),
                )}
              </div>
            ) : (
              empty('Chưa có lần giao', 'Shipper sẽ ghi nhận kết quả sau khi thực hiện.')
            ),
          )}
        </div>
        {p.parcelstatus === 'DELIVERY_FAILED' ? (
          <div className="section notice">
            Kiện đang chờ kho đích kiểm đếm và xác nhận nhận lại. Không thể phân công giao lại
            trực tiếp.
          </div>
        ) : (
          ''
        )}
      </>
    );
  }
  return (
    <>
      {head(
        'Giao hàng',
        'Phân công Shipper, theo dõi nhiệm vụ và từng lần giao.',
        user.role === 'DISPATCH' ? btn('Phân công giao', 'assignDelivery', '', 'primary') : '',
      )}
      {user.role === 'DISPATCH' && waiting.length ? (
        <div className="section section-first">
          {panel(
            'Kiện chờ điều phối',
            waiting.slice(0, 8).map((p) => (
              <div key={p.parcelcode} className="queue-row">
                <div>
                  {copy(p.parcelcode)}
                  <small>
                    {text(p.shipmentcode)}
                    {' · '}
                    {text(facilityName(p.finalfacilitycode))}
                  </small>
                </div>
                {btn('Phân công', 'assignDelivery', p.parcelcode, 'small')}
              </div>
            )),
          )}
        </div>
      ) : (
        ''
      )}
      <div className="section">
        <h2>Nhiệm vụ giao</h2>
        {table(
          rows,
          [
            {
              key: 'deliverytaskcode',
              title: 'Mã nhiệm vụ',
              render: (t) => link('deliveries', t.deliverytaskcode),
            },
            {
              key: 'parcelcode',
              title: 'Kiện',
              render: (t) => copy(t.parcelcode),
            },
            {
              key: 'shipperusercode',
              title: 'Shipper',
              render: (t) => text(userName(t.shipperusercode)),
            },
            {
              key: 'assigneddate',
              title: 'Ngày phân công',
              render: (t) => text(date(t.assigneddate)),
            },
            {
              key: 'taskstatus',
              title: 'Trạng thái',
              render: (t) => tag(t.taskstatus),
            },
          ],
          {
            status: (t) => t.taskstatus,
            search: (t) => `${t.deliverytaskcode} ${t.parcelcode} ${t.shipperusercode}`,
            dateValue: (t) => t.assigneddate,
          },
        )}
      </div>
    </>
  );
}
