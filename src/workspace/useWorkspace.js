import { useCallback, useEffect, useRef, useState } from 'react';
import { canView, loadState, perform, saveState, visibleShipments } from '../domain/core.js';
import { serializeCSV } from '../domain/csv.js';
import { plainText } from '../ui/primitives.jsx';
import { useRouteNavigation } from './useRouteNavigation.js';
import {
  clearSession,
  freshDashboardFilters,
  freshList,
  readListPrefs,
  readSession,
  startSession,
  writeListPrefs,
} from './preferences.js';

function sessionUser(users, session) {
  if (session.expired) return null;
  return (
    users.find(
      ({ usercode, accountstatus }) =>
        usercode === session.usercode && accountstatus === 'ACTIVE',
    ) ?? null
  );
}

export function useWorkspace(demo) {
  const [state, setState] = useState(() => loadState(demo));
  const [session, setSession] = useState(() => readSession(state));
  const [ui, setUi] = useState(freshList);
  const [dashboardFilters, setDashboardFilters] = useState(freshDashboardFilters);
  const [dashboardExpanded, setDashboardExpanded] = useState(false);
  const [dashboardUpdated, setDashboardUpdated] = useState(() => new Date());
  const [loginError, setLoginError] = useState(() =>
    session.expired ? 'Phiên demo đã hết hạn. Vui lòng đăng nhập lại.' : '',
  );
  const [trackingError, setTrackingError] = useState('');
  const [publicResult, setPublicResult] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  const pendingSession = useRef(null);
  const activeTable = useRef(null);
  const exportURL = useRef(null);

  const user = sessionUser(state.users, session);
  const canLoadView = useCallback(
    (page) => {
      const nextUser = sessionUser(state.users, pendingSession.current ?? session);
      return canView(nextUser, page, state);
    },
    [session, state],
  );

  function navigateSession(nextSession, hash) {
    if (location.hash === hash) {
      setSession(nextSession);
      return;
    }
    pendingSession.current = nextSession;
    location.hash = hash;
  }

  const navigation = useRouteNavigation(() => {
    if (pendingSession.current) {
      setSession(pendingSession.current);
      pendingSession.current = null;
    }
    activeTable.current = null;
    setUi(freshList());
    setSidebarOpen(false);
    setTrackingError('');
    setDialog(null);
  }, canLoadView);
  const { route } = navigation;
  const prefs = user ? readListPrefs(user.usercode, route.page) : { views: [], hidden: [] };
  const notify = (message, error = false) => setFlash({ message, error });
  const closeDialog = () => setDialog(null);

  useEffect(() => {
    if (session.expired) clearSession();
    if (!location.hash) location.hash = user ? '#overview' : '#login';
  }, [session.expired, user]);

  useEffect(() => {
    if (!flash) return;
    const timeout = window.setTimeout(() => setFlash(null), 3600);
    return () => window.clearTimeout(timeout);
  }, [flash]);

  useEffect(
    () => () => {
      if (exportURL.current) URL.revokeObjectURL(exportURL.current);
    },
    [],
  );

  function execute(action, payload, inDialog = false) {
    try {
      const result = perform(state, user, action, payload);
      saveState(result.state);
      setState(result.state);
      closeDialog();
      if (result.go && location.hash !== result.go) location.hash = result.go;
      notify(result.message);
    } catch (error) {
      if (inDialog)
        setDialog((current) => (current ? { ...current, error: error.message } : current));
      else notify(error.message, true);
    }
  }

  function savePreferences(next, patch = {}) {
    try {
      writeListPrefs(user.usercode, route.page, next);
      setUi((current) => ({ ...current, ...patch }));
      return true;
    } catch {
      notify('Trình duyệt không cho lưu bộ lọc.', true);
      return false;
    }
  }

  function openExport(selectedOnly) {
    if (!activeTable.current) return;
    const { rows, cols, idKey, selected } = activeTable.current;
    const records = selectedOnly
      ? rows.filter((row) => selected.has(String(row[idKey])))
      : rows;
    const csv = serializeCSV(
      cols.map((col) => col.title),
      records.map((row) =>
        cols.map((col) => (col.render ? plainText(col.render(row)).trim() : row[col.key])),
      ),
    );
    if (exportURL.current) URL.revokeObjectURL(exportURL.current);
    exportURL.current = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    );
    const filename = `FAMI-Ship-${route.page}-${new Date().toISOString().slice(0, 10)}.csv`;
    setDialog({
      type: 'export',
      href: exportURL.current,
      filename,
      records: records.length,
      cols: cols.length,
      selectedOnly,
    });
  }

  function onSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const fields = new FormData(form);
    const data = Object.fromEntries(fields);
    event.preventDefault();

    if (form.matches('[data-login]')) {
      const account = state.users.find((candidate) => candidate.username === data.username);
      if (!account || data.password !== demo.demoPassword) {
        setLoginError('Tên đăng nhập hoặc mật khẩu không đúng.');
        return;
      }
      if (account.accountstatus !== 'ACTIVE') {
        setLoginError('Tài khoản đã bị khóa/ngừng hoạt động.');
        return;
      }
      setLoginError('');
      setDashboardFilters(freshDashboardFilters());
      setDashboardExpanded(false);
      setDashboardUpdated(new Date());
      startSession(account.usercode);
      navigateSession({ usercode: account.usercode, expired: false }, '#overview');
      return;
    }
    if (form.matches('[data-track]')) {
      const code = String(data.shipmentcode).trim().toUpperCase();
      const shipment = state.shipments.find(
        (row) =>
          row.shipmentcode === code && row.receiverphone === String(data.receiverphone).trim(),
      );
      setTrackingError(shipment ? '' : 'Không tìm thấy vận đơn khớp mã và số điện thoại.');
      setPublicResult(shipment?.shipmentcode ?? null);
      return;
    }
    if (form.matches('[data-quick]')) {
      const code = String(data.code || '')
        .trim()
        .toUpperCase();
      const shipmentcode =
        state.parcels.find((row) => row.parcelcode === code)?.shipmentcode ?? code;
      if (!visibleShipments(state, user).some((row) => row.shipmentcode === shipmentcode)) {
        notify('Không tìm thấy mã trong phạm vi của bạn.', true);
        return;
      }
      location.hash = `#shipments/${shipmentcode}`;
      return;
    }
    if (form.matches('[data-dashboard-filter], [data-filter]')) {
      if (data.from && data.to && data.from > data.to) {
        notify('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.', true);
        return;
      }
      if (form.matches('[data-dashboard-filter]')) {
        setDashboardFilters({ ...freshDashboardFilters(), ...data });
        setDashboardExpanded(false);
        setDashboardUpdated(new Date());
      } else {
        setUi((current) => ({
          ...current,
          query: String(data.query || '').trim(),
          status: data.status || '',
          from: data.from || '',
          to: data.to || '',
          pageNo: 1,
          savedView: '',
          selected: new Set(),
        }));
      }
      return;
    }
    if (form.matches('[data-save-filter]')) {
      const name = String(data.name || '').trim();
      if (!name || name.length > 40 || prefs.views.some((view) => view.name === name)) {
        setDialog((current) => ({
          ...current,
          error: 'Nhập tên riêng, tối đa 40 ký tự, chưa trùng bộ lọc đã lưu.',
        }));
        return;
      }
      const { query, status, from, to, view } = ui;
      if (
        savePreferences(
          { ...prefs, views: [...prefs.views, { name, query, status, from, to, view }] },
          { savedView: name },
        )
      ) {
        closeDialog();
        notify('Đã lưu bộ lọc.');
      }
      return;
    }
    if (form.id === 'modal-form' && dialog?.action) {
      if (dialog.action === 'createCash')
        data.codtransactioncodes = fields.getAll('codtransactioncodes');
      execute(dialog.action, { ...dialog.payload, ...data }, true);
    }
  }

  function updateDashboard(target) {
    const { dataset } = target;
    if (target.hasAttribute('data-dashboard-reset')) {
      setDashboardFilters(freshDashboardFilters());
      setDashboardExpanded(false);
    } else if (target.hasAttribute('data-dashboard-refresh')) {
      setState(loadState(demo));
      setDashboardUpdated(new Date());
    } else if (target.hasAttribute('data-dashboard-expand')) {
      setDashboardExpanded((expanded) => !expanded);
    } else if (target.hasAttribute('data-dashboard-status')) {
      setDashboardFilters((filters) => ({ ...filters, status: dataset.dashboardStatus }));
    } else if (target.hasAttribute('data-dashboard-facility')) {
      setDashboardFilters((filters) => ({ ...filters, facility: dataset.dashboardFacility }));
    } else if (target.hasAttribute('data-dashboard-period')) {
      const day = dataset.dashboardPeriod;
      const end = day.length === 7 ? new Date(`${day}-01T00:00:00Z`) : null;
      if (end) {
        end.setUTCMonth(end.getUTCMonth() + 1);
        end.setUTCDate(0);
      }
      setDashboardFilters((filters) => ({
        ...filters,
        from: end ? `${day}-01` : day,
        to: end ? end.toISOString().slice(0, 10) : day,
      }));
    }
  }

  async function onClick(event, openAction) {
    const target =
      event.target instanceof Element ? event.target.closest('button, a[data-run]') : null;
    if (!target) return;
    const { dataset } = target;
    if (dataset.modal) return openAction(dataset.modal, dataset.id || '');
    if (dataset.run) {
      const payload = JSON.parse(dataset.payload || '{}');
      if (dataset.confirm)
        setDialog({ type: 'confirm', action: dataset.run, payload, message: dataset.confirm });
      else execute(dataset.run, payload);
      return;
    }
    if (target.hasAttribute('data-close')) return closeDialog();
    if (target.hasAttribute('data-logout')) {
      clearSession();
      navigateSession({ usercode: null, expired: false }, '#login');
      return;
    }
    if (dataset.copy) {
      try {
        await navigator.clipboard.writeText(dataset.copy);
        notify(`Đã sao chép ${dataset.copy}.`);
      } catch {
        notify('Không thể sao chép. Hãy chọn mã và sao chép thủ công.', true);
      }
      return;
    }
    if (target.hasAttribute('data-permission')) {
      return execute('setPermission', {
        page: dataset.permission,
        role: dataset.role,
        allowed: target.getAttribute('aria-checked') !== 'true',
      });
    }
    if (target.hasAttribute('data-column')) {
      const key = dataset.column;
      const hidden = prefs.hidden.includes(key)
        ? prefs.hidden.filter((column) => column !== key)
        : [...prefs.hidden, key];
      return savePreferences({ ...prefs, hidden });
    }
    if (target.hasAttribute('data-toggle-menu')) return setSidebarOpen((open) => !open);
    if (dataset.sort)
      return setUi((current) => ({
        ...current,
        sort: dataset.sort,
        dir: current.sort === dataset.sort ? -current.dir : 1,
      }));
    if (dataset.page)
      return setUi((current) => ({
        ...current,
        pageNo:
          (activeTable.current?.pageNo ?? current.pageNo) + (dataset.page === 'next' ? 1 : -1),
      }));
    if (target.hasAttribute('data-more-filters'))
      return setUi((current) => ({ ...current, advanced: !current.advanced }));
    if (target.hasAttribute('data-save-view')) return setDialog({ type: 'saveView' });
    if (target.hasAttribute('data-export')) return openExport(dataset.export === 'selected');
    if (target.hasAttribute('data-clear-filters')) return setUi(freshList());
    if (target.hasAttribute('data-view'))
      return setUi((current) => ({
        ...current,
        view: dataset.view,
        status: '',
        savedView: '',
        pageNo: 1,
        selected: new Set(),
      }));
    if (target.hasAttribute('data-saved-view')) {
      const saved = prefs.views.find((view) => view.name === dataset.savedView);
      if (saved)
        setUi((current) => ({
          ...current,
          ...saved,
          savedView: saved.name,
          pageNo: 1,
          selected: new Set(),
          advanced: !!(saved.from || saved.to),
        }));
      return;
    }
    if (target.hasAttribute('data-delete-view'))
      return savePreferences(
        { ...prefs, views: prefs.views.filter((view) => view.name !== ui.savedView) },
        { savedView: '' },
      );
    if (target.hasAttribute('data-clear-selection'))
      return setUi((current) => ({ ...current, selected: new Set() }));
    if (Object.keys(dataset).some((key) => key.startsWith('dashboard')))
      updateDashboard(target);
  }

  function selectRows(ids, checked) {
    setUi((current) => {
      const selected = new Set(current.selected);
      for (const id of ids) {
        if (checked ?? !selected.has(id)) selected.add(id);
        else selected.delete(id);
      }
      return { ...current, selected };
    });
  }

  return {
    state,
    user,
    route,
    navigation,
    ui: { ...ui, publicResult },
    prefs,
    sidebarOpen,
    dashboardFilters,
    dashboardExpanded,
    dashboardUpdated,
    loginError,
    demoPassword: demo.demoPassword,
    trackingError,
    dialog,
    flash,
    selectRows,
    registerTable: (table) => {
      activeTable.current = table;
    },
    setDialog,
    closeDialog,
    execute,
    onClick,
    onSubmit,
  };
}
