export { default as ROLE_NAMES } from './fixtures/role-names.json' with { type: 'json' };

const sampleKeys = {
  shipments: 'shipmentcode',
  parcels: 'parcelcode',
  tracking: 'trackingeventcode',
  pickupTasks: 'pickuptaskcode',
  deliveryTasks: 'deliverytaskcode',
  deliveryAttempts: 'deliveryattemptcode',
  receipts: 'warehousereceiptcode',
  trips: 'tripcode',
  returns: 'returnrequestcode',
  returnHandovers: 'returnhandovercode',
  incidents: 'incidentcode',
  codTransactions: 'codtransactioncode',
  cashHandovers: 'cashhandovercode',
  settlements: 'settlementcode',
};

export function extendSampleData(state, demo) {
  if (state.sampleDatasetVersion >= demo.sampleDatasetVersion) return state;

  const next = { ...state, sampleDatasetVersion: demo.sampleDatasetVersion };
  for (const [collection, key] of Object.entries(sampleKeys)) {
    const rows = state[collection] ?? [];
    const existing = new Set(rows.map((row) => row[key]));
    const additions = demo[collection].filter(
      (row) => row.sampleBatch && !existing.has(row[key]),
    );
    next[collection] = [...rows, ...structuredClone(additions)];
  }
  return next;
}

export async function fetchSampleData(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Không tải được tệp dữ liệu mẫu.');
  const data = await response.json();
  if (
    data.version !== 2 ||
    typeof data.demoPassword !== 'string' ||
    !Array.isArray(data.users) ||
    Object.keys(sampleKeys).some((collection) => !Array.isArray(data[collection]))
  ) {
    throw new Error('Tệp dữ liệu mẫu sai cấu trúc.');
  }
  return data;
}
