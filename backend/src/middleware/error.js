import { randomUUID } from 'node:crypto';
import { AppError, statusName } from '../lib/errors.js';

export function notFoundRoute(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.', traceId: randomUUID() } });
}

const PG_STATUS = { '23505': [409, 'Dữ liệu bị trùng.'], '23514': [422, 'Dữ liệu không hợp lệ.'], '23503': [422, 'Dữ liệu không hợp lệ.'], '22P02': [422, 'Dữ liệu không hợp lệ.'], '23502': [422, 'Dữ liệu không hợp lệ.'], '22003': [422, 'Dữ liệu không hợp lệ.'],
  '22001': [422, 'Dữ liệu quá dài.'], '22007': [422, 'Ngày giờ không hợp lệ.'], '22008': [422, 'Ngày giờ không hợp lệ.'], '22021': [422, 'Dữ liệu không hợp lệ.'],
  '40P01': [409, 'Dữ liệu đang được cập nhật, vui lòng thử lại.'], '40001': [409, 'Dữ liệu đang được cập nhật, vui lòng thử lại.'] };

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const traceId = randomUUID();
  let status = 500;
  let message = 'Lỗi hệ thống.';
  if (err instanceof AppError) [status, message] = [err.status, err.message];
  else if (err?.type === 'entity.parse.failed') [status, message] = [422, 'Dữ liệu gửi lên không phải JSON hợp lệ.'];
  else if (err?.name === 'ZodError') [status, message] = [422, err.issues?.[0]?.message || 'Dữ liệu không hợp lệ.'];
  else if (err?.code && PG_STATUS[err.code]) [status, message] = PG_STATUS[err.code];
  if (status === 500) console.error(`[${traceId}]`, err);
  const metadata = err instanceof AppError && err.manualEntryAllowed ? {retryAt:err.retryAt ?? null,manualEntryAllowed:true} : {};
  if (metadata.retryAt) res.set('Retry-After',String(Math.max(1,Math.ceil((Date.parse(metadata.retryAt)-Date.now())/1000))));
  res.status(status).json({ error: { code: err instanceof AppError ? err.code : statusName(status), message, traceId, ...metadata } });
}
