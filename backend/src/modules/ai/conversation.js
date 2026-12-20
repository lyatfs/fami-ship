import { z } from 'zod';
import { activeAreas, addressArea } from '../shipments/areas.js';

const text = z.string().trim().min(1).max(1000);
export const contextSchema = z.strictObject({
  receivername: text, receiverphone: z.string().regex(/^0\d{9}$/),
  receiveraddress: text, parceldescription: text,
  weight: z.number().min(0.01).max(99999999.99).multipleOf(0.01),
  codamount: z.int().nonnegative().max(99999999),
}).partial();

const questions = {
  receivername: 'Người nhận tên gì?',
  receiverphone: 'Số điện thoại người nhận là gì? Nhập 10 chữ số bắt đầu bằng 0.',
  receiveraddress: 'Địa chỉ giao hàng ở đâu? Bạn ghi cả quận/huyện và tỉnh/thành nhé.',
  parceldescription: 'Bạn gửi hàng gì?',
  weight: 'Kiện hàng nặng bao nhiêu? Ví dụ 500 g hoặc 1,2 kg.',
  codamount: 'Cần thu hộ bao nhiêu tiền? Nhập 0 nếu không thu hộ.',
};
const keys = Object.keys(questions);
const cleaned = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

function parseAmount(value) {
  const input = cleaned(value);
  if (/^khong( thu ho| cod)?$/.test(input)) return 0;
  const s = input.replace(/^(?:thu ho|cod)\s*[:=]?\s*/, '').replace(/\s+(?:thu ho|cod)$/, '').replace(/\s*(?:vnd|dong|d)$/, '');
  const million = s.match(/^(\d+)\s*(?:trieu|tr)\s*(\d{0,3})$/);
  if (million) return Number(million[1]) * 1000000 + Number(million[2].padEnd(3, '0')) * 1000;
  const amount = s.match(/^(\d+|\d{1,3}(?:\.\d{3})+)\s*(k|nghin|ngan)?$/);
  if (amount) {
    const number = Number(amount[1].replaceAll('.', ''));
    if (number > 0 && number < 1000 && !amount[2] && !/(?:d|dong|vnd)$/.test(input)) return;
    return number * (amount[2] ? 1000 : 1);
  }
}

function parseWeight(value) {
  const match = cleaned(value).match(/^(?:nang\s*)?(\d+(?:[.,]\d{1,2})?)\s*(kg|g|gam|ky|can)$/);
  if (match) return Number(match[1].replace(',', '.')) / (['g', 'gam'].includes(match[2]) ? 1000 : 1);
}

function phone(value) {
  const s = value.replace(/^(?:sđt|số điện thoại)\s*:?\s*/iu, '').replace(/[ .-]/g, '').replace(/^\+84/, '0');
  return /^0\d{9}$/.test(s) ? s : undefined;
}

function add(fields, key, value) {
  if (value !== undefined && contextSchema.shape[key].safeParse(value).success) fields[key] = value;
}

// Local demo only. Accept a comma-separated message without sending it anywhere.
// An unlabelled amount in the first description is never treated as COD.
function demoFields(message, areas, context) {
  const parts = message.replace(/(\d),(\d+\s*kg\b)/gi, '$1.$2').replace(/[.!]$/, '')
    .split(/[,;\n]/).map(p => p.trim()).filter(Boolean);
  const fields = {};
  const words = [];
  const numbers = parts.map(phone).filter(Boolean);
  const amounts = parts.filter(part => /^(?:cod|thu ho|khong thu ho|khong cod)\b|\s(?:cod|thu ho)$/.test(cleaned(part)));
  if (numbers.length === 1) add(fields, 'receiverphone', numbers[0]);
  if (amounts.length === 1) add(fields, 'codamount', parseAmount(amounts[0]));
  for (const part of parts) {
    if (phone(part) || amounts.includes(part)) continue;
    if (parseWeight(part) !== undefined) add(fields, 'weight', parseWeight(part));
    else if (parseAmount(part) === undefined && !/^(?:gia|khai gia)\b/.test(cleaned(part))) words.push(part);
  }
  const first = words[0] || '';
  if (!context.receivername && first && !/\d/.test(first) && !addressArea(first, areas)) {
    const name = words.shift().replace(/^(?:gửi(?: cho)?|người nhận|tên)\s*:?\s+/iu, '').trim();
    if (!/^(?:tao (?:van )?don|gui hang|chao|huy don|tra don)\b/.test(cleaned(name))) add(fields, 'receivername', name);
  }
  if (words.length) {
    const end = words.findIndex((_, i) => addressArea(words.slice(0, i + 1).join(', '), areas));
    if (end >= 0) {
      add(fields, 'receiveraddress', words.splice(0, end + 1).join(', '));
      if (words.length) add(fields, 'parceldescription', words.join(', '));
    } else if (context.receiveraddress) {
      add(fields, 'parceldescription', words.join(', '));
    } else {
      if (words.length > 1) add(fields, 'parceldescription', words.pop());
      add(fields, 'receiveraddress', words.join(', '));
    }
  }
  return fields;
}

function nextField(fields, areas) {
  return keys.find(key => fields[key] == null || (key === 'receiveraddress' && !addressArea(fields[key], areas)));
}

function response(fields, missing) {
  const question = missing === 'receiveraddress' && fields.receiveraddress
    ? 'Mình chưa xác định được vùng giao. Bạn bổ sung quận/huyện và tỉnh/thành được không?'
    : questions[missing];
  return { version: 1, status: 'DRAFT', fields, nextField: missing ?? null, question: question ?? null,
    issues: question ? [{field: missing, code: 'NEEDS_INPUT', message: question}] : [] };
}

// Context is scoped to one form. Only the latest message can reach the model.
export async function conversationDraft(db, {text: message, context}, extract, demo) {
  const areas = await activeAreas(db, 'DELIVERY');
  const fields = { ...context };
  const next = nextField(fields, areas);
  const followup = Object.keys(fields).length > 0 && next;
  const amount = parseAmount(message);
  const weight = parseWeight(message);
  const number = phone(message);
  const start = /^(?:tao (?:van )?don|gui hang)[.!]?$/.test(cleaned(message));
  if (start) {
    for (const key of keys) delete fields[key];
  } else if (number) {
    fields.receiverphone = number;
  } else if (weight !== undefined) {
    add(fields, 'weight', weight);
  } else if (amount !== undefined && (next === 'codamount' || /^(?:cod|thu ho|khong thu ho|khong cod)\b/.test(cleaned(message)))) {
    add(fields, 'codamount', amount);
  } else if (followup && ((next === 'receiverphone' && /^[+\d .-]+$/.test(message))
      || (next === 'codamount' && !/[,;\n]/.test(message)))) {
    return response(fields, next);
  } else if (followup && next === 'receiveraddress' && !/\b(?:cod|thu ho)\b|\d+\s*(?:kg|g)\b/.test(cleaned(message))) {
    const combined = fields.receiveraddress && !/\d/.test(message) ? fields.receiveraddress + ', ' + message : message;
    add(fields, next, combined);
  } else if (followup && ['receivername', 'parceldescription'].includes(next) && !/[,;\n]/.test(message)) {
    add(fields, next, message);
  } else {
    const draft = await extract();
    if (draft.status === 'SPLIT_REQUIRED') return draft;
    const incoming = draft.status === 'DRAFT' ? draft.fields : demo ? demoFields(message, areas, context) : {};
    if (!Object.keys(incoming).length && !followup) return draft;
    for (const key of keys) add(fields, key, incoming[key]);
  }

  return response(fields, nextField(fields, areas));
}
