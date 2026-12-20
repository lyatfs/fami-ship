import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { findNumbers } from 'awesome-phonenumber';

export function maskPhones(input) {
  const text = z.string().trim().min(1).max(1000).parse(input);
  if (/\[TEL_/iu.test(text)) throw new Error('INVALID_PHONE_REF');
  const phoneMap = new Map();
  const hits = findNumbers(text, { defaultRegionCode: 'VN' });
  let maskedText = '';
  let cursor = 0;
  for (const { start, end, phoneNumber } of hits) {
    const phone = phoneNumber.number?.national?.replace(/\D/g, '');
    if (!phoneNumber.valid || phoneNumber.regionCode !== 'VN' || !/^0\d{9}$/.test(phone ?? '')) {
      throw new Error('CHECK_PHONE_MANUALLY');
    }
    const ref = '[TEL_' + randomUUID() + ']';
    maskedText += text.slice(cursor, start) + ref;
    phoneMap.set(ref, phone);
    cursor = end;
  }
  maskedText += text.slice(cursor);
  const remainder = maskedText.replace(/\[TEL_[a-f0-9-]+\]/gi, '');
  if (/(?:\+84|\b0)(?:[\s().-]*\d){5,}|\d{9,}/u.test(remainder)) {
    throw new Error('CHECK_PHONE_MANUALLY');
  }
  return { maskedText, phoneMap };
}
