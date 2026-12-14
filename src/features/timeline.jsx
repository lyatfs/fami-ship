import { date, label } from '../domain/core.js';
import { text, empty, renderChildren } from '../ui/primitives.jsx';
export function timeline(events, publicOnly = false, userName = () => '—') {
  const items = events
    .filter((e) => !publicOnly || e.ispublic)
    .sort((a, b) => new Date(b.occurredat) - new Date(a.occurredat));
  return items.length ? (
    <ol className="timeline">
      {renderChildren(
        items.map((e, _index) => (
          <li key={_index}>
            <strong>{text(label(e.newstatus))}</strong>
            <span>
              {text(date(e.occurredat))}
              {!publicOnly && e.performedbyusercode
                ? ' · ' + text(userName(e.performedbyusercode))
                : ''}
            </span>
            <p>{text(e.note || '')}</p>
          </li>
        )),
      )}
    </ol>
  ) : (
    empty('Chưa có mốc công khai', 'Thông tin hành trình sẽ xuất hiện khi có cập nhật.')
  );
}
