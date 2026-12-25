import { Router } from 'express';
import { query } from '../../db.js';
import { authenticate, bearer } from '../../middleware/auth.js';
import { login, logout, resolveSession, changePassword } from './service.js';
import { action } from '../../lib/action.js';
import { viewablePages } from '../../lib/access.js';

export const authRoutes = Router();

authRoutes.post('/login', async (req, res) => {
  res.json({ data: await login(req.body?.username, req.body?.password) });
});

// Logout is idempotent: an already revoked or expired token still answers 204.
authRoutes.post('/logout', async (req, res) => {
  const token = bearer(req);
  if (token) {
    try {
      const { sessionid } = await resolveSession(token);
      await logout(sessionid);
    } catch { /* already logged out */ }
  }
  res.status(204).end();
});

authRoutes.get('/me', authenticate, async (req, res) => {
  res.json({ data: { ...req.user, permissions: await viewablePages({ query }, req.user) } });
});

authRoutes.post('/change-password', authenticate, action('changePassword', changePassword));
