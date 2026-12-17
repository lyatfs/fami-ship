import { canViewIn, inScopeIn } from '../../lib/snapshot.js';

const STOCK = ['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION', 'AT_RETURN_FACILITY'];

// Figures from reportsPage() in fami-ship/dist/app.js. Finance figures are null for roles without the cod page.
export function summaryReport(state, user) {
  const parcels = state.parcels.filter(p => inScopeIn(state, user, p));
  const codes = new Set(parcels.map(p => p.shipmentcode));
  const shipments = state.shipments.filter(s => codes.has(s.shipmentcode));
  const finance = canViewIn(state, user, 'cod');
  const cod = state.codTransactions.filter(c => codes.has(c.shipmentcode) && (user.role !== 'SHIPPER' || c.shipperusercode === user.usercode));
  const codCodes = new Set(cod.map(c => c.codtransactioncode));
  const cash = state.cashHandovers.filter(h => h.details.some(d => codCodes.has(d.codtransactioncode)));
  const settlements = state.settlements.filter(s => user.role !== 'SHOP' || user.shops.includes(s.shopcode));
  const seeSettlements = canViewIn(state, user, 'settlements');
  const distribution = {};
  for (const p of parcels) distribution[p.parcelstatus] = (distribution[p.parcelstatus] || 0) + 1;
  return {
    shipments: shipments.length,
    delivered: shipments.filter(s => s.shipmentstatus === 'DELIVERED').length,
    returnedParcels: parcels.filter(p => p.parcelstatus === 'RETURNED').length,
    inventoryParcels: parcels.filter(p => STOCK.includes(p.parcelstatus)).length,
    codCollected: finance ? cod.reduce((n, c) => n + Number(c.amountcollected), 0) : null,
    cashSubmitted: finance ? cash.reduce((n, h) => n + Number(h.amountsubmitted), 0) : null,
    cashConfirmedCount: finance ? cash.filter(h => h.handoverstatus === 'CONFIRMED').length : null,
    settlementCount: seeSettlements ? settlements.length : null,
    settlementApprovedCount: seeSettlements ? settlements.filter(s => s.settlementstatus === 'APPROVED').length : null,
    settlementPaidAmount: seeSettlements ? settlements.reduce((n, s) => n + Number(s.amountpaid || 0), 0) : null,
    parcelStatusDistribution: distribution,
  };
}
