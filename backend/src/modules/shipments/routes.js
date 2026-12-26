import { AppError } from '../../lib/errors.js';
import { query, withTx } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action, lockOperation } from '../../lib/action.js';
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
shipmentRoutes.get(['/operations/:key','/shipments/attempts/:key'], requirePage('shipments'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { key } = req.params;
  if (!key.trim() || key.length > 128) throw new AppError(400, 'Mã yêu cầu không hợp lệ.');
  const result = await withTx(async client => {
    await lockOperation(client, req.user.usercode, 'createShipment', key);
    await requireActiveShop(client, req.user);
    const { rows: [row] } = await client.query(`SELECT response FROM idempotency_keys
      WHERE usercode=$1 AND operation='createShipment' AND key=$2`, [req.user.usercode, key]);
    if (!row) return { status: 'UNKNOWN', shipmentcode:null };
    const { data } = await replayShipment(client, req.user, row.response);
    return { status: 'CREATED', shipmentcode: data.shipmentcode };
  });
  res.json({ data: result });
});
shipmentRoutes.post('/shipments', requirePage('shipments'), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // Legacy API callers can still create without a quote. The web form always sends both.
  if (req.body?.quoteid && !req.get('Idempotency-Key')) throw Object.assign(new AppError(400, 'Thiếu Idempotency-Key khi tạo vận đơn.'),{code:'IDEMPOTENCY_KEY_REQUIRED'});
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
