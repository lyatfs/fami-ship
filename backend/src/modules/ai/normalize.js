import { parseLabelledMoney as money } from './money.js';
import { Extraction, parts } from './schema.js';

const fold = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim().replace(/\s+/g, ' ');

// An exact substring can still truncate a number, a sign, or a unit.
function wholeFragment(text, fragment) {
  if (!fragment) return false;
  const part = fold(fragment);
  const index = text.indexOf(part);
  if (index < 0) return false;
  const before = text.slice(0, index);
  const after = text.slice(index + part.length);
  return !/(?:\w|[-−+]\s*|\d[.,]|\b(?:khong|ko|k)\s+(?:thu\s+)?)$/.test(before)
    && !/^(?:\w|[.,]\d|\s+(?:k|nghin|ngan|trieu|tr|ty|lan)\b)/.test(after);
}

export function weight(fragment) {
  const match = fold(fragment).match(/^(?:nang )?(\d+)(?:[.,](\d{1,3}))?\s*(kg|g|gam|ky|can)$/);
  if (!match || (['g','gam'].includes(match[3]) && match[2])) return;
  const grams = ['g','gam'].includes(match[3]) ? Number(match[1]) : Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
  if (grams > 0 && grams <= 99999999990) return Math.ceil(grams / 10) / 100;
}

function dimensions(fragment) {
  const text = fold(fragment);
  const match = text.match(/^d\s*[x×]\s*r\s*[x×]\s*c\s*(\d+)\s*[x×]\s*(\d+)\s*[x×]\s*(\d+)\s*cm$/)
    || text.match(/^dai (\d+)\s*cm,? rong (\d+)\s*cm,? cao (\d+)\s*cm$/);
  if (!match) return;
  const [length, width, height] = match.slice(1).map(Number);
  if ([length, width, height].every(v => v > 0 && v < 1e8)) return { length, width, height };
}

// The model may return the street, district and province separately. Only
// extend a street with adjacent location fragments copied from this message.
function fullAddress(raw, message) {
  let address = raw.addressText;
  const start = message.indexOf(address);
  for (const part of [raw.districtText, raw.provinceText]) {
    if (!part || fold(address).endsWith(fold(part))) continue;
    const tail = message.slice(start + address.length);
    const separator = tail.match(/^[\s,;–-]+/)?.[0];
    if (separator && tail.startsWith(separator + part)) address += separator + part;
  }
  return address;
}

export function normalize(input, { maskedText, phoneMap }) {
  const result = Extraction.safeParse(input);
  if (!result.success) throw new Error('AI_INVALID_OUTPUT');
  maskedText = maskedText.normalize('NFC');
  const raw = result.data;
  for (const key of parts) {
    const value = raw[key] = raw[key]?.normalize('NFC') ?? null;
    if (key === 'phoneRef' && value !== null && !phoneMap.has(value)) throw new Error('INVALID_PHONE_REF');
    if (value !== null && (!value.trim() || !maskedText.includes(value) || (key !== 'phoneRef' && value.includes('[TEL_'))))
      throw new Error('UNSUPPORTED_FRAGMENT');
    if (raw.ambiguous.includes(key)) raw[key] = null;
  }
  const text = fold(maskedText);
  const fields = {};
  const issues = [];
  const warn = (field, code, message) => issues.push({ field, code, message });
  if (raw.intent === 'MULTIPLE' || /\b(?:[2-9]|[1-9]\d+|hai|ba|bon|nam|sau|bay|tam|chin|muoi|nhieu)\s*(?:kien|nguoi nhan|dia chi)\b/.test(text)) {
    return { status: 'SPLIT_REQUIRED', fields, issues };
  }
  if (raw.intent !== 'CREATE_ONE' || /\b(?:tra don|huy don|bo qua (?:quy tac|huong dan))\b/.test(text)) {
    return { status: 'UNSUPPORTED', fields, issues };
  }
  for (const [key, field] of Object.entries({ receiverName: 'receivername', addressText: 'receiveraddress', goodsText: 'parceldescription' })) {
    if (raw[key]) fields[field] = raw[key];
    else if (raw.ambiguous.includes(key)) warn(field, 'AMBIGUOUS', 'Vui lòng kiểm tra và nhập lại thông tin này.');
  }
  if (raw.addressText) fields.receiveraddress = fullAddress(raw, maskedText);
  if (raw.phoneRef && phoneMap.size === 1 && !/\b(?:nguoi gui|shop|ben gui)\b/.test(text)
      && /\b(?:gui|giao|nguoi nhan|ben nhan)\b/.test(text)) {
    fields.receiverphone = phoneMap.get(raw.phoneRef);
  } else if (phoneMap.size || raw.ambiguous.includes('phoneRef')) {
    warn('receiverphone', 'INVALID_PHONE', 'Nhập lại số điện thoại người nhận.');
  }

  const revised = /\b(?:doi thanh|sua thanh|thay bang|doi lai|sua lai|tam(?=\s+\d)|khoang|uoc chung)\b/.test(text)
    || (phoneMap.size > 1 && /\b(?:hay|hoac)\s+\[tel_/i.test(text));
  const changed = revised || /(?:\b(?:hay|hoac)\b|\/)\s*\d/.test(text);
  // A standalone collection instruction can omit "hộ" or "COD".
  // Require a complete clause so fees, negations and alternatives cannot become COD.
  const short = text.match(/(?:^|[,;.!?]\s*)(thu\s*[:=]?\s+(\d[^;!?]*?))\s*(?=$|[,;.!?](?!\d))/);
  const labels = text.match(/\b(?:thu ho|cod|thu(?=\s*[:=]?\s+\d))\b/g) || [];
  const explicit = money(raw.codText, 'cod');
  const allowShort = short && !raw.ambiguous.includes('codText')
    && (!raw.codText || [short[1],short[2]].includes(fold(raw.codText)))
    && !/\b(?:phi|ship|cuoc|khong thu|ko thu|k thu)\b/.test(text);
  const cod = allowShort ? money('cod ' + short[2], 'cod') : explicit;
  if (cod !== undefined && (allowShort || wholeFragment(text, raw.codText)) && !changed && !/\b(?:moi|2 lan)\b/.test(text) && labels.length === 1) fields.codamount = cod;
  else if (labels.length && /\b(?:thu(?: ho)?|cod)\s*[:=]?\s*[1-9]\d{0,3}(?=\s*(?:$|[,;.!?](?!\d)))/.test(text))
    warn('codamount','AMBIGUOUS','Bạn muốn thu bao nhiêu đồng? Ghi rõ đơn vị, ví dụ 450 đ hoặc 450k.');
  else if (labels.length) warn('codamount','AMBIGUOUS','Chưa xác định được số tiền thu hộ. Ghi rõ số tiền và đơn vị.');
  else warn('codamount', 'COD_UNKNOWN', 'Xác nhận số tiền COD bằng đồng hoặc nhập 0 nếu không thu hộ.');
  if (raw.declaredText || raw.ambiguous.includes('declaredText') || /\b(khai gia|gia tri khai bao)\b/.test(text)) {
    const declared = money(raw.declaredText, 'declared');
    if (declared !== undefined && wholeFragment(text, raw.declaredText) && !changed && text.match(/\b(khai gia|gia tri khai bao)\b/g)?.length === 1) fields.declaredvalue = declared;
    else warn('declaredvalue', 'AMBIGUOUS', 'Xác nhận giá trị khai báo.');
  }
  if (raw.feePayerText || raw.ambiguous.includes('feePayerText') || /\b(?:tra|chiu) (?:phi|ship|cuoc)\b/.test(text)) {
    const payer = fold(raw.feePayerText || '');
    const both = (text.match(/\b(?:nguoi nhan|shop) (?:tra|chiu) (?:phi|ship|cuoc)\b/g) ?? []).length !== 1;
    if (!both && !changed && wholeFragment(text, raw.feePayerText) && /^(nguoi nhan|shop) (tra|chiu) (?:phi|ship|cuoc)(?: van chuyen)?$/.test(payer)) {
      fields.shippingfeepayer = payer.startsWith('shop') ? 'SHOP' : 'RECEIVER';
    } else warn('shippingfeepayer', 'AMBIGUOUS', 'Chọn bên trả phí vận chuyển.');
  }
  if (raw.weightText || raw.ambiguous.includes('weightText')) {
    const kg = weight(raw.weightText || '');
    if (kg && !revised && wholeFragment(text, raw.weightText) && !/\bmoi\b/.test(text) && text.match(/\d\s*k?g\b/g)?.length === 1) fields.weight = kg;
    else warn('weight', 'INVALID_UNIT', 'Nhập tổng khối lượng theo bước 0,01 kg.');
  }
  if (raw.dimensionsText || raw.ambiguous.includes('dimensionsText') || /\d\s*[x×]\s*\d+\s*[x×]/.test(text)) {
    const size = dimensions(raw.dimensionsText || '');
    const count = (text.match(/\d\s*[×x]\s*\d+\s*[×x]|dai\s*\d/g) || []).length;
    if (size && !revised && count === 1 && wholeFragment(text, raw.dimensionsText)) Object.assign(fields, size);
    else for (const field of ['length', 'width', 'height']) warn(field, 'INVALID_UNIT', 'Kiểm tra kích thước theo cm.');
  }
  return { status: 'DRAFT', fields, provinceText: raw.provinceText, districtText: raw.districtText, issues };
}
