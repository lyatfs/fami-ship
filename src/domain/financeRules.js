export function cashBalanceRemaining(state, cod) {
  const allocated = state.cashHandovers
    .flatMap((h) => h.details)
    .filter((d) => d.codtransactioncode === cod.codtransactioncode)
    .reduce((total, d) => total + Number(d.allocatedamount), 0);
  return Number(cod.amountcollected) - allocated;
}

export function shipmentAlreadySettled(state, shipmentcode, currentSettlement) {
  return state.settlements.some(
    (settlement) =>
      settlement.settlementcode !== currentSettlement &&
      (['APPROVED', 'PAID'].includes(settlement.settlementstatus) ||
        (settlement.settlementstatus === 'DISPUTED' && settlement.approvedbyusercode)) &&
      settlement.details.some((detail) => detail.shipmentcode === shipmentcode),
  );
}

export function settlementTotals(settlement) {
  const totalcod = settlement.details.reduce((n, d) => n + Number(d.codincludedamount || 0), 0);
  const shippingfeedeductions = settlement.details.reduce(
    (n, d) => n + Number(d.shippingfeededuction || 0),
    0,
  );
  const returnfeedeductions = settlement.details.reduce(
    (n, d) => n + Number(d.returnfeededuction || 0),
    0,
  );
  const otherdeductions = settlement.details.reduce(
    (n, d) => n + Number(d.otherdeduction || 0),
    0,
  );
  const feesdeductions = shippingfeedeductions + returnfeedeductions + otherdeductions;
  return {
    totalcod,
    shippingfeedeductions,
    returnfeedeductions,
    otherdeductions,
    feesdeductions,
    amountpayable: Math.max(totalcod - feesdeductions, 0),
    shopreceivable: Math.max(feesdeductions - totalcod, 0),
  };
}
