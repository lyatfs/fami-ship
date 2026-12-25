import { forbidden } from './errors.js';

// Copied from fami-ship/dist/core.js (branch main) so the backend enforces the same page matrix.
export const ROLES = ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'ACCOUNTANT', 'MANAGER', 'ADMIN'];

export const PAGE_ACCESS = {
  overview: ROLES, shipments: ['SHOP', 'PICKUP', 'WAREHOUSE', 'DISPATCH', 'ACCOUNTANT', 'MANAGER', 'ADMIN'],
  pickups: ['PICKUP', 'SHIPPER', 'WAREHOUSE', 'DISPATCH', 'MANAGER'], warehouse: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  inventory: ['WAREHOUSE', 'DISPATCH', 'MANAGER'], trips: ['WAREHOUSE', 'DISPATCH', 'MANAGER'],
  deliveries: ['SHIPPER', 'DISPATCH', 'MANAGER'], returns: ['SHOP', 'WAREHOUSE', 'DISPATCH', 'MANAGER'],
  incidents: ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER'],
  cod: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'], cash: ['SHIPPER', 'ACCOUNTANT', 'MANAGER'],
  settlements: ['SHOP', 'ACCOUNTANT', 'MANAGER'], reports: ['SHOP', 'DISPATCH', 'ACCOUNTANT', 'MANAGER'],
  users: ['ADMIN'], permissions: ['ADMIN'], scopes: ['ADMIN'], tracking: ROLES,
};

export const PAGE_TITLES = {
  overview: 'Dashboard vận hành', shipments: 'Danh sách vận đơn', pickups: 'Nhiệm vụ lấy hàng', warehouse: 'Tiếp nhận hàng',
  inventory: 'Tồn kho & phân loại', trips: 'Chuyến vận tải', deliveries: 'Quản lý giao hàng', returns: 'Quản lý hoàn hàng',
  incidents: 'Sự cố vận hành', cod: 'Giao dịch COD', cash: 'Nộp tiền', settlements: 'Đối soát Shop', reports: 'Báo cáo',
  users: 'Tài khoản nhân viên', permissions: 'Vai trò & quyền', scopes: 'Phạm vi dữ liệu', tracking: 'Tra cứu hành trình',
};

export const pagePermission = page => `page:${page}`;

export function requireRole(user, roles) {
  if (!roles.includes(user.role)) throw forbidden();
}

// Mirrors canView() in core.js; admin overrides are rows in role_permissions instead of state.rolePermissions.
export async function canView(db, user, page) {
  if (!user || user.accountstatus !== 'ACTIVE') return false;
  if (!PAGE_ACCESS[page]?.includes(user.role)) return false;
  const { rowCount } = await db.query('SELECT 1 FROM role_permissions WHERE rolecode = $1 AND permissioncode = $2', [user.role, pagePermission(page)]);
  return rowCount > 0;
}

export async function viewablePages(db, user) {
  if (!user || user.accountstatus !== 'ACTIVE') return [];
  const { rows } = await db.query('SELECT permissioncode FROM role_permissions WHERE rolecode = $1', [user.role]);
  const granted = new Set(rows.map(r => r.permissioncode));
  return Object.keys(PAGE_ACCESS).filter(page => PAGE_ACCESS[page].includes(user.role) && granted.has(pagePermission(page)));
}
