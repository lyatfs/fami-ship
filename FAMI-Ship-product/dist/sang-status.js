// Parcel transitions owned or consumed by Sang's delivery/return workflows.
// The production backend must enforce the shared StatusTransition catalog too.
const allowed = Object.freeze({
  AT_DESTINATION: ['OUT_FOR_DELIVERY', 'RETURN_APPROVED', 'LOST'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'LOST'],
  DELIVERY_FAILED: ['AT_DESTINATION', 'LOST'],
  RETURN_APPROVED: ['RETURN_IN_TRANSIT', 'AT_DESTINATION', 'LOST'],
  RETURN_IN_TRANSIT: ['AT_RETURN_FACILITY', 'LOST'],
  AT_RETURN_FACILITY: ['RETURNED', 'LOST'],
});

export function assertSangParcelTransition(previous, next) {
  if (!allowed[previous]?.includes(next)) {
    throw new Error(`Chuyển trạng thái kiện không hợp lệ: ${previous} → ${next}.`);
  }
}
