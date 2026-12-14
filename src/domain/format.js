export const LABELS = {
  CREATED: 'Mới tạo',
  PICKUP_ASSIGNED: 'Đã phân công lấy',
  PICKED_UP: 'Đã lấy hàng',
  AT_SOURCE_FACILITY: 'Đã nhập kho nguồn',
  IN_TRANSIT: 'Đang vận chuyển',
  AT_TRANSIT_FACILITY: 'Đã đến kho trung chuyển',
  AT_DESTINATION: 'Đã đến kho đích',
  OUT_FOR_DELIVERY: 'Đang giao',
  DELIVERY_FAILED: 'Giao không thành công',
  DELIVERED: 'Đã giao thành công',
  RETURN_APPROVED: 'Đã duyệt hoàn',
  RETURN_IN_TRANSIT: 'Đang vận chuyển hoàn',
  AT_RETURN_FACILITY: 'Đã đến kho nhận hoàn',
  RETURNED: 'Đã hoàn hàng',
  CANCELLED: 'Đã hủy',
  LOST: 'Thất lạc',
  IN_PROGRESS: 'Đang xử lý',
  PARTIALLY_DELIVERED: 'Giao một phần',
  PARTIALLY_RETURNED: 'Hoàn một phần',
  COMPLETED_MIXED: 'Hoàn tất hỗn hợp',
  ASSIGNED: 'Đã phân công',
  FAILED: 'Thất bại',
  PLANNED: 'Đã lập',
  READY: 'Sẵn sàng',
  DEPARTED: 'Đã xuất phát',
  ARRIVED: 'Đã đến',
  LOADED: 'Đã xếp',
  UNLOADED: 'Đã dỡ',
  REMOVED: 'Đã bỏ',
  MATCHED: 'Khớp',
  MISSING: 'Thiếu',
  EXTRA: 'Thừa',
  WRONG_CODE: 'Sai mã',
  WRONG_FACILITY: 'Sai kho',
  DAMAGED: 'Hư hỏng',
  PENDING_REVIEW: 'Chờ xử lý',
  REQUESTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  COMPLETED: 'Hoàn tất',
  OPEN: 'Mới báo',
  RESOLVED: 'Đã xử lý',
  CLOSED: 'Đã đóng',
  PENDING: 'Chờ xử lý',
  COLLECTED: 'Đã thu',
  PARTIALLY_COLLECTED: 'Thu thiếu',
  NOT_COLLECTED: 'Chưa thu',
  SUBMITTED: 'Đã nộp',
  CONFIRMED: 'Đã xác nhận',
  DISCREPANCY: 'Chênh lệch',
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ phê duyệt',
  PAID: 'Đã thanh toán',
  DISPUTED: 'Tranh chấp',
  ACTIVE: 'Hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  HANDED_OVER: 'Đã bàn giao',
  SHOP: 'Shop trả',
  RECEIVER: 'Người nhận trả',
  SUCCESS: 'Thành công',
  NORMAL: 'Bình thường',
};

export function now() {
  return new Date().toISOString();
}

export function money(value) {
  return value == null ? 'Chưa chốt' : `${Number(value).toLocaleString('vi-VN')} ₫`;
}

export function date(value) {
  return value
    ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
    : '—';
}

export function label(value) {
  return LABELS[value] || value || '—';
}

export function currentSettlementPeriod() {
  return new Intl.DateTimeFormat('en-GB', {
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}
