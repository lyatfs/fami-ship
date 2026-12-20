import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { estimateShipment, listShipments, getShipment, createShipment, requireActiveShop, replayShipment, editShipment, cancelShipment, listParcels, getParcel } from './service.js';

const db = { query };
export const shipmentRoutes = securedRouter();

shipmentRoutes.get('/shipments', requirePage('shipments'), async (req, res) => {
  res.json(await listShipments(db, req.user, parseListQuery(req.query)));
});
shipmentRoutes.get('/shipments/:code', async (req, res) => {
  res.json({ data: await getShipment(db, req.user, req.params.code) });
});
shipmentRoutes.post('/shipments/quote', requirePage('shipments'), async (req, res) => {
  res.json({ data: await estimateShipment(db, req.user, req.body ?? {}) });
});
shipmentRoutes.post('/shipments', requirePage('shipments'), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, action('createShipment', createShipment, {
  idempotent: true, authorize: requireActiveShop, replay: replayShipment,
  storedResponse: out => ({ shipmentcode: out.entity }),
}));
shipmentRoutes.patch('/shipments/:code', action('editShipment', editShipment));
shipmentRoutes.post('/shipments/:code/cancel', action('cancelShipment', cancelShipment));

shipmentRoutes.get('/parcels', requirePage('inventory'), async (req, res) => {
  res.json(await listParcels(db, req.user, parseListQuery(req.query)));
});
shipmentRoutes.get('/parcels/:code', async (req, res) => {
  res.json({ data: await getParcel(db, req.user, req.params.code) });
});
