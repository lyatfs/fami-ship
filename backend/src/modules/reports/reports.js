import { parcelScope } from '../../lib/scope.js';
import { viewablePages } from '../../lib/access.js';
import { invalid } from '../../lib/errors.js';

export const stockStates = "('AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','AT_DESTINATION','AT_RETURN_FACILITY')";

// All counts and financial aggregates share the same scoped set of parcels.
// Only compact aggregates, choices and the work queue leave PostgreSQL.
export async function reportScope(db, user, filters) {
  const { sql, params } = parcelScope(user);
  const pages = await viewablePages(db, user);
  const bind = v => '$' + params.push(v);
  const where = [];
  for (const field of ['from','to']) {
    const day = filters[field];
    if (day && (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day))
      throw invalid('Ngày báo cáo không hợp lệ.');
  }
  if (filters.from && filters.to && filters.from > filters.to) throw invalid('Khoảng ngày không hợp lệ.');
  if (filters.from) where.push(`s.createddate >= (${bind(filters.from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (filters.to) where.push(`s.createddate < ((${bind(filters.to)}::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
  if (filters.status) where.push('s.shipmentstatus=' + bind(filters.status));
  if (filters.shop) where.push('s.shopcode=' + bind(filters.shop));
  if (filters.facility) where.push('p.currentfacilitycode=' + bind(filters.facility));
  const shipper = user.role === 'SHIPPER' ? ' AND c.shipperusercode=' + bind(user.usercode) : '';
  const cte = `WITH scope AS (
    SELECT p.parcelcode,p.shipmentcode,p.parcelstatus,p.currentfacilitycode FROM parcels p WHERE ${sql}
  ), selected AS (
    SELECT p.* FROM scope p JOIN shipments s USING (shipmentcode) WHERE ${where.join(' AND ') || 'TRUE'}
  ), orders AS (
    SELECT s.shipmentcode,s.shopcode,s.shipmentstatus,s.createddate,s.deliveredat,s.deliverydueat
    FROM shipments s WHERE s.shipmentcode IN (SELECT shipmentcode FROM selected)
  ), cod AS (
    SELECT c.codtransactioncode,c.amountcollected FROM cod_transactions c JOIN orders USING (shipmentcode)
    WHERE ${pages.includes('cod')}${shipper}
  ), cash AS (
    SELECT h.cashhandovercode,h.handoverstatus,h.amountsubmitted,h.submittedat,sum(d.allocatedamount) allocated
    FROM cash_handovers h JOIN cash_handover_details d USING (cashhandovercode) JOIN cod USING (codtransactioncode)
    WHERE ${pages.includes('cash')} GROUP BY h.cashhandovercode
  ), batches AS (
    SELECT st.settlementcode,st.shopcode,st.settlementstatus,st.amountpaid FROM settlements st
    WHERE ${pages.includes('settlements')} AND EXISTS (SELECT 1 FROM settlement_details d JOIN orders o USING (shipmentcode)
      WHERE d.settlementcode=st.settlementcode AND o.shopcode=st.shopcode)
  )`;
  return { cte, params, pages, bind };
}

export const metrics = `(SELECT json_build_object(
  'total',count(*), 'delivered',count(*) FILTER (WHERE shipmentstatus='DELIVERED'),
  'parcels',(SELECT count(*) FROM selected),
  'stock',(SELECT count(*) FROM selected WHERE parcelstatus IN ${stockStates}),
  'failed',(SELECT count(*) FROM selected WHERE parcelstatus='DELIVERY_FAILED'),
  'returned',(SELECT count(*) FROM selected WHERE parcelstatus='RETURNED'),
  'completed',count(*) FILTER (WHERE shipmentstatus IN ('DELIVERED','LOST','RETURNED','COMPLETED_MIXED')),
  'slaEligible',count(*) FILTER (WHERE shipmentstatus='DELIVERED' AND deliverydueat IS NOT NULL AND deliveredat IS NOT NULL),
  'onTime',count(*) FILTER (WHERE shipmentstatus='DELIVERED' AND deliveredat <= deliverydueat),
  'overdue',count(*) FILTER (WHERE deliverydueat < now() AND shipmentstatus NOT IN ('DELIVERED','RETURNED','CANCELLED','LOST','COMPLETED_MIXED'))
) FROM orders) AS metrics`;

export function kpi(m) {
  const rate = (n,d) => d ? Math.round(n * 10000 / d) / 100 : null;
  return { ...m, deliveryRate: rate(m.delivered, m.completed), onTimeRate: rate(m.onTime, m.slaEligible) };
}

export async function summaryReport(db, user, filters) {
  const { cte, params, pages } = await reportScope(db,user,filters);
  const { rows: [r] } = await db.query(`${cte}
    SELECT ${metrics},
      (SELECT coalesce(sum(amountcollected),0) FROM cod) collected,
      (SELECT coalesce(sum(amountsubmitted),0) FROM cash) submitted,
      (SELECT count(*) FROM cash WHERE handoverstatus='CONFIRMED') confirmed,
      (SELECT count(*) FROM batches) batches,
      (SELECT count(*) FROM batches WHERE settlementstatus='APPROVED') approved,
      (SELECT coalesce(sum(amountpaid),0) FROM batches) paid,
      (SELECT json_object_agg(parcelstatus,n) FROM (SELECT parcelstatus,count(*) n FROM selected GROUP BY parcelstatus) counts) distribution`, params);
  const visible = (page, value) => pages.includes(page) ? value : null;
  return { shipments:r.metrics.total, delivered:r.metrics.delivered, inventoryParcels:r.metrics.stock,
    returnedParcels:r.metrics.returned, parcelStatusDistribution:r.distribution || {}, kpi:kpi(r.metrics),
    codCollected:visible('cod',r.collected), cashSubmitted:visible('cash',r.submitted), cashConfirmedCount:visible('cash',r.confirmed),
    settlementCount:visible('settlements',r.batches), settlementApprovedCount:visible('settlements',r.approved),
    settlementPaidAmount:visible('settlements',r.paid) };
}
