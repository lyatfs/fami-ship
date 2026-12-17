import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listIncidents, getIncident, createIncident, updateIncident } from './service.js';

const db = { query };
export const incidentRoutes = securedRouter();

incidentRoutes.get('/incidents', requirePage('incidents'), async (req, res) => {
  res.json(await listIncidents(db, req.user, parseListQuery(req.query)));
});
incidentRoutes.get('/incidents/:code', requirePage('incidents'), async (req, res) => {
  res.json({ data: await getIncident(db, req.user, req.params.code) });
});
incidentRoutes.post('/incidents', action('createIncident', createIncident));
incidentRoutes.patch('/incidents/:code', action('updateIncident', updateIncident));
