import { securedRouter } from '../../middleware/auth.js';
import { query } from '../../db.js';
import { action } from '../../lib/action.js';
import { forbidden } from '../../lib/errors.js';
import { PAGE_ACCESS, ROLES, pagePermission } from '../../lib/access.js';
import { loadUserProfile } from '../../lib/users.js';
import { createUser, resetPassword, toggleUser, changeRole, setScope, setPermission } from './service.js';

export const adminRoutes = securedRouter();

// ADMIN sees every account. DISPATCH may list PICKUP/SHIPPER staff to choose an assignee.
adminRoutes.get('/users', async (req, res) => {
  const role = typeof req.query.role === 'string' ? req.query.role : null;
  const dispatchPick = req.user.role === 'DISPATCH' && ['PICKUP', 'SHIPPER'].includes(role);
  if (req.user.role !== 'ADMIN' && !dispatchPick) throw forbidden();
  const { rows } = await query(`SELECT u.usercode FROM users u ${role ? 'JOIN user_roles r ON r.usercode = u.usercode AND r.rolecode = $1' : ''}
    ORDER BY u.usercode`, role ? [role] : []);
  const users = [];
  for (const r of rows) users.push(await loadUserProfile({ query }, r.usercode));
  const data = dispatchPick
    ? users.map(({ usercode, fullname, role: rl, facilities, areas, accountstatus }) => ({ usercode, fullname, role: rl, facilities, areas, accountstatus }))
    : users;
  res.json({ data });
});

adminRoutes.post('/users', action('createUser', createUser));
adminRoutes.put('/users/:usercode/password', action('resetPassword', resetPassword));
adminRoutes.post('/users/:usercode/toggle', action('toggleUser', toggleUser));
adminRoutes.put('/users/:usercode/role', action('changeRole', changeRole));
adminRoutes.put('/users/:usercode/scope', action('setScope', setScope));

adminRoutes.get('/roles', async (req, res) => {
  if (req.user.role !== 'ADMIN') throw forbidden();
  const granted = new Set((await query('SELECT rolecode, permissioncode FROM role_permissions')).rows.map(r => `${r.rolecode}|${r.permissioncode}`));
  const names = Object.fromEntries((await query('SELECT rolecode, rolename FROM roles')).rows.map(r => [r.rolecode, r.rolename]));
  res.json({ data: ROLES.map(rolecode => ({
    rolecode, rolename: names[rolecode],
    baseline: Object.keys(PAGE_ACCESS).filter(p => PAGE_ACCESS[p].includes(rolecode)),
    pages: Object.keys(PAGE_ACCESS).filter(p => PAGE_ACCESS[p].includes(rolecode) && granted.has(`${rolecode}|${pagePermission(p)}`)),
  })) });
});

adminRoutes.put('/roles/:role/permissions', action('setPermission', setPermission));
