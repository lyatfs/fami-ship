import { ROLE_NAMES } from '../domain/data.js';

export const role = (code) => ROLE_NAMES[code] || code;

export function createLookups(state) {
  return {
    shopName: (code) =>
      state.shops.find((row) => row.shopcode === code)?.shopname || code || '—',
    facilityName: (code) =>
      state.facilities.find((row) => row.facilitycode === code)?.facilityname || code || '—',
    userName: (code) =>
      state.users.find((row) => row.usercode === code)?.fullname || code || '—',
    parcelOf: (code) => state.parcels.find((row) => row.parcelcode === code),
    shipmentOf: (code) => state.shipments.find((row) => row.shipmentcode === code),
  };
}
