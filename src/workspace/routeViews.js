const admin = () => import('../features/admin.jsx');

const loaders = {
  overview: () => import('../features/dashboard.jsx'),
  shipments: () => import('../features/operations/shipments.jsx'),
  pickups: () => import('../features/operations/pickups.jsx'),
  warehouse: () => import('../features/operations/warehouse.jsx'),
  inventory: () => import('../features/operations/inventory.jsx'),
  trips: () => import('../features/operations/trips.jsx'),
  deliveries: () => import('../features/operations/deliveries.jsx'),
  returns: () => import('../features/operations/returns.jsx'),
  incidents: () => import('../features/operations/incidents.jsx'),
  cod: () => import('../features/finance/cod.jsx'),
  cash: () => import('../features/finance/cash.jsx'),
  settlements: () => import('../features/finance/settlements.jsx'),
  reports: () => import('../features/finance/reports.jsx'),
  users: admin,
  permissions: admin,
  scopes: admin,
};

const pending = new Map();

export function loadRouteView(page) {
  if (!Object.hasOwn(loaders, page)) return null;
  const load = loaders[page];
  if (!pending.has(load)) {
    pending.set(
      load,
      load().then(
        ({ default: View }) => View,
        (error) => {
          pending.delete(load);
          throw error;
        },
      ),
    );
  }
  return pending.get(load);
}

export function preloadRouteView(page) {
  loadRouteView(page)?.catch(() => {
    // A real navigation will retry a failed speculative request.
  });
}
