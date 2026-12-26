import { publicLimits } from '../../middleware/public-limits.js';
import { config } from '../../config.js';
import { Router } from 'express';
import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { workspaceFor } from '../../lib/workspace.js';
import { dashboardData } from './dashboard.js';
import { summaryReport } from './reports.js';
import { publicTracking } from './tracking.js';

const db = { query };
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export const reportRoutes = securedRouter();

reportRoutes.get('/workspace', async (req, res) => {
  const data = await workspaceFor(db, req.user, req.query);
  data.features = await req.app.locals.draftFeatures(req.user);
  res.set('Cache-Control', 'no-store').json({ data });
});

reportRoutes.get('/dashboard', requirePage('overview'), async (req, res) => {
  const filters = { from: str(req.query.from), to: str(req.query.to), shop: str(req.query.shop), facility: str(req.query.facility), status: str(req.query.status) };
  res.json({ data: await dashboardData(db, req.user, filters) });
});

reportRoutes.get('/reports/summary', requirePage('reports'), async (req, res) => {
  res.json({ data: await summaryReport(db, req.user, { from: str(req.query.from), to: str(req.query.to) }) });
});

export const publicRoutes = Router();

publicRoutes.post('/public/tracking', ...publicLimits('code', config.publicLimits.trackingIp, config.publicLimits.trackingCode), async (req, res) => {
  res.json({ data: await publicTracking(db, req.body?.code, req.body?.receiverphone) });
});
