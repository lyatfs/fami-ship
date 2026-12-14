import { motion } from 'motion/react';
import { useReducedMotion } from '../ui/useReducedMotion.js';
import { AnimatedGroup } from '../ui/motion-primitives/animated-group';
import { AppButton, AppInput, AppSelect } from '../ui/controls.jsx';
import { icon, tag, infoGrid, panel, options, PAGE_TITLES } from '../ui/primitives.jsx';
import { canView, shipmentStatus, date } from '../domain/core.js';
import { role } from '../workspace/lookups.js';
import { preloadRouteView } from '../workspace/routeViews.js';
import { timeline } from './timeline.jsx';

const navigation = [
  { page: 'overview', title: 'Dashboard' },
  {
    page: 'shipments',
    title: 'Đơn hàng',
    items: [
      ['shipments', 'Danh sách vận đơn'],
      ['pickups', 'Nhiệm vụ lấy hàng'],
    ],
  },
  {
    page: 'warehouse',
    title: 'Kho & vận tải',
    items: [
      ['warehouse', 'Tiếp nhận hàng'],
      ['inventory', 'Tồn kho & phân loại'],
      ['trips', 'Chuyến vận tải'],
    ],
  },
  {
    page: 'deliveries',
    title: 'Giao hàng',
    items: [
      ['deliveries', 'Quản lý giao hàng'],
      ['returns', 'Quản lý hoàn hàng'],
      ['incidents', 'Sự cố vận hành'],
    ],
  },
  {
    page: 'cod',
    title: 'Tài chính',
    items: [
      ['cod', 'Giao dịch COD'],
      ['cash', 'Nộp tiền'],
      ['settlements', 'Đối soát Shop'],
    ],
  },
  { page: 'reports', title: 'Báo cáo' },
  {
    page: 'permissions',
    title: 'Cấu hình',
    items: [
      ['users', 'Tài khoản nhân viên'],
      ['permissions', 'Vai trò & quyền'],
      ['scopes', 'Phạm vi dữ liệu'],
    ],
  },
  { page: 'tracking', title: 'Tra cứu hành trình' },
];

export function pageTitle(page) {
  return PAGE_TITLES[page] ?? page;
}

function Brand() {
  return (
    <span className="brand">
      <span className="brand-symbol">{icon('inventory')}</span>
      <span>
        FAMI <b>Ship</b>
      </span>
    </span>
  );
}

const navFade = { duration: 0.27, ease: 'easeOut' };

function NavLink({ page, title, current, nested = false }) {
  const active = current === page;
  const reduced = useReducedMotion();
  const prefetch = () => preloadRouteView(page);

  return (
    <a
      className="nav-link"
      href={`#${page}`}
      aria-current={active ? 'page' : undefined}
      onFocus={prefetch}
      onPointerEnter={prefetch}
    >
      {active && !reduced && (
        <motion.span
          className="nav-selection"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={navFade}
          aria-hidden="true"
        />
      )}
      {!nested && icon(page)}
      <span>{title}</span>
    </a>
  );
}

function NavigationGroup({ group, visible, current }) {
  const active = visible.some(([page]) => page === current);
  return (
    <details className="nav-module" open={active || undefined}>
      <summary>
        {icon(group.page)}
        <span>{group.title}</span>
        {icon('chevron')}
      </summary>
      <div className="nav-children">
        {visible.map(([page, title]) => (
          <NavLink key={page} page={page} title={title} current={current} nested />
        ))}
      </div>
    </details>
  );
}

function Navigation({ current, state, user }) {
  return (
    <nav className="nav-scroll" aria-label="Điều hướng chính">
      {navigation.map((group) => {
        const { page, title, items } = group;
        if (!items) {
          return (
            canView(user, page, state) && (
              <NavLink key={page} page={page} title={title} current={current} />
            )
          );
        }
        const visible = items.filter(([item]) => canView(user, item, state));
        return (
          visible.length > 0 && (
            <NavigationGroup key={page} group={group} visible={visible} current={current} />
          )
        );
      })}
    </nav>
  );
}

function Sidebar({ state, user, shopName, facilityName, route, sidebarOpen }) {
  const scope =
    user.role === 'SHOP'
      ? user.shops.map(shopName).join(', ')
      : user.facilities.map(facilityName).join(', ');

  return (
    <aside id="sidebar" className={sidebarOpen ? 'sidebar open' : 'sidebar'}>
      <a className="brand-link" href="#overview" aria-label="FAMI Ship, tổng quan">
        <Brand />
      </a>
      <Navigation current={route.page} state={state} user={user} />
      <div className="sidebar-footer">
        <strong>{role(user.role)}</strong>
        <span>{scope || 'Dữ liệu theo phân quyền'}</span>
      </div>
    </aside>
  );
}

function Topbar({ user, sidebarOpen }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="mobile-head">
          <AppButton
            className="icon-btn"
            data-toggle-menu=""
            aria-label="Mở menu"
            aria-controls="sidebar"
            aria-expanded={sidebarOpen}
          >
            {icon('menu')}
          </AppButton>
          <Brand />
        </div>
        <form className="quick-search" data-quick="" role="search">
          {icon('search')}
          <AppInput
            name="code"
            aria-label="Tìm mã vận đơn hoặc kiện"
            placeholder="Tìm mã vận đơn hoặc kiện hàng"
            autoComplete="off"
          />
        </form>
        <div className="top-actions">
          <AppButton className="icon-btn" data-modal="help" aria-label="Hướng dẫn sử dụng">
            {icon('help')}
          </AppButton>
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">
              {user.fullname.slice(0, 2).toUpperCase()}
            </span>
            <strong>{user.fullname}</strong>
          </div>
          <AppButton
            className="icon-btn"
            data-logout=""
            title="Đăng xuất"
            aria-label="Đăng xuất"
          >
            {icon('logout')}
          </AppButton>
        </div>
      </div>
    </header>
  );
}

export function WorkspaceLayout({ context, children }) {
  const { route, navigation } = context;
  const fallback = navigation.motion === 'enter';

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Đến nội dung chính
      </a>
      <Sidebar {...context} />
      {context.sidebarOpen && (
        <button
          className="sidebar-scrim"
          data-toggle-menu=""
          type="button"
          aria-label="Đóng menu"
        />
      )}
      <div className="workspace">
        <Topbar user={context.user} sidebarOpen={context.sidebarOpen} />
        <main className="page route-transition" id="main-content" tabIndex={-1}>
          <div
            className="route-scene"
            data-route={route.id ? `${route.page}/${route.id}` : route.page}
          >
            <div
              key={`${route.page}/${route.id}`}
              className={fallback ? 'enter-view' : undefined}
            >
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function EntryHeader({ href, label }) {
  return (
    <header className="public-top">
      <Brand />
      <a href={href} className="entry-link">
        {label}
      </a>
    </header>
  );
}

export function LoginPage({ state, loginError, demoPassword }) {
  const accounts = state.users.map((user) => [
    user.username,
    `${user.username} · ${role(user.role)}`,
  ]);

  return (
    <div className="entry-layout">
      <EntryHeader href="#tracking" label="Tra cứu vận đơn" />
      <div className="login-wrap">
        <section className="login-side" aria-label="Phân hệ">
          <h2>Điều hành giao nhận</h2>
          <ul className="login-stations">
            <li>{icon('shipments')} Vận đơn &amp; lấy hàng</li>
            <li>{icon('warehouse')} Kho &amp; vận tải</li>
            <li>{icon('deliveries')} Giao hàng &amp; hoàn hàng</li>
            <li>{icon('settlements')} COD &amp; đối soát</li>
          </ul>
        </section>
        <main className="login-main">
          <h1>Đăng nhập</h1>
          <p>Chọn tài khoản để mở phân hệ theo vai trò.</p>
          <form data-login="" className="entry-form">
            <div className="field">
              <label htmlFor="username">Tài khoản</label>
              <AppSelect id="username" name="username" required>
                {options(accounts)}
              </AppSelect>
            </div>
            <div className="field">
              <label htmlFor="password">Mật khẩu demo</label>
              <AppInput
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </div>
            <AppButton className="btn primary" type="submit">
              Đăng nhập
            </AppButton>
            <div className="form-error" id="login-error" role="alert" hidden={!loginError}>
              {loginError}
            </div>
          </form>
          <div className="login-note">
            Mật khẩu dùng thử <code>{demoPassword}</code>
            <span>Dữ liệu được lưu trên trình duyệt này.</span>
          </div>
        </main>
      </div>
    </div>
  );
}

const resultMotion = {
  container: { visible: {} },
  item: {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { duration: 0.28, ease: 'easeOut' } },
  },
};

function TrackingResult({ events, shipment, state, userName }) {
  const reduceMotion = useReducedMotion();
  const code = shipment.shipmentcode;
  const parcels = state.parcels.filter((parcel) => parcel.shipmentcode === code);
  const ResultLayout = reduceMotion ? 'div' : AnimatedGroup;
  const animation = reduceMotion ? {} : { variants: resultMotion };
  return (
    <ResultLayout className="public-result cols-2" {...animation}>
      {panel(
        'Kết quả tra cứu',
        infoGrid([
          ['Mã vận đơn', <span className="mono">{code}</span>],
          ['Trạng thái', tag(shipmentStatus(state, code))],
          ['Ngày tạo', date(shipment.createddate)],
          ['Số kiện', parcels.length],
        ]),
      )}
      {panel('Hành trình công khai', timeline(events, true, userName))}
    </ResultLayout>
  );
}

export function TrackingPage({
  state,
  ui,
  user,
  userName,
  shipmentOf,
  trackingError,
  example,
}) {
  const code = ui.publicResult;
  const shipment = code && shipmentOf(code);
  const events = shipment ? state.tracking.filter((event) => event.shipmentcode === code) : [];

  return (
    <div className="entry-layout">
      <EntryHeader
        href={user ? '#overview' : '#login'}
        label={user ? 'Về hệ thống' : 'Đăng nhập nội bộ'}
      />
      <main className="public-main">
        <div className="public-card">
          <h1>Tra cứu vận đơn</h1>
          <form data-track="" className="entry-form">
            <div className="field">
              <label htmlFor="track-code">Mã vận đơn</label>
              <AppInput
                id="track-code"
                name="shipmentcode"
                required
                defaultValue={code || ''}
              />
            </div>
            <div className="field">
              <label htmlFor="track-phone">Số điện thoại người nhận</label>
              <AppInput id="track-phone" name="receiverphone" inputMode="tel" required />
            </div>
            <AppButton className="btn primary" type="submit">
              Tra cứu hành trình
            </AppButton>
            {trackingError && (
              <div className="form-error" id="track-error" role="alert">
                {trackingError}
              </div>
            )}
          </form>
          {example && (
            <p className="sample-note">
              Mã mẫu {example.shipmentcode} · SĐT {example.receiverphone}
            </p>
          )}
        </div>
        {shipment && (
          <TrackingResult
            key={code}
            events={events}
            shipment={shipment}
            state={state}
            userName={userName}
          />
        )}
      </main>
    </div>
  );
}
