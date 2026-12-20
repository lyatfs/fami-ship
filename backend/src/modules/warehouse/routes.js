import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listReceipts, getReceipt, receiptConfirm, closeReceivingSession, resolveReceipt, sortParcel, recordMeasurements, releaseHeldParcel, receiveFailedDelivery } from './service.js';

const db = { query };
export const warehouseRoutes = securedRouter();

warehouseRoutes.get('/receipts', requirePage('warehouse'), async (req, res) => {
  res.json(await listReceipts(db, req.user, parseListQuery(req.query)));
});
warehouseRoutes.get('/receipts/:code', requirePage('warehouse'), async (req, res) => {
  res.json({ data: await getReceipt(db, req.user, req.params.code) });
});
warehouseRoutes.post('/receipts', action('receiptConfirm', receiptConfirm));
warehouseRoutes.post('/receipts/close-session', action('closeReceivingSession', closeReceivingSession));
warehouseRoutes.post('/receipts/:code/resolve', action('resolveReceipt', resolveReceipt));
warehouseRoutes.post('/parcels/:code/sort', action('sortParcel', sortParcel));
warehouseRoutes.post('/parcels/:code/measure', action('recordMeasurements', recordMeasurements));
warehouseRoutes.post('/parcels/:code/release', action('releaseHeldParcel', releaseHeldParcel));
warehouseRoutes.post('/parcels/:code/receive-failed', action('receiveFailedDelivery', receiveFailedDelivery));
