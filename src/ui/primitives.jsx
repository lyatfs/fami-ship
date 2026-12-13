import { Badge } from '@fluentui/react-components';
import { Children, Fragment, isValidElement } from 'react';
import { label } from '../domain/core.js';
import { AppButton } from './controls.jsx';
export const text = (value) => String(value ?? '');
export const fmt = (value) => text(value || '—');
export const find = (rows, key, value) => rows.find((row) => row[key] === value);
export const options = (rows) =>
  rows.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
const badgeColors = {
  red: 'danger',
  amber: 'warning',
  purple: 'important',
  green: 'success',
  blue: 'informative',
};
export const renderChildren = (children) => Children.toArray(children);
export const joinNodes = (nodes, separator) =>
  Children.toArray(nodes).map((node, index) => (
    <Fragment key={node.key ?? index}>
      {index > 0 ? separator : null}
      {node}
    </Fragment>
  ));
export function plainText(value) {
  if (Array.isArray(value)) return value.map(plainText).join('');
  if (isValidElement(value)) return plainText(value.props.children);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
const icons = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </>
  ),
  shipments: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  pickups: (
    <>
      <path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  warehouse: <path d="M3 9 12 4l9 5v11H3zM3 9h18M8 13h8v7H8z" />,
  inventory: <path d="m3 7 9-4 9 4-9 4-9-4ZM3 7v10l9 4 9-4V7M12 11v10" />,
  trips: (
    <>
      <path d="M3 6h12v11H3zM15 10h4l2 3v4h-6z" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  deliveries: (
    <>
      <path d="M12 21s7-5.5 7-12a7 7 0 1 0-14 0c0 6.5 7 12 7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  returns: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" />,
  incidents: (
    <>
      <path d="m12 3 10 18H2L12 3Z" />
      <path d="M12 9v5M12 18h.01" />
    </>
  ),
  cod: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M5 9h2M17 15h2" />
    </>
  ),
  cash: (
    <>
      <rect x="2" y="6" width="20" height="14" rx="2" />
      <path d="M6 6V4h14M6 13h4" />
    </>
  ),
  settlements: (
    <>
      <path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z" />
      <path d="M8 8h8M8 12h8" />
    </>
  ),
  reports: <path d="M4 20V10M10 20V4M16 20v-8M22 20v-5M2 20h21" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2M17 8h4M19 6v4" />
    </>
  ),
  permissions: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2" />
    </>
  ),
  scopes: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </>
  ),
  tracking: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l4 2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16 16 5 5" />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  logout: <path d="M10 17l5-5-5-5M15 12H3M13 3h7a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-7" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  close: <path d="M5 5l14 14M19 5 5 19" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  download: <path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4" />,
  columns: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 18h.01" />
    </>
  ),
};
export const icon = (name) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {icons[name] || icons.shipments}
  </svg>
);
export const link = (page, id, caption) => (
  <a className="row-link mono" href={'#' + page + '/' + encodeURIComponent(id)}>
    {text(caption || id)}
  </a>
);
export const tag = (code) => {
  const c = String(code || '');
  const tone = [
    'FAILED',
    'DELIVERY_FAILED',
    'REJECTED',
    'CANCELLED',
    'LOST',
    'NOT_COLLECTED',
    'INACTIVE',
  ].includes(c)
    ? 'red'
    : [
          'DAMAGED',
          'MISSING',
          'EXTRA',
          'WRONG_CODE',
          'WRONG_FACILITY',
          'DISCREPANCY',
          'PENDING',
          'PENDING_REVIEW',
          'REQUESTED',
          'SUBMITTED',
          'PARTIALLY_COLLECTED',
          'PARTIALLY_DELIVERED',
          'PARTIALLY_RETURNED',
        ].includes(c)
      ? 'amber'
      : c === 'DISPUTED'
        ? 'purple'
        : [
              'DELIVERED',
              'RETURNED',
              'COMPLETED',
              'PAID',
              'CONFIRMED',
              'COLLECTED',
              'MATCHED',
              'RESOLVED',
              'ACTIVE',
              'SUCCESS',
              'APPROVED',
            ].includes(c)
          ? 'green'
          : [
                'IN_TRANSIT',
                'RETURN_IN_TRANSIT',
                'DEPARTED',
                'OUT_FOR_DELIVERY',
                'IN_PROGRESS',
                'AT_DESTINATION',
                'AT_TRANSIT_FACILITY',
              ].includes(c)
            ? 'blue'
            : '';
  return (
    <Badge
      className={'tag ' + tone}
      appearance="tint"
      shape="rounded"
      color={badgeColors[tone] || 'informative'}
    >
      {label(c)}
    </Badge>
  );
};
const inf = (name, value) => (
  <div key={name} className="info">
    <dt>{text(name)}</dt>
    <dd>{value ?? '—'}</dd>
  </div>
);
export const infoGrid = (items) => (
  <dl className="info-grid">{renderChildren(items.map(([k, v]) => inf(k, v)))}</dl>
);
export const panel = (title, body, extra = '') => (
  <section className="panel">
    <div className="panel-head">
      <h2>{text(title)}</h2>
      {extra}
    </div>
    <div className="panel-body">{body}</div>
  </section>
);
export const empty = (
  title = 'Chưa có dữ liệu',
  body = 'Không có bản ghi phù hợp với bộ lọc hiện tại.',
) => (
  <div className="empty">
    {icon('shipments')}
    <strong>{text(title)}</strong>
    <span>{text(body)}</span>
  </div>
);
export const btn = (caption, modal, id = '', kind = '') => (
  <AppButton
    type="button"
    className={'btn ' + kind}
    data-modal={text(modal)}
    data-id={text(id)}
  >
    {text(caption)}
  </AppButton>
);
export const runBtn = (caption, action, payload = {}, kind = '', confirm = '') => (
  <AppButton
    type="button"
    className={'btn ' + kind}
    data-run={text(action)}
    data-payload={text(JSON.stringify(payload))}
    data-confirm={text(confirm)}
  >
    {text(caption)}
  </AppButton>
);
export const copy = (code) => (
  <AppButton
    type="button"
    className="code-copy"
    data-copy={text(code)}
    title={'Sao chép mã ' + text(code)}
  >
    {text(code)} {icon('copy')}
  </AppButton>
);
export const PAGE_TITLES = {
  overview: 'Dashboard vận hành',
  shipments: 'Danh sách vận đơn',
  pickups: 'Nhiệm vụ lấy hàng',
  warehouse: 'Tiếp nhận hàng',
  inventory: 'Tồn kho & phân loại',
  trips: 'Chuyến vận tải',
  deliveries: 'Quản lý giao hàng',
  returns: 'Quản lý hoàn hàng',
  incidents: 'Sự cố vận hành',
  cod: 'Giao dịch COD',
  cash: 'Nộp tiền',
  settlements: 'Đối soát Shop',
  reports: 'Báo cáo',
  users: 'Tài khoản nhân viên',
  permissions: 'Vai trò & quyền',
  scopes: 'Phạm vi dữ liệu',
};
export const pageHeader =
  (route) =>
  (title, desc = '', actions = null) => (
    <>
      {route.id && (
        <nav className="crumb" aria-label="Đường dẫn">
          <a href={`#${route.page}`}>{text(PAGE_TITLES[route.page] || title)}</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{text(route.id)}</span>
        </nav>
      )}
      <div className="page-head">
        <div>
          <h1>{text(title)}</h1>
          {desc && <p>{text(desc)}</p>}
        </div>
        <div className="head-actions">{actions}</div>
      </div>
    </>
  );
