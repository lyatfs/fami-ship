import {
  text,
  find,
  link,
  tag,
  infoGrid,
  panel,
  btn,
  runBtn,
  copy,
} from '../../ui/primitives.jsx';
import { date } from '../../domain/core.js';

export default function PickupsPage({ context }) {
  const { state, user, table, head, denied, facilityName, userName, parcelOf } = context;
  const { id } = context.route;
  const rows = state.pickupTasks.filter((t) =>
    user.role === 'PICKUP'
      ? t.assignedusercode === user.usercode
      : user.role === 'WAREHOUSE'
        ? user.facilities.includes(t.sourcefacilitycode)
        : user.role === 'DISPATCH'
          ? user.facilities.includes(t.sourcefacilitycode)
          : true,
  );
  if (id) {
    const t = rows.find((x) => x.pickuptaskcode === id);
    if (!t) return denied();
    const actions =
      user.role === 'PICKUP' && t.assignedusercode === user.usercode ? (
        <>
          {['ASSIGNED', 'IN_PROGRESS'].includes(t.taskstatus)
            ? btn('Nhập kết quả lấy', 'pickupResult', id, 'primary')
            : ''}
          {t.taskstatus === 'PICKED_UP' && t.handoverstatus === 'PENDING'
            ? runBtn(
                'Bàn giao cho kho',
                'pickupHandover',
                {
                  pickuptaskcode: id,
                },
                'primary',
                `Xác nhận đã bàn giao kiện của ${id} cho kho ${t.sourcefacilitycode}?`,
              )
            : ''}
        </>
      ) : (
        ''
      );
    return (
      <>
        {head(
          'Nhiệm vụ lấy hàng',
          'Kết quả lấy và bàn giao được ghi riêng với xác nhận nhận kho.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(t.taskstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Thông tin nhiệm vụ',
            infoGrid([
              ['Vận đơn', link('shipments', t.shipmentcode)],
              ['Nhân viên', text(userName(t.assignedusercode))],
              ['Kho nguồn', text(facilityName(t.sourcefacilitycode))],
              ['Dự kiến', text(date(t.scheduledpickuptime))],
              ['Thực tế', text(date(t.actualpickuptime))],
              ['Kết quả', tag(t.pickupresult)],
              ['Bàn giao', tag(t.handoverstatus)],
            ]),
          )}
          {panel(
            'Kiện liên quan',
            t.parcelcodes.map((c, _index2) => (
              <div key={_index2} className="queue-row">
                {copy(c)}
                {tag(parcelOf(c)?.parcelstatus)}
              </div>
            )),
          )}
        </div>
        <div className="section">
          {panel(
            'Lưu ý nghiệp vụ',
            <div className="hint">
              Nhân viên lấy hàng chỉ ghi nhận đã lấy và bàn giao. Kho nguồn phải kiểm đếm, xác
              nhận riêng trước khi kiện được nhập kho.
            </div>,
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Nhiệm vụ lấy hàng',
        'Phân công, ghi nhận kết quả và theo dõi bàn giao.',
        user.role === 'DISPATCH'
          ? btn('Phân công lấy hàng', 'createPickup', '', 'primary')
          : '',
      )}
      {table(
        rows,
        [
          {
            key: 'pickuptaskcode',
            title: 'Mã nhiệm vụ',
            render: (t) => link('pickups', t.pickuptaskcode),
          },
          {
            key: 'shipmentcode',
            title: 'Vận đơn',
            render: (t) => link('shipments', t.shipmentcode),
          },
          {
            key: 'assignedusercode',
            title: 'Nhân viên',
            render: (t) => text(userName(t.assignedusercode)),
          },
          {
            key: 'sourcefacilitycode',
            title: 'Kho nguồn',
            render: (t) => text(facilityName(t.sourcefacilitycode)),
          },
          {
            key: 'scheduledpickuptime',
            title: 'Dự kiến',
            render: (t) => text(date(t.scheduledpickuptime)),
          },
          {
            key: 'handoverstatus',
            title: 'Bàn giao',
            render: (t) => tag(t.handoverstatus),
          },
          {
            key: 'taskstatus',
            title: 'Trạng thái',
            render: (t) => tag(t.taskstatus),
          },
        ],
        {
          status: (t) => t.taskstatus,
          search: (t) =>
            `${t.pickuptaskcode} ${t.shipmentcode} ${t.assignedusercode} ${t.sourcefacilitycode}`,
          dateValue: (t) => t.scheduledpickuptime,
        },
      )}
    </>
  );
}
