import { parsePhoneNumber } from 'awesome-phonenumber';

export const COD_MAX = 99_999_999;

export function nationalPhone(input) {
  if (typeof input !== 'string' || !/^(?:0|\+84)[\d ().-]+$/.test(input.trim())) return;
  const number = parsePhoneNumber(input.trim(), {regionCode: 'VN'});
  if (number.valid && number.regionCode === 'VN' && ['fixed-line','mobile','fixed-line-or-mobile'].includes(number.type))
    return '0' + number.number.e164.slice(3);
}
