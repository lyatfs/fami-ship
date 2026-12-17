import { invalid } from './errors.js';

export function requirePassword(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') < 12 || Buffer.byteLength(value, 'utf8') > 72) {
    throw invalid('Mật khẩu phải dài từ 12 đến 72 byte.');
  }
  return value;
}
