import { ROLES, PAGE_ACCESS } from '../access.js';
import { find, requireRole, code } from '../actionSupport.js';

function createUser(state, user, p) {
  requireRole(user, ['ADMIN']);
  if (!String(p.username || '').trim() || !String(p.fullname || '').trim())
    throw new Error('Cần tên đăng nhập và họ tên.');
  if (state.users.some((x) => x.username === p.username))
    throw new Error('Tên đăng nhập đã tồn tại.');
  if (!ROLES.includes(p.role)) throw new Error('Nhóm người dùng không hợp lệ.');
  state.users.push({
    usercode: code(state.users, 'usercode', 'U'),
    username: p.username.trim(),
    fullname: p.fullname.trim(),
    role: p.role,
    shops: [],
    facilities: [],
    areas: [],
    accountstatus: 'ACTIVE',
  });
  const message = 'Đã tạo tài khoản demo. Dùng mật khẩu trên màn hình đăng nhập.';
  return { message };
}

function toggleUser(state, user, p) {
  requireRole(user, ['ADMIN']);
  const row = find(state.users, 'usercode', p.usercode);
  if (row.usercode === user.usercode)
    throw new Error('Không thể tự khóa tài khoản đang sử dụng.');
  row.accountstatus = row.accountstatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  const message = 'Đã cập nhật trạng thái tài khoản.';
  return { message };
}

function changeRole(state, user, p) {
  requireRole(user, ['ADMIN']);
  const row = find(state.users, 'usercode', p.usercode);
  if (row.usercode === user.usercode) throw new Error('Không thể tự đổi vai trò.');
  if (!ROLES.includes(p.role)) throw new Error('Nhóm người dùng không hợp lệ.');
  row.role = p.role;
  const message = 'Đã cập nhật nhóm người dùng demo.';
  return { message };
}

function setScope(state, user, p) {
  requireRole(user, ['ADMIN']);
  const row = find(state.users, 'usercode', p.usercode);
  const field = p.field;
  if (!['shops', 'facilities', 'areas'].includes(field))
    throw new Error('Loại phạm vi không hợp lệ.');
  const allowed =
    field === 'shops'
      ? state.shops.map((x) => x.shopcode)
      : field === 'facilities'
        ? state.facilities.map((x) => x.facilitycode)
        : ['HN', 'DN', 'HCM', 'CT'];
  row[field] = String(p.values || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  if (row[field].some((x) => !allowed.includes(x)))
    throw new Error('Có mã phạm vi không hợp lệ.');
  const message = 'Đã cập nhật phạm vi demo.';
  return { message };
}

function setPermission(state, user, p) {
  requireRole(user, ['ADMIN']);
  if (!ROLES.includes(p.role) || !PAGE_ACCESS[p.page])
    throw new Error('Vai trò hoặc phân hệ không hợp lệ.');
  if (!PAGE_ACCESS[p.page].includes(p.role))
    throw new Error('Không thể cấp quyền ngoài ma trận demo khi chưa có quy tắc Backend.');
  state.rolePermissions[p.role] ||= {};
  state.rolePermissions[p.role][p.page] = p.allowed === true || p.allowed === 'true';
  const message = 'Đã cập nhật ma trận xem phân hệ trong bản demo.';
  return { message };
}

export const accountsActions = { createUser, toggleUser, changeRole, setScope, setPermission };
