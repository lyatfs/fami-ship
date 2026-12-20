import { securedRouter } from '../../middleware/auth.js';
import { query } from '../../db.js';
import { action } from '../../lib/action.js';
import { saveShop, saveFacility, saveServiceArea, saveRoute, saveVehicle } from './service.js';

export const catalogRoutes = securedRouter();

catalogRoutes.put('/shops/:code', action('saveShop', saveShop));
catalogRoutes.put('/facilities/:code', action('saveFacility', saveFacility));
catalogRoutes.put('/service-areas/:code', action('saveServiceArea', saveServiceArea));
catalogRoutes.put('/routes/:code', action('saveRoute', saveRoute));
catalogRoutes.put('/vehicles/:code', action('saveVehicle', saveVehicle));

catalogRoutes.get('/shops', async (req, res) => {
  const shopOnly = req.user.role === 'SHOP';
  const { rows } = await query(`SELECT * FROM shops ${shopOnly ? 'WHERE shopcode = ANY($1)' : ''} ORDER BY shopcode`, shopOnly ? [req.user.shops] : []);
  res.json({ data: rows });
});

catalogRoutes.get('/facilities', async (req, res) => {
  res.json({ data: (await query('SELECT * FROM facilities ORDER BY facilitycode')).rows });
});

catalogRoutes.get('/routes', async (req, res) => {
  res.json({ data: (await query('SELECT * FROM routes ORDER BY routecode')).rows });
});

catalogRoutes.get('/vehicles', async (req, res) => {
  res.json({ data: (await query('SELECT * FROM vehicles ORDER BY vehiclecode')).rows });
});

catalogRoutes.get('/service-areas', async (req, res) => {
  res.json({ data: (await query('SELECT * FROM service_areas ORDER BY serviceareacode')).rows });
});

catalogRoutes.get('/statuses', async (req, res) => {
  const type = typeof req.query.objecttype === 'string' ? req.query.objecttype : null;
  const where = type ? 'WHERE objecttype = $1' : '';
  const params = type ? [type] : [];
  const catalog = (await query(`SELECT * FROM status_catalog ${where} ORDER BY objecttype, statuscode`, params)).rows;
  const transitions = (await query(`SELECT * FROM status_transitions ${where} ORDER BY objecttype, fromstatuscode, tostatuscode`, params)).rows;
  res.json({ data: { catalog, transitions } });
});
