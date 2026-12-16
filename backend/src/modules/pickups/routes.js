import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listPickupTasks, getPickupTask, createPickup, pickupResult, pickupHandover } from './service.js';

const db = { query };
export const pickupRoutes = securedRouter();

pickupRoutes.get('/pickup-tasks', requirePage('pickups'), async (req, res) => {
  res.json(await listPickupTasks(db, req.user, parseListQuery(req.query)));
});
pickupRoutes.get('/pickup-tasks/:code', requirePage('pickups'), async (req, res) => {
  res.json({ data: await getPickupTask(db, req.user, req.params.code) });
});
pickupRoutes.post('/pickup-tasks', action('createPickup', createPickup));
pickupRoutes.post('/pickup-tasks/:code/result', action('pickupResult', pickupResult));
pickupRoutes.post('/pickup-tasks/:code/handover', action('pickupHandover', pickupHandover));
