import { query } from '../../db.js';
import { securedRouter, requirePage } from '../../middleware/auth.js';
import { action } from '../../lib/action.js';
import { parseListQuery } from '../../lib/list.js';
import { listTrips, getTrip, createTrip, addTripParcel, tripReady, tripLoad, tripUnload, removeTripParcel, cancelTrip, tripDepart, tripArrive, tripReceive } from './service.js';

const db = { query };
export const tripRoutes = securedRouter();

tripRoutes.get('/trips', requirePage('trips'), async (req, res) => {
  res.json(await listTrips(db, req.user, parseListQuery(req.query)));
});
tripRoutes.get('/trips/:code', requirePage('trips'), async (req, res) => {
  res.json({ data: await getTrip(db, req.user, req.params.code) });
});
tripRoutes.post('/trips', action('createTrip', createTrip));
tripRoutes.post('/trips/:code/parcels', action('addTripParcel', addTripParcel));
tripRoutes.post('/trips/:code/ready', action('tripReady', tripReady));
tripRoutes.post('/trips/:code/load', action('tripLoad', tripLoad));
tripRoutes.post('/trips/:code/unload', action('tripUnload', tripUnload));
tripRoutes.post('/trips/:code/remove-parcel', action('removeTripParcel', removeTripParcel));
tripRoutes.post('/trips/:code/cancel', action('cancelTrip', cancelTrip));
tripRoutes.post('/trips/:code/depart', action('tripDepart', tripDepart));
tripRoutes.post('/trips/:code/arrive', action('tripArrive', tripArrive));
tripRoutes.post('/trips/:code/receive', action('tripReceive', tripReceive));
