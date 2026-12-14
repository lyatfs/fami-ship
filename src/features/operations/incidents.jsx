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
import { visibleByParcel, date } from '../../domain/core.js';

export default function IncidentsPage({ context }) {
  const { state, user, table, head, denied, userName } = context;
  const { id } = context.route;
  const rows = visibleByParcel(state, user, state.incidents);
  if (id) {
    const i = rows.find((x) => x.incidentcode === id);
    if (!i) return denied();
    return (
      <>
        {head(
          'Chi tiết sự cố',
          'Giữ lịch sử xử lý và cảnh báo khi sự cố chặn luồng.',
          ['WAREHOUSE', 'DISPATCH', 'MANAGER'].includes(user.role) &&
            i.incidentstatus !== 'CLOSED'
            ? btn('Cập nhật xử lý', 'updateIncident', id, 'primary')
            : '',
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(i.incidentstatus)}
          {i.blocksflow ? <span className="tag red">Chặn luồng</span> : ''}
        </div>
        <div className="section cols-2">
          {panel(
            'Thông tin sự cố',
            infoGrid([
              ['Kiện', copy(i.parcelcode)],
              ['Loại sự cố', text(i.incidenttype)],
              ['Mô tả', text(i.description)],
              ['Người báo', text(userName(i.reportedbyusercode))],
              ['Thời điểm', text(date(i.reportedat))],
            ]),
          )}
          {panel(
            'Xử lý',
            infoGrid([
              ['Người được giao', text(userName(i.assignedusercode))],
              ['Kết quả', fmt(i.resolution)],
              ['Người xử lý', text(userName(i.resolvedbyusercode))],
              ['Thời điểm', text(date(i.resolvedat))],
            ]),
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Sự cố',
        'Ghi nhận, phân công và xử lý các vấn đề ảnh hưởng hành trình kiện.',
        btn('Báo sự cố', 'createIncident', '', 'primary'),
      )}
      {table(
        rows,
        [
          {
            key: 'incidentcode',
            title: 'Mã sự cố',
            render: (i) => link('incidents', i.incidentcode),
          },
          {
            key: 'parcelcode',
            title: 'Kiện',
            render: (i) => copy(i.parcelcode),
          },
          {
            key: 'incidenttype',
            title: 'Loại',
            render: (i) => text(i.incidenttype),
          },
          {
            key: 'reportedat',
            title: 'Thời điểm',
            render: (i) => text(date(i.reportedat)),
          },
          {
            key: 'blocksflow',
            title: 'Chặn luồng',
            render: (i) => (i.blocksflow ? <span className="tag red">Có</span> : 'Không'),
          },
          {
            key: 'incidentstatus',
            title: 'Trạng thái',
            render: (i) => tag(i.incidentstatus),
          },
        ],
        {
          status: (i) => i.incidentstatus,
          search: (i) => `${i.incidentcode} ${i.parcelcode} ${i.incidenttype} ${i.description}`,
          dateValue: (i) => i.reportedat,
        },
      )}
    </>
  );
}
