import express from 'express';
import { query } from './db.js';
import { notFoundRoute, errorHandler } from './middleware/error.js';
import { authRoutes } from './modules/auth/routes.js';
import { aiRoutes } from './modules/ai/routes.js';
import { catalogRoutes } from './modules/catalog/routes.js';
import { adminRoutes } from './modules/admin/routes.js';
import { shipmentRoutes } from './modules/shipments/routes.js';
import { pickupRoutes } from './modules/pickups/routes.js';
import { warehouseRoutes } from './modules/warehouse/routes.js';
import { tripRoutes } from './modules/trips/routes.js';
import { deliveryRoutes } from './modules/deliveries/routes.js';
import { returnRoutes } from './modules/returns/routes.js';
import { incidentRoutes } from './modules/incidents/routes.js';
import { financeRoutes } from './modules/finance/routes.js';
import { reportRoutes, publicRoutes } from './modules/reports/routes.js';

export function createApp({ extraRoutes, ai } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (req, res) => {
    await query('SELECT 1');
    res.json({ data: { status: 'ok', db: true } });
  });

  app.use('/api/auth', authRoutes);
  const drafts = aiRoutes(ai);
  app.locals.canDraftShipment = drafts.canDraftShipment;
  app.use('/api', drafts.router);
  app.use('/api', publicRoutes);
  app.use('/api', catalogRoutes, adminRoutes, shipmentRoutes, pickupRoutes, warehouseRoutes, tripRoutes, deliveryRoutes, returnRoutes, incidentRoutes, financeRoutes, reportRoutes);

  if (extraRoutes) {
    const router = express.Router();
    extraRoutes(router);
    app.use('/api', router);
  }

  app.use(notFoundRoute);
  app.use(errorHandler);
  return app;
}
