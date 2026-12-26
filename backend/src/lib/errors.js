const NAMES = { 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE', 422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS', 500: 'INTERNAL_ERROR', 502: 'BAD_GATEWAY', 503: 'SERVICE_UNAVAILABLE', 504: 'GATEWAY_TIMEOUT' };

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.code = NAMES[status] || 'ERROR';
  }
}

export const statusName = status => NAMES[status] || 'ERROR';
export const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này.') => new AppError(403, msg);
export const notFound = (msg = 'Bản ghi không tồn tại hoặc ngoài phạm vi.') => new AppError(404, msg);
export const conflict = msg => new AppError(409, msg);
export const invalid = msg => new AppError(422, msg);
export const unauthorized = (msg = 'Phiên đăng nhập không hợp lệ.') => new AppError(401, msg);
