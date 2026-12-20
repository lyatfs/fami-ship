import { FACILITY_DEFAULTS, ROUTE_DEFAULTS, SERVICE_AREAS } from './seed-warehouse.js';

// Add missing reference data to version 2 stores without replacing user changes.
export function initializeWarehouseState(state) {
  if (!Array.isArray(state.serviceAreas)) state.serviceAreas = structuredClone(SERVICE_AREAS);
  for (const row of state.facilities) {
    for (const [key, value] of Object.entries(FACILITY_DEFAULTS[row.facilitycode] || {})) if (row[key] === undefined) row[key] = value;
  }
  for (const row of state.routes) {
    for (const [key, value] of Object.entries(ROUTE_DEFAULTS[row.routecode] || {})) if (row[key] === undefined) row[key] = key === 'estimatedtraveltime' ? value * 60 : value;
  }
  return state;
}
