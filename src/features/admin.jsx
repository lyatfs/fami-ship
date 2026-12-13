import { SwitchButton } from '../ui/selectionControls.jsx';
import {
  FluentTable,
  FluentTableHeader,
  FluentTableBody,
  FluentTableRow,
  FluentTableCell,
  AppTableHeaderCell,
} from '../ui/controls.jsx';
import { text, tag, btn, runBtn, renderChildren } from '../ui/primitives.jsx';
import { ROLE_NAMES } from '../domain/data.js';
import { PAGE_ACCESS } from '../domain/core.js';
import { pageTitle } from './layout.jsx';
import { role } from '../workspace/lookups.js';
function createAdminViews(context) {
  const {
    state,
    user,
    table,
    head,
    denied,
    shopName,
    facilityName,
    userName,
    parcelOf,
    shipmentOf,
  } = context;
  function usersPage() {
    return (
      <>
        {head(
          'Tài khoản người dùng',
          'Quản lý tài khoản demo; xác thực production cần Backend.',
          btn('Tạo tài khoản', 'createUser', '', 'primary'),
        )}
        {table(
          state.users,
          [
            {
              key: 'usercode',
              title: 'Mã',
              render: (u) => <span className="mono">{text(u.usercode)}</span>,
            },
            {
              key: 'fullname',
              title: 'Họ tên',
              render: (u) => text(u.fullname),
            },
            {
              key: 'username',
              title: 'Tên đăng nhập',
              render: (u) => <span className="mono">{text(u.username)}</span>,
            },
            {
              key: 'role',
              title: 'Nhóm người dùng',
              render: (u) => text(role(u.role)),
            },
            {
              key: 'accountstatus',
              title: 'Trạng thái',
              render: (u) => tag(u.accountstatus),
            },
            {
              key: 'actions',
              title: 'Thao tác',
              render: (u) => (
                <div className="inline-actions">
                  {btn('Đổi vai trò', 'changeRole', u.usercode, 'small')}
                  {u.usercode !== user.usercode
                    ? runBtn(
                        u.accountstatus === 'ACTIVE' ? 'Khóa' : 'Mở',
                        'toggleUser',
                        {
                          usercode: u.usercode,
                        },
                        'small',
                        `${u.accountstatus === 'ACTIVE' ? 'Khóa' : 'Mở'} tài khoản ${u.username}?`,
                      )
                    : ''}
                </div>
              ),
            },
          ],
          {
            status: (u) => u.accountstatus,
            search: (u) => `${u.usercode} ${u.username} ${u.fullname} ${u.role}`,
          },
        )}
      </>
    );
  }
  function permissionsPage() {
    const pages = Object.keys(PAGE_ACCESS).filter((x) => x !== 'tracking');
    const roles = Object.keys(ROLE_NAMES);
    return (
      <>
        {head(
          'Vai trò & quyền',
          'Ma trận xem phân hệ trong bản demo; quyền hành động vẫn tuân theo vai trò nghiệp vụ cố định.',
        )}
        <div className="notice">
          Mã vai trò và ma trận quyền production chưa được chốt. Bảng này chỉ bật/tắt quyền xem
          trong phạm vi vai trò hiện có. Quản trị viên không có quyền duyệt hoàn.
        </div>
        <div className="section panel">
          <div className="table-wrap">
            <FluentTable className="data-table permission-table">
              <FluentTableHeader>
                <FluentTableRow>
                  <AppTableHeaderCell>Phân hệ</AppTableHeaderCell>
                  {renderChildren(
                    roles.map((r, _index) => (
                      <AppTableHeaderCell key={_index}>{text(role(r))}</AppTableHeaderCell>
                    )),
                  )}
                </FluentTableRow>
              </FluentTableHeader>
              <FluentTableBody>
                {renderChildren(
                  pages.map((p, _index2) => (
                    <FluentTableRow key={_index2}>
                      <FluentTableCell>
                        <strong>{text(pageTitle(p))}</strong>
                      </FluentTableCell>
                      {renderChildren(
                        roles.map((r, _index3) => {
                          const baseline = PAGE_ACCESS[p].includes(r),
                            allowed = baseline && (state.rolePermissions?.[r]?.[p] ?? true);
                          return (
                            <FluentTableCell key={_index3}>
                              <SwitchButton
                                checked={allowed}
                                disabled={!baseline}
                                data-permission={p}
                                data-role={r}
                                aria-label={role(r) + ' xem ' + pageTitle(p)}
                              />
                            </FluentTableCell>
                          );
                        }),
                      )}
                    </FluentTableRow>
                  )),
                )}
              </FluentTableBody>
            </FluentTable>
          </div>
        </div>
      </>
    );
  }
  function scopesPage() {
    return (
      <>
        {head('Phạm vi dữ liệu', 'Liên kết tài khoản với Shop, kho và khu vực phục vụ.')}
        <div className="notice">
          Phạm vi này được kiểm tra trong các thao tác của bản demo. Production phải kiểm tra
          lại toàn bộ ở Backend.
        </div>
        <div className="section">
          {table(
            state.users,
            [
              {
                key: 'usercode',
                title: 'Mã',
                render: (u) => text(u.usercode),
              },
              {
                key: 'fullname',
                title: 'Tài khoản',
                render: (u) => text(u.fullname),
              },
              {
                key: 'role',
                title: 'Vai trò',
                render: (u) => text(role(u.role)),
              },
              {
                key: 'shops',
                title: 'Shop',
                render: (u) => text(u.shops.join(', ') || '—'),
              },
              {
                key: 'facilities',
                title: 'Kho',
                render: (u) => text(u.facilities.join(', ') || '—'),
              },
              {
                key: 'areas',
                title: 'Khu vực',
                render: (u) => text(u.areas.join(', ') || '—'),
              },
              {
                key: 'actions',
                title: 'Thao tác',
                render: (u) => btn('Chỉnh phạm vi', 'setScope', u.usercode, 'small'),
              },
            ],
            {
              search: (u) =>
                `${u.usercode} ${u.username} ${u.fullname} ${u.shops.join(' ')} ${u.facilities.join(' ')}`,
            },
          )}
        </div>
      </>
    );
  }
  return {
    usersPage,
    permissionsPage,
    scopesPage,
  };
}

export default function AdminRoute({ context }) {
  const views = createAdminViews(context);
  const pages = {
    users: views.usersPage,
    permissions: views.permissionsPage,
    scopes: views.scopesPage,
  };
  return pages[context.route.page](context.route.id);
}
