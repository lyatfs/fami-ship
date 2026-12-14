import { canView, visibleParcels, shipmentStatus } from './core.js';

// Reporting dates use Vietnam time, including records created with UTC timestamps.
export const reportDay = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.valueOf())
    ? ''
    : new Date(d.valueOf() + 7 * 3600000).toISOString().slice(0, 10);
};
export function dashboardData(state, user, filters = {}) {
  const allowed = (page) => canView(user, page, state);
  const scoped = visibleParcels(state, user);
  const scopedCodes = new Set(scoped.map((p) => p.shipmentcode));
  const base = state.shipments.filter((s) => scopedCodes.has(s.shipmentcode));
  const statuses = new Map(
    base.map((s) => [s.shipmentcode, shipmentStatus(state, s.shipmentcode)]),
  );
  const shipments = base.filter(
    (s) =>
      (!filters.from || reportDay(s.createddate) >= filters.from) &&
      (!filters.to || reportDay(s.createddate) <= filters.to) &&
      (!filters.shop || s.shopcode === filters.shop) &&
      (!filters.status || statuses.get(s.shipmentcode) === filters.status) &&
      (!filters.facility ||
        scoped.some(
          (p) =>
            p.shipmentcode === s.shipmentcode && p.currentfacilitycode === filters.facility,
        )),
  );
  const codes = new Set(shipments.map((s) => s.shipmentcode));
  const parcels = scoped.filter(
    (p) =>
      codes.has(p.shipmentcode) &&
      (!filters.facility || p.currentfacilitycode === filters.facility),
  );
  const parcelCodes = new Set(parcels.map((p) => p.parcelcode));
  const stockStates = [
    'AT_SOURCE_FACILITY',
    'AT_TRANSIT_FACILITY',
    'AT_DESTINATION',
    'AT_RETURN_FACILITY',
  ];
  const incidents = allowed('incidents')
    ? state.incidents.filter(
        (i) =>
          parcelCodes.has(i.parcelcode) && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus),
      )
    : [];
  const distribution = [...new Set(shipments.map((s) => statuses.get(s.shipmentcode)))].map(
    (status) => ({
      status,
      count: shipments.filter((s) => statuses.get(s.shipmentcode) === status).length,
    }),
  );
  const days = shipments
    .map((s) => reportDay(s.createddate))
    .filter(Boolean)
    .sort();
  const from = filters.from || days[0],
    to = filters.to || days.at(-1);
  const daily = new Map();
  for (const day of days) daily.set(day, (daily.get(day) || 0) + 1);
  const series = [];
  // Long ranges are grouped by month; no invented points or dropped records.
  const monthly = from && to && (new Date(to) - new Date(from)) / 86400000 > 31;
  if (from && to && from <= to) {
    const cursor = new Date(`${monthly ? from.slice(0, 7) + '-01' : from}T00:00:00Z`);
    const end = new Date(`${to}T00:00:00Z`);
    while (cursor <= end) {
      const key = cursor.toISOString().slice(0, monthly ? 7 : 10);
      series.push({
        day: key,
        count: monthly
          ? [...daily].filter(([d]) => d.startsWith(key)).reduce((n, [, v]) => n + v, 0)
          : daily.get(key) || 0,
      });
      if (monthly) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  const cod = allowed('cod')
    ? state.codTransactions.filter(
        (c) =>
          codes.has(c.shipmentcode) &&
          (user.role !== 'SHIPPER' || c.shipperusercode === user.usercode),
      )
    : [];
  const codCodes = new Set(cod.map((c) => c.codtransactioncode));
  const handovers = allowed('cash')
    ? state.cashHandovers.filter(
        (h) =>
          h.details.some((d) => codCodes.has(d.codtransactioncode)) &&
          (user.role !== 'SHIPPER' || h.shipperusercode === user.usercode),
      )
    : [];
  const allocated = (h) =>
    h.details
      .filter((d) => codCodes.has(d.codtransactioncode))
      .reduce((n, d) => n + Number(d.allocatedamount || 0), 0);
  const collected = cod.reduce((n, c) => n + Number(c.amountcollected || 0), 0);
  const confirmed = handovers
    .filter((h) => h.handoverstatus === 'CONFIRMED')
    .reduce((n, h) => n + allocated(h), 0);
  const pendingCash = handovers.filter((h) =>
    ['SUBMITTED', 'DISCREPANCY'].includes(h.handoverstatus),
  );
  const queue = [];
  const add = (page, id, title, detail, status, time = '') => {
    if (allowed(page)) queue.push({ page, id, title, detail, status, time });
  };
  incidents.forEach((i) =>
    add(
      'incidents',
      i.incidentcode,
      i.blocksflow ? 'Sự cố chặn luồng' : 'Sự cố chưa đóng',
      i.parcelcode,
      i.incidentstatus,
      i.reportedat,
    ),
  );
  state.returns
    .filter(
      (r) =>
        parcelCodes.has(r.parcelcode) &&
        ['REQUESTED', 'APPROVED', 'AT_RETURN_FACILITY'].includes(r.returnstatus),
    )
    .forEach((r) =>
      add(
        'returns',
        r.returnrequestcode,
        r.returnstatus === 'REQUESTED' ? 'Yêu cầu hoàn chờ duyệt' : 'Hàng hoàn cần xử lý',
        r.parcelcode,
        r.returnstatus,
        r.createdat,
      ),
    );
  state.deliveryTasks
    .filter(
      (t) =>
        parcelCodes.has(t.parcelcode) &&
        ['ASSIGNED', 'IN_PROGRESS'].includes(t.taskstatus) &&
        (user.role !== 'SHIPPER' || t.shipperusercode === user.usercode),
    )
    .forEach((t) =>
      add(
        'deliveries',
        t.deliverytaskcode,
        'Nhiệm vụ giao đang mở',
        t.parcelcode,
        t.taskstatus,
        t.assigneddate,
      ),
    );
  state.pickupTasks
    .filter(
      (t) =>
        codes.has(t.shipmentcode) &&
        t.parcelcodes.some((c) => parcelCodes.has(c)) &&
        (['ASSIGNED', 'IN_PROGRESS'].includes(t.taskstatus) ||
          (t.taskstatus === 'PICKED_UP' && t.handoverstatus === 'PENDING')) &&
        (user.role !== 'PICKUP' || t.assignedusercode === user.usercode),
    )
    .forEach((t) =>
      add(
        'pickups',
        t.pickuptaskcode,
        t.taskstatus === 'PICKED_UP' ? 'Lấy hàng chờ bàn giao' : 'Nhiệm vụ lấy đang mở',
        t.shipmentcode,
        t.taskstatus,
        t.scheduledpickuptime,
      ),
    );
  state.receipts
    .filter(
      (r) =>
        parcelCodes.has(r.parcelcode) &&
        r.reconciliationresult !== 'MATCHED' &&
        !r.resolvedat &&
        !r.resolution,
    )
    .forEach((r) =>
      add(
        'warehouse',
        r.warehousereceiptcode,
        'Sai lệch tiếp nhận',
        r.parcelcode,
        r.reconciliationresult,
        r.receivedat,
      ),
    );
  pendingCash.forEach((h) =>
    add(
      'cash',
      h.cashhandovercode,
      'Khoản nộp chờ xác nhận',
      'COD của các vận đơn đang lọc',
      h.handoverstatus,
      h.submittedat,
    ),
  );
  state.settlements
    .filter(
      (s) =>
        s.details.some((d) => codes.has(d.shipmentcode)) &&
        ['DRAFT', 'APPROVED', 'DISPUTED'].includes(s.settlementstatus) &&
        (user.role !== 'SHOP' || user.shops.includes(s.shopcode)),
    )
    .forEach((s) =>
      add(
        'settlements',
        s.settlementcode,
        'Đợt đối soát đang mở',
        s.shopcode,
        s.settlementstatus,
      ),
    );
  if (['DISPATCH', 'MANAGER', 'SHOP'].includes(user.role))
    parcels
      .filter((p) => ['CREATED', 'DELIVERY_FAILED'].includes(p.parcelstatus))
      .forEach((p) =>
        add(
          'shipments',
          p.shipmentcode,
          p.parcelstatus === 'CREATED' ? 'Vận đơn chờ lấy hàng' : 'Kiện giao chưa thành công',
          p.parcelcode,
          p.parcelstatus,
        ),
      );
  const facilities = state.facilities.filter((f) =>
    scoped.some((p) => p.currentfacilitycode === f.facilitycode),
  );
  const stocks = facilities.map((f) => ({
    ...f,
    count: parcels.filter(
      (p) => p.currentfacilitycode === f.facilitycode && stockStates.includes(p.parcelstatus),
    ).length,
  }));
  return {
    shipments,
    parcels,
    statuses,
    series,
    monthly,
    distribution,
    queue,
    stocks,
    incidents,
    choices: {
      shops: state.shops.filter((s) => base.some((b) => b.shopcode === s.shopcode)),
      facilities,
      statuses: [...new Set(statuses.values())],
    },
    metrics: {
      total: shipments.length,
      delivered: shipments.filter((s) => statuses.get(s.shipmentcode) === 'DELIVERED').length,
      stock: parcels.filter((p) => stockStates.includes(p.parcelstatus)).length,
      failed: parcels.filter((p) => p.parcelstatus === 'DELIVERY_FAILED').length,
    },
    finance: allowed('cod')
      ? {
          collected,
          confirmed: allowed('cash') ? confirmed : null,
          pending: allowed('cash') ? pendingCash.reduce((n, h) => n + allocated(h), 0) : null,
          unconfirmed: allowed('cash') ? Math.max(0, collected - confirmed) : null,
        }
      : null,
    activity: state.tracking
      .filter((e) => parcelCodes.has(e.parcelcode))
      .sort((a, b) => new Date(b.occurredat) - new Date(a.occurredat))
      .slice(0, 6),
  };
}
