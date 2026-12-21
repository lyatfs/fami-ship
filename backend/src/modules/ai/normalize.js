import { parseLabelledMoney as money } from './money.js';
import { Extraction } from './schema.js';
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


function weight(fragment) {
  const match = fold(fragment).match(/^(?:nang )?(\d+)(?:[.,](\d{1,3}))?\s*(kg|g)$/);
  if (!match || (match[3] === 'g' && match[2])) return;
  const grams = match[3] === 'g' ? Number(match[1]) : Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
  if (grams > 0 && grams <= 99999999990 && grams % 10 === 0) return grams / 1000;
}

function dimensions(fragment) {
  const text = fold(fragment);
  const match = text.match(/^d\s*[x×]\s*r\s*[x×]\s*c\s*(\d+)\s*[x×]\s*(\d+)\s*[x×]\s*(\d+)\s*cm$/)
    || text.match(/^dai (\d+)\s*cm,? rong (\d+)\s*cm,? cao (\d+)\s*cm$/);
  if (!match) return;
  const [length, width, height] = match.slice(1).map(Number);
  if ([length, width, height].every(v => v > 0 && v < 1e8)) return { length, width, height };
}

export function normalize(input, { text: originalText, maskedText, phoneMap }) {
  const raw = Extraction.parse(input);
  for (const [key,value] of Object.entries(raw)) {
    if (key === 'intent' || key === 'ambiguous' || value === null) continue;
    if (key === 'phoneRef' && !phoneMap.has(value)) throw new Error('INVALID_PHONE_REF');
    if (!value.trim() || !maskedText.includes(value) || (key !== 'phoneRef' && value.includes('[TEL_'))) throw new Error('UNSUPPORTED_FRAGMENT');
    if (raw.ambiguous.includes(key)) raw[key] = null;
  }
  const text = fold(originalText ?? maskedText);
  const fields = {};
  const issues = [];
  const warn = (field, code, message) => issues.push({ field, code, message });
  if (raw.intent === 'MULTIPLE' || /\b(?:[2-9]|\d{2,}|hai|ba|bon|nam|sau|bay|tam|chin|muoi|nhieu) (?:kien|nguoi nhan|dia chi)\b/.test(text)) {
    return { status: 'SPLIT_REQUIRED', fields, issues };
  }
  if (raw.intent !== 'CREATE_ONE' || /\b(?:tra don|huy don|bo qua (?:quy tac|huong dan))\b/.test(text)) {
    return { status: 'UNSUPPORTED', fields, issues };
  }
  if (raw.receiverName) fields.receivername = raw.receiverName;
  if (raw.addressText) fields.receiveraddress = raw.addressText;
  if (raw.goodsText) fields.parceldescription = raw.goodsText;
  if (raw.phoneRef && phoneMap.size === 1 && !/\b(?:nguoi gui|shop|ben gui)\b/.test(text)
      && /\b(?:gui|giao|nguoi nhan|ben nhan)\b/.test(text)) {
    fields.receiverphone = phoneMap.get(raw.phoneRef);
  } else if (phoneMap.size || raw.ambiguous.includes('phoneRef')) {
    warn('receiverphone', 'INVALID_PHONE', 'Nhập lại số điện thoại người nhận.');
  }

  const changed = /\b(?:doi thanh|sua thanh|thay bang|doi lai|sua lai|tam|khoang|uoc chung)\b|(?:\b(?:hay|hoac)\b|\/)\s*\d/.test(text);
  // A standalone collection instruction can omit "hộ" or "COD".
  // Require a complete clause so fees, negations and alternatives cannot become COD.
  const short = text.match(/(?:^|[,;.!?]\s*)(thu\s*[:=]?\s+(\d[^;!?]*?))\s*(?=$|[,;.!?](?!\d))/);
  const labels = text.match(/\b(?:thu ho|cod|thu(?=\s*[:=]?\s+\d))\b/g) || [];
  const explicit = money(raw.codText, 'cod');
  const allowShort = short && !raw.ambiguous.includes('codText')
    && (!raw.codText || [short[1],short[2]].includes(fold(raw.codText)))
    && !/\b(?:phi|ship|cuoc|khong thu|ko thu|k thu)\b/.test(text);
  const cod = allowShort ? money('cod ' + short[2], 'cod') : explicit;
  if (cod !== undefined && (allowShort || wholeFragment(text, raw.codText)) && !changed && labels.length === 1) fields.codamount = cod;
  else warn('codamount', 'COD_UNKNOWN', 'Xác nhận số đồng thu hộ hoặc chọn Không thu hộ.');
  if (raw.declaredText || raw.ambiguous.includes('declaredText') || /\b(khai gia|gia tri khai bao)\b/.test(text)) {
    const declared = money(raw.declaredText, 'declared');
    if (declared !== undefined && wholeFragment(text, raw.declaredText) && !changed && text.match(/\b(khai gia|gia tri khai bao)\b/g)?.length === 1) fields.declaredvalue = declared;
    else warn('declaredvalue', 'AMBIGUOUS', 'Xác nhận giá trị khai báo.');
  }
  if (raw.feePayerText || raw.ambiguous.includes('feePayerText')) {
    if (/^nguoi nhan (?:tra|chiu) phi(?: van chuyen)?$/.test(fold(raw.feePayerText || '')) && !changed && !/shop (tra|chiu) phi/.test(text)) {
      fields.shippingfeepayer = 'RECEIVER';
    } else if (/^shop (?:tra|chiu) phi(?: van chuyen)?$/.test(fold(raw.feePayerText || '')) && !changed && !/nguoi nhan (tra|chiu) phi/.test(text)) {
      fields.shippingfeepayer = 'SHOP';
    } else warn('shippingfeepayer', 'AMBIGUOUS', 'Chọn bên trả phí vận chuyển.');
  }
  if (raw.weightText || raw.ambiguous.includes('weightText')) {
    const kg = weight(raw.weightText || '');
    if (kg && !changed && wholeFragment(text, raw.weightText) && !/\bmoi\b/.test(text) && text.match(/\d\s*k?g\b/g)?.length === 1) fields.weight = kg;
    else warn('weight', 'INVALID_UNIT', 'Nhập tổng khối lượng theo bước 0,01 kg.');
  }
  if (raw.dimensionsText || raw.ambiguous.includes('dimensionsText')) {
    const size = dimensions(raw.dimensionsText || '');
    if (size && wholeFragment(text, raw.dimensionsText) && !changed && (text.match(/d\s*[x×]\s*r\s*[x×]\s*c|dai\s*\d/g) || []).length === 1) Object.assign(fields, size);
    else for (const field of ['length', 'width', 'height']) warn(field, 'INVALID_UNIT', 'Kiểm tra kích thước theo cm.');
  }
  return { status: 'DRAFT', fields, provinceText: raw.provinceText, districtText: raw.districtText, issues };
}
