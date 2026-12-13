export function shipmentStatus(state, shipmentcode) {
  const statuses = state.parcels
    .filter((p) => p.shipmentcode === shipmentcode)
    .map((p) => p.parcelstatus);
  if (!statuses.length) return 'CREATED';
  if (statuses.every((x) => x === 'DELIVERED')) return 'DELIVERED';
  if (statuses.every((x) => x === 'RETURNED')) return 'RETURNED';
  if (statuses.every((x) => x === 'CANCELLED')) return 'CANCELLED';
  if (statuses.every((x) => x === 'LOST')) return 'LOST';
  if (statuses.every((x) => ['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'].includes(x)))
    return 'COMPLETED_MIXED';
  if (statuses.some((x) => x === 'DELIVERED')) return 'PARTIALLY_DELIVERED';
  if (statuses.some((x) => x === 'RETURNED')) return 'PARTIALLY_RETURNED';
  if (statuses.every((x) => x === 'CREATED')) return 'CREATED';
  return 'IN_PROGRESS';
}
