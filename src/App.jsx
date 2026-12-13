import { createLookups } from './workspace/lookups.js';
import { useWorkspace } from './workspace/useWorkspace.js';
import { WorkspaceDialog } from './workspace/WorkspaceDialog.jsx';
import { createActionForm } from './features/actionForms.jsx';
import { LoginPage, TrackingPage, WorkspaceLayout } from './features/layout.jsx';
import { WorkspaceTable } from './ui/WorkspaceTable.jsx';
import { pageHeader } from './ui/primitives.jsx';
import { canView } from './domain/core.js';

export default function App({ demo }) {
  const workspace = useWorkspace(demo);
  const { route, navigation, state, user, ui, prefs, registerTable } = workspace;
  const { View, failed, motion } = navigation;
  const head = pageHeader(route);
  const denied = () => (
    <>
      {head(
        'Không có quyền truy cập',
        'Tài khoản này không thể xem dữ liệu hoặc phân hệ được yêu cầu.',
      )}
      <div className="error-box">
        Dữ liệu nằm ngoài phạm vi hoặc mã không tồn tại. <a href="#overview">Về tổng quan</a>
      </div>
    </>
  );
  const table = (rows, cols, config) => (
    <WorkspaceTable
      key={route.page}
      rows={rows}
      cols={cols}
      config={config}
      ui={ui}
      state={state}
      route={route}
      prefs={prefs}
      registerTable={registerTable}
      selectRows={workspace.selectRows}
    />
  );
  const context = { ...workspace, ...createLookups(state), head, denied, table };

  function openAction(type, id) {
    if (type === 'help') {
      workspace.setDialog({ type });
      return;
    }
    const form = createActionForm(context, type, id);
    if (form) workspace.setDialog({ type, ...form });
  }

  const entryClass = motion === 'enter' ? ' enter-view' : '';
  let page;
  if (route.page === 'tracking') {
    page = (
      <div className={`route-scene${entryClass}`}>
        <TrackingPage
          {...context}
          example={demo.shipments.find(
            (row) => row.shipmentcode === demo.publicTrackingExample,
          )}
        />
      </div>
    );
  } else if (!user || route.page === 'login') {
    page = (
      <div className={`route-scene${entryClass}`}>
        <LoginPage
          state={state}
          loginError={workspace.loginError}
          demoPassword={workspace.demoPassword}
        />
      </div>
    );
  } else {
    let content = denied();
    if (canView(user, route.page, state)) {
      if (failed) {
        content = (
          <>
            {head('Chưa mở được phân hệ')}
            <div className="error-box">
              Tải lại trang để thử lại, hoặc <a href="#overview">về tổng quan</a>.
            </div>
          </>
        );
      } else if (!View) {
        content = (
          <div className="empty" role="status">
            Đang mở phân hệ…
          </div>
        );
      } else if (route.page === 'overview') {
        content = <View {...workspace} head={head} />;
      } else {
        content = <View context={context} />;
      }
    }
    page = <WorkspaceLayout context={context}>{content}</WorkspaceLayout>;
  }

  return (
    <div
      className="fami-workspace"
      onClick={(event) => workspace.onClick(event, openAction)}
      onSubmit={workspace.onSubmit}
    >
      {page}
      <WorkspaceDialog
        dialog={workspace.dialog}
        onClose={workspace.closeDialog}
        execute={workspace.execute}
      />
      <div
        id="toast"
        role="status"
        aria-live="polite"
        className={workspace.flash ? `show${workspace.flash.error ? ' error' : ''}` : ''}
      >
        {workspace.flash?.message}
      </div>
    </div>
  );
}
