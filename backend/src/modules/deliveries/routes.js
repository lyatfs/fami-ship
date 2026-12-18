import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listDeliveryTasks, getDeliveryTask, assignDelivery, reassignDelivery, startDelivery, cancelDelivery, deliveryResult } from './service.js';

const db = { query };
export const deliveryRoutes = securedRouter();

deliveryRoutes.get('/delivery-tasks', requirePage('deliveries'), async (req, res) => {
  res.json(await listDeliveryTasks(db, req.user, parseListQuery(req.query)));
});
deliveryRoutes.get('/delivery-tasks/:code', requirePage('deliveries'), async (req, res) => {
  res.json({ data: await getDeliveryTask(db, req.user, req.params.code) });
});
deliveryRoutes.post('/delivery-tasks', action('assignDelivery', assignDelivery));
deliveryRoutes.post('/delivery-tasks/:code/reassign', action('reassignDelivery', reassignDelivery));
deliveryRoutes.post('/delivery-tasks/:code/start', action('startDelivery', startDelivery));
deliveryRoutes.post('/delivery-tasks/:code/cancel', action('cancelDelivery', cancelDelivery));
deliveryRoutes.post('/delivery-tasks/:code/attempts', action('deliveryResult', deliveryResult));
