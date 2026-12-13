import { empty } from '../../ui/primitives.jsx';
import '../../ui/styles/dashboard-volume.css';

const axisSteps = 4;

function periodLabel(period, monthly) {
  const [year, month, day] = period.split('-');
  return monthly ? `${month}/${year}` : `${day}/${month}`;
}

function VolumeTable({ series, period }) {
  return (
    <details className="dashboard-chart-data">
      <summary>Xem số liệu dạng bảng</summary>
      <table className="dashboard-values">
        <thead>
          <tr>
            <th scope="col">{period}</th>
            <th scope="col">Số vận đơn</th>
          </tr>
        </thead>
        <tbody>
          {series.map(({ day, count }) => (
            <tr key={day}>
              <td>{day}</td>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function Volume({ series, monthly }) {
  if (!series.length) {
    return empty('Chưa có vận đơn trong kỳ', 'Đổi khoảng ngày hoặc đặt lại bộ lọc.');
  }

  const peak = Math.max(...series.map(({ count }) => count));
  const interval = Math.max(1, Math.ceil(peak / axisSteps));
  const maximum = axisSteps * interval;
  const period = monthly ? 'Tháng' : 'Ngày';
  return (
    <>
      <header className="volume-header">
        <h3>Vận đơn tạo mới</h3>
        <span>{monthly ? 'Theo tháng' : 'Theo ngày'}</span>
      </header>
      <div className="volume-plot">
        <div className="volume-axis" aria-hidden="true">
          {Array.from({ length: axisSteps + 1 }, (_, index) => (
            <span key={index}>{maximum - index * interval}</span>
          ))}
        </div>
        <div
          className="dashboard-chart"
          role="group"
          aria-label={`Số vận đơn theo ${period.toLowerCase()}`}
        >
          {series.map(({ day, count }) => (
            <button
              key={day}
              className="dashboard-column"
              type="button"
              data-dashboard-period={day}
              aria-label={`${periodLabel(day, monthly)}, ${count} vận đơn`}
              title={`${periodLabel(day, monthly)} · ${count} vận đơn`}
            >
              <span className="chart-value" aria-hidden="true">
                <span
                  className="chart-bar"
                  style={{ blockSize: `${(count / maximum) * 100}%` }}
                />
              </span>
              <span className="chart-tick" aria-hidden="true">
                {periodLabel(day, monthly)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <VolumeTable series={series} period={period} />
    </>
  );
}
