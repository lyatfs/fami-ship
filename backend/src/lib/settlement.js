// Same formula as settlementTotals() in fami-ship/dist/core.js.
export function settlementTotals(details) {
  const sum = key => details.reduce((n, d) => n + Number(d[key] || 0), 0);
  const totalcod = sum('codincludedamount');
  const shippingfeedeductions = sum('shippingfeededuction');
  const returnfeedeductions = sum('returnfeededuction');
  const otherdeductions = sum('otherdeduction');
  const feesdeductions = shippingfeedeductions + returnfeedeductions + otherdeductions;
  return { totalcod, shippingfeedeductions, returnfeedeductions, otherdeductions, feesdeductions,
    amountpayable: Math.max(totalcod - feesdeductions, 0), shopreceivable: Math.max(feesdeductions - totalcod, 0) };
}

export const includedAmount = d =>
  Number(d.codincludedamount || 0) - Number(d.shippingfeededuction || 0) - Number(d.returnfeededuction || 0) - Number(d.otherdeduction || 0);
