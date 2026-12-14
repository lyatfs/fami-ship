import { useState } from 'react';
import { AppButton, AppInput, AppSelect } from '../ui/controls.jsx';
import { empty, icon, link, options } from '../ui/primitives.jsx';
import { canView, date, label, money } from '../domain/core.js';
import { WorkQueue } from './dashboard/WorkQueue.jsx';
import { Volume } from './dashboard/Volume.jsx';
import { dashboardData } from '../domain/dashboard.js';

const currencyLinks = [
  ['cod', 'Giao dịch COD'],
  ['cash', 'Nộp tiền'],
  ['settlements', 'Đối soát'],
];

function ModuleLinks({ links, allowed }) {
  return links
    .filter(([page]) => allowed(page))
    .map(([page, title]) => (
      <a key={page} href={`#${page}`} className="btn small">
        {title}
      </a>
    ));
}

function DashboardActions({ role, allowed }) {
  const actions = {
    SHOP: [['shipments', 'Tạo vận đơn', 'createShipment']],
    DISPATCH: [
      ['pickups', 'Phân công lấy', 'createPickup'],
      ['deliveries', 'Phân công giao', 'assignDelivery'],
    ],
    WAREHOUSE: [['warehouse', 'Tiếp nhận hàng', 'receiptConfirm']],
    SHIPPER: [['cash', 'Tạo lần nộp COD', 'createCash']],
    ACCOUNTANT: [['settlements', 'Tạo đối soát', 'createSettlement']],
  };
  const visible = (actions[role] ?? []).filter(([page]) => allowed(page));
  const links =
    role === 'ADMIN'
      ? [
          ['users', 'Tài khoản'],
          ['permissions', 'Phân quyền'],
        ]
      : [['reports', 'Xem báo cáo']];

  return (
    <>
      {visible.length > 0 ? (
        visible.map(([page, title, action], index) => (
          <AppButton
            key={page}
            className={index === visible.length - 1 ? 'btn primary' : 'btn'}
            data-modal={action}
          >
            {title}
          </AppButton>
        ))
      ) : (
        <ModuleLinks links={links} allowed={allowed} />
      )}
      <AppButton className="btn" data-dashboard-refresh="">
        Làm mới
      </AppButton>
    </>
  );
}

function FilterSelect({ name, title, value, items }) {
  const id = `dashboard-${name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{title}</label>
      <AppSelect id={id} name={name} defaultValue={value}>
        <option value="">Tất cả</option>
        {options(items)}
      </AppSelect>
    </div>
  );
}

function DashboardFilters({ filters, choices }) {
  const [expanded, setExpanded] = useState(false);
  const count = Object.values(filters).filter(Boolean).length;

  return (
    <div className="dashboard-scope" data-expanded={expanded}>
      <AppButton
        className="btn dashboard-scope-toggle"
        aria-expanded={expanded}
        aria-controls="dashboard-filters"
        onClick={() => setExpanded((open) => !open)}
      >
        {icon('filter')} Bộ lọc{count > 0 && ` (${count})`}
      </AppButton>
      <form
        key={JSON.stringify(filters)}
        className="dashboard-tools"
        id="dashboard-filters"
        data-dashboard-filter=""
        aria-label="Bộ lọc dashboard"
      >
        {[
          ['from', 'Tạo đơn từ ngày'],
          ['to', 'Đến ngày'],
        ].map(([name, title]) => (
          <div key={name} className="field">
            <label htmlFor={`dashboard-${name}`}>{title}</label>
            <AppInput
              id={`dashboard-${name}`}
              name={name}
              type="date"
              defaultValue={filters[name]}
            />
          </div>
        ))}
        {choices.shops.length > 1 && (
          <FilterSelect
            name="shop"
            title="Shop"
            value={filters.shop}
            items={choices.shops.map(({ shopcode, shopname }) => [shopcode, shopname])}
          />
        )}
        {choices.facilities.length > 1 && (
          <FilterSelect
            name="facility"
            title="Kho hiện tại"
            value={filters.facility}
            items={choices.facilities.map(({ facilitycode, facilityname }) => [
              facilitycode,
              facilityname,
            ])}
          />
        )}
        <FilterSelect
          name="status"
          title="Trạng thái vận đơn"
          value={filters.status}
          items={choices.statuses.map((status) => [status, label(status)])}
        />
        <div className="dashboard-filter-actions">
          <AppButton className="btn" type="submit">
            Áp dụng
          </AppButton>
          <AppButton className="btn" data-dashboard-reset="">
            Đặt lại
          </AppButton>
        </div>
      </form>
    </div>
  );
}

function Metrics({ metrics, parcels }) {
  const items = [
    ['Vận đơn', metrics.total, `${parcels} kiện`],
    ['Đã giao đủ', metrics.delivered],
    ['Kiện tại kho', metrics.stock],
    ['Kiện giao lỗi', metrics.failed],
  ];

  return (
    <dl className="dashboard-metrics">
      {items.map(([title, value, detail]) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd className="metric-value">{value}</dd>
          {detail && <dd className="metric-detail">{detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Distribution({ items, total, selected }) {
  if (!items.length) return empty('Chưa có trạng thái', 'Không có vận đơn phù hợp bộ lọc.');

  return (
    <div className="dashboard-distribution">
      {items.map(({ status, count }) => (
        <button
          key={status}
          type="button"
          className="dashboard-status"
          data-dashboard-status={status}
          aria-pressed={selected === status}
        >
          <span>
            {label(status)}
            <strong>{count}</strong>
          </span>
          <i aria-hidden="true">
            <i style={{ width: `${(count / total) * 100}%` }} />
          </i>
        </button>
      ))}
    </div>
  );
}

function FinanceSummary({ finance, allowed }) {
  const values = [
    ['Đã thu từ người nhận', finance.collected],
    ['Đã xác nhận nộp', finance.confirmed],
    ['Đang chờ xác nhận', finance.pending],
    ['Chưa được xác nhận nộp', finance.unconfirmed],
  ];
  return (
    <>
      <dl className="dashboard-finance">
        {values
          .filter(([, value]) => value !== null)
          .map(([title, value]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{money(value)}</dd>
            </div>
          ))}
      </dl>
      <p className="dashboard-note">
        Số tiền chưa xác nhận bằng COD đã thu trừ số tiền đã xác nhận nộp.
      </p>
      <div className="inline-actions">
        <ModuleLinks links={currencyLinks} allowed={allowed} />
      </div>
    </>
  );
}

function StockSummary({ stocks }) {
  if (!stocks.length)
    return empty('Chưa có kiện tại kho', 'Không có kiện trong phạm vi đang xem.');

  return stocks.map(({ facilitycode, facilityname, count }) => (
    <button
      key={facilitycode}
      type="button"
      className="dashboard-facility"
      data-dashboard-facility={facilitycode}
    >
      <span>{facilityname}</span>
      <strong>
        {count} kiện {icon('chevron')}
      </strong>
    </button>
  ));
}

function Activity({ events, canOpenShipment }) {
  if (!events.length)
    return empty('Chưa có cập nhật', 'Chưa có sự kiện hành trình trong phạm vi đang xem.');

  return (
    <ol className="timeline">
      {events.map((event) => (
        <li key={event.trackingeventcode}>
          <strong>{label(event.newstatus)}</strong>
          <span>{date(event.occurredat)}</span>
          <p>
            {canOpenShipment
              ? link('shipments', event.shipmentcode, event.parcelcode)
              : event.parcelcode}
            {event.note && ` · ${event.note}`}
          </p>
        </li>
      ))}
    </ol>
  );
}

function DashboardSection({ title, detail, className = '', children }) {
  return (
    <section className={`dashboard-section ${className}`}>
      <header className="dashboard-section-header">
        <h2>{title}</h2>
        {detail && <span>{detail}</span>}
      </header>
      {children}
    </section>
  );
}

export default function Dashboard({
  state,
  user,
  dashboardFilters,
  dashboardExpanded,
  dashboardUpdated,
  head,
}) {
  const data = dashboardData(state, user, dashboardFilters);
  const allowed = (page) => canView(user, page, state);
  const updated = dashboardUpdated.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <>
      {head(
        'Dashboard vận hành',
        `Cập nhật lúc ${updated}`,
        <DashboardActions role={user.role} allowed={allowed} />,
      )}
      <DashboardFilters filters={dashboardFilters} choices={data.choices} />
      <div className="dashboard-board">
        <DashboardSection className="operations-overview" title="Tình hình vận đơn">
          <Metrics metrics={data.metrics} parcels={data.parcels.length} />
          <Volume series={data.series} monthly={data.monthly} />
        </DashboardSection>
        <DashboardSection
          className="operations-queue"
          title="Cần xử lý / theo dõi"
          detail={`${data.queue.length} mục`}
        >
          <WorkQueue queue={data.queue} expanded={dashboardExpanded} />
        </DashboardSection>
      </div>
      <div className="dashboard-breakdown">
        <DashboardSection title="Phân bố trạng thái">
          <Distribution
            items={data.distribution}
            total={data.metrics.total}
            selected={dashboardFilters.status}
          />
        </DashboardSection>
        <DashboardSection title="Kiện đang ở kho">
          <StockSummary stocks={data.stocks} />
        </DashboardSection>
        {data.finance && (
          <DashboardSection title="Theo dõi COD">
            <FinanceSummary finance={data.finance} allowed={allowed} />
          </DashboardSection>
        )}
        <DashboardSection title="Cập nhật hành trình gần nhất">
          <Activity events={data.activity} canOpenShipment={allowed('shipments')} />
        </DashboardSection>
      </div>
    </>
  );
}
