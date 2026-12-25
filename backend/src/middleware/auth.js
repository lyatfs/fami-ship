import { Router } from 'express';
import { query } from '../db.js';
import { unauthorized, forbidden } from '../lib/errors.js';
import { canView } from '../lib/access.js';
import { resolveSession } from '../modules/auth/service.js';

export function bearer(req) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

export async function authenticate(req, res, next) {
  const token = bearer(req);
  if (!token) return next(unauthorized());
  try {
    const { sessionid, user } = await resolveSession(token);
    const activeRole = req.get('X-Fami-Role');
    if (activeRole && !user.roles.includes(activeRole)) throw forbidden();
    req.user = activeRole ? { ...user, role: activeRole } : user;
    req.sessionid = sessionid;
    next();
  } catch (err) {
    next(err);
  }
}

// A router whose every route requires a session. Unknown paths still fall through to the 404 handler.
export function securedRouter() {
  const router = Router();
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const original = router[method].bind(router);
    router[method] = (path, ...handlers) => original(path, authenticate, ...handlers);
  }
  return router;
}

export function requirePage(page) {
  return async (req, res, next) => {
    try {
      if (!(await canView({ query }, req.user, page))) throw forbidden('Bạn không có quyền truy cập phân hệ này.');
      next();
    } catch (err) {
      next(err);
    }
  };
}
