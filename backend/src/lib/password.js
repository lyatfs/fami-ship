import { invalid } from './errors.js';

export function requirePassword(value) {
  if (typeof value !== 'string' || Array.from(value).length < 12 || Buffer.byteLength(value, 'utf8') > 72) {
    throw invalid('Mật khẩu cần ít nhất 12 ký tự và không quá 72 byte UTF-8.');
  }
  return value;
}
