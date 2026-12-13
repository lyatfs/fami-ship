export const pageSize = 10;
export const allRows = { id: '', title: 'Tất cả', match: () => true };
const shipmentGroups = [
  ['pickup', 'Chờ lấy hàng', ['CREATED', 'PICKUP_ASSIGNED']],
  [
    'moving',
    'Đang vận chuyển',
    [
      'PICKED_UP',
      'AT_SOURCE_FACILITY',
      'AT_TRANSIT_FACILITY',
      'IN_TRANSIT',
      'AT_DESTINATION',
      'OUT_FOR_DELIVERY',
    ],
  ],
  ['retry', 'Giao chưa thành công', ['DELIVERY_FAILED']],
  ['done', 'Đã giao', null],
  [
    'return',
    'Hoàn hàng',
    ['RETURN_APPROVED', 'RETURN_IN_TRANSIT', 'AT_RETURN_FACILITY', 'RETURNED'],
  ],
];

export function getViews(page, statuses, readStatus, parcels) {
  if (page !== 'shipments') {
    return [
      allRows,
      ...statuses.slice(0, 5).map(([id, title]) => ({
        id,
        title,
        match: (row) => readStatus(row) === id,
      })),
    ];
  }

  const parcelStatuses = new Map();
  for (const parcel of parcels) {
    const statuses = parcelStatuses.get(parcel.shipmentcode) ?? new Set();
    statuses.add(parcel.parcelstatus);
    parcelStatuses.set(parcel.shipmentcode, statuses);
  }

  return [
    allRows,
    ...shipmentGroups.map(([id, title, codes]) => ({
      id,
      title,
      match(row) {
        if (!codes) return readStatus(row) === 'DELIVERED';
        const statuses = parcelStatuses.get(row.shipmentcode);
        return statuses ? codes.some((code) => statuses.has(code)) : false;
      },
    })),
  ];
}

const columnTypes = [
  [/amount|fee|deduction|weight|^totalcod$|^count$|^length$|^width$|^height$/i, 'cell-number'],
  [/^actions?$/, 'cell-actions'],
  [/date|time|at$|departure|arrival/i, 'cell-date'],
  [/status|condition|result$/, 'cell-status'],
  [/^(?!.*(?:facility|user|shop)code$).*code$/, 'cell-code'],
];

export function columnClass(key) {
  return columnTypes.find(([pattern]) => pattern.test(key))?.[1] ?? 'cell-text';
}

export function filterRows(rows, view, ui, { status, search, dateValue }) {
  const keyword = ui.query.toLocaleLowerCase('vi');
  const filtered = rows.filter((row) => {
    if (!view.match(row)) return false;
    if (keyword && !String(search(row)).toLocaleLowerCase('vi').includes(keyword)) return false;
    if (ui.status && status(row) !== ui.status) return false;
    const date = String(dateValue(row)).slice(0, 10);
    return (!ui.from || date >= ui.from) && (!ui.to || date <= ui.to);
  });

  if (!ui.sort) return filtered;

  function sortValue(row) {
    const fallback = ui.sort.endsWith('status') ? status(row) : '';
    return String(row[ui.sort] ?? fallback);
  }

  const compare = new Intl.Collator('vi', { numeric: true }).compare;
  return filtered.sort((a, b) => compare(sortValue(a), sortValue(b)) * ui.dir);
}
