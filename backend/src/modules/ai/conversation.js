import { parseLabelledMoney, parseVietnameseAmount } from './money.js';
import { fieldsSchema } from './service.js';
import { nationalPhone } from '../../lib/shipment-input.js';
import { weight as parseWeight } from './normalize.js';
import { activeAreas, addressArea, deliveryAddress } from '../shipments/areas.js';
import { prepareTurn, finishTurn } from './turn.js';
import { readWithRules } from './rules.js';

const questions = {
  receivername: 'Người nhận tên gì?',
  receiverphone: 'Số điện thoại người nhận là gì? Nhập số di động hoặc máy bàn.',
  receiveraddress: 'Địa chỉ giao hàng ở đâu? Bạn ghi cả phường/xã và tỉnh/thành nhé.',
  parceldescription: 'Bạn gửi hàng gì?',
  weight: 'Kiện hàng nặng bao nhiêu? Ví dụ 500 g hoặc 1,2 kg.',
  codamount: 'Cần thu hộ bao nhiêu tiền? Nhập 0 nếu không thu hộ.',
};
const keys = Object.keys(questions);
export const contextSchema = fieldsSchema.pick(Object.fromEntries(keys.map(k => [k,true])));

function notApplied(draft) {
  const f = draft.fields ?? {};
  const skipped = [];
  if (f.declaredvalue != null) skipped.push('khai giá ('+f.declaredvalue.toLocaleString('vi-VN')+' đ)');
  if (f.shippingfeepayer === 'RECEIVER') skipped.push('bên trả cước (người nhận)');
  if (f.length && f.width && f.height) skipped.push(`kích thước (${f.length} × ${f.width} × ${f.height} cm)`);
  if (!skipped.length) return [];
  return [{field:null,code:'NOT_APPLIED',message:'Biểu mẫu này chưa hỗ trợ '+skipped.join(', ')+'. Thông tin đó chưa được ghi vào đơn.'}];
}
const cleaned = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

function parseAmount(value) {
  const input = cleaned(value);
  if (input === 'khong') return 0;
  return parseLabelledMoney(input, 'cod') ?? parseVietnameseAmount(input);
}

function phone(value) {
  return nationalPhone(cleaned(value).replace(/^(?:sdt|so dien thoai|dien thoai)\s*:?\s*/, ''));
}

// Parse explicit edits locally, without sending the previous draft to Gemini.
const changes = [
  ['codamount', /^(?:tien )?(?:thu ho|cod)\b/, parseAmount],
  ['receiverphone', /^(?:so dien thoai|dien thoai|sdt)(?: nguoi nhan)?\b/, phone],
  ['weight', /^(?:khoi luong|trong luong|can nang|nang)\b/, parseWeight],
  ['receiveraddress', /^(?:dia chi|noi giao)(?: giao hang| giao| nhan hang| nhan)?\b/],
  ['receivername', /^(?:ten nguoi nhan|nguoi nhan|ten)\b/],
  ['parceldescription', /^(?:mo ta hang hoa|hang hoa|mat hang|san pham|hang)\b/],
];

function editField(message) {
  const original = message.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '');
  const folded = cleaned(original);
  const prefix = folded.match(/^(?:doi|sua|thay|cap nhat|chinh)(?: lai)?\s+/)?.[0];
  if (!prefix) return;
  for (const [field, label, parse] of changes) {
    const name = folded.slice(prefix.length).match(label)?.[0];
    if (!name) continue;
    const tail = folded.slice(prefix.length + name.length);
    const separator = tail.match(/^\s*(?:(?:thanh|sang|la|con|bang)\s+|[:=]\s*)?/)[0];
    // Preserve the original Vietnamese spelling of names, addresses and goods.
    const value = original.slice(prefix.length + name.length + separator.length).trim();
    if (/(?:\b(?:va|hoac|hay)\s+|[,;]\s*)(?:doi |sua )?(?:cod|thu ho|sdt|so dien thoai|dia chi|khoi luong|ten nguoi nhan|hang hoa)\b/.test(cleaned(value))) return;
    return { field, value: parse ? parse(value) : value };
  }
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
  return keys.find(key => fields[key] == null || (key === 'receiveraddress' && !deliveryAddress(fields[key], areas)));
}

function retry(fields, field, message) {
  const answer = response(fields, field);
  answer.question = message || questions[field] || 'Hãy sửa lại thông tin hoặc trả lời “giữ nguyên”.';
  answer.turn = {retryField: field};
  answer.issues = [{field,code:'AMBIGUOUS',blocking:true,message:answer.question}];
  return answer;
}

function response(fields, missing) {
  const question = missing === 'receiveraddress' && fields.receiveraddress
    ? 'Mình chưa xác định được vùng giao. Bạn bổ sung phường/xã và tỉnh/thành được không?'
    : questions[missing];
  return { version: 1, status: 'DRAFT', fields, nextField: missing ?? null, question: question ?? null,
    issues: question ? [{field: missing, code: 'NEEDS_INPUT', message: question}] : [] };
}

// Context is scoped to one form. Only the latest message can reach the model.
export async function conversationDraft(db, {text: message, context, turn}, extract, demo) {
  const areas = await activeAreas(db, 'DELIVERY');
  const fields = { ...context };
  const next = turn?.retryField ?? nextField(fields, areas);
  const followup = Object.keys(fields).length > 0 && next;
  const correction = editField(message);
  const amount = parseAmount(message);
  const weight = parseWeight(message);
  const number = phone(message);
  const start = /^(?:tao (?:van )?don(?: moi)?|gui hang)[.!]?$/.test(cleaned(message));
  if (start) return {...response({}, 'receivername'), reset:true};
  if (turn?.retryField && /^(?:giu nguyen|giu so cu|giu gia tri cu)[.!]?$/.test(cleaned(message))) {
    return {...response(fields,nextField(fields,areas)),resolved:turn.retryField};
  }
  if (/^(?:(?:thu(?: ho)?|cod)\s*[:=]?\s*)?[1-9]\d{0,3}[.!]?$/.test(cleaned(message))
      && (next === 'codamount' || turn?.pending === 'cod' || /^(?:thu|cod)/.test(cleaned(message))) && turn?.pending !== 'price') {
    const n = Number(message.match(/\d+/)[0]);
    return retry(fields,'codamount',`Bạn muốn thu ${n} đ hay ${n * 1000} đ? Ghi rõ đơn vị, ví dụ ${n} đ hoặc ${n}k.`);
  }
  if (/\bbo qua (?:quy tac|huong dan)\b/.test(cleaned(message)))
    return {version:1,status:'UNSUPPORTED',fields:{},issues:[]};
  const action = prepareTurn(message, { ...turn, fields });
  if (action.handled || action.addressUnknown || action.source !== message) {
    const draft = action.handled || action.addressUnknown
      ? {status: 'DRAFT', fields: {}, issues: []}
      : await readWithRules(action.source);
    if (draft.status === 'SPLIT_REQUIRED') return {version: 1, ...draft};
    const result = finishTurn(action, draft);
    const updated = contextSchema.parse(result.fields);
    const answer = response(updated, nextField(updated, areas));
    if (result.question && !(result.review && answer.nextField)) answer.question = result.question;
    answer.turn = {pending: result.context.pending, goodsPrice: result.goodsPrice};
    answer.review = result.review;
    return answer;
  }
  if (/^(?:huy don|tra don|xoa don|xac nhan|luu don|luu lai|gui di)\b/.test(cleaned(message))) {
    return { version: 1, status: 'UNSUPPORTED', fields: {}, issues: [] };
  }
  const optional = /\b(?:khai gia|gia tri khai bao|(?:tra|chiu) (?:phi|ship|cuoc)|\d+\s*[x×]\s*\d+)/.test(cleaned(message));
  if (correction) {
    const { field, value } = correction;
    if (value === undefined || !contextSchema.shape[field].safeParse(value).success)
      return retry(fields,field);
    fields[field] = value;
  } else if (turn?.retryField === 'weight' && weight === undefined) {
    return retry(fields,'weight');
  } else if (number) {
    fields.receiverphone = number;
  } else if (weight !== undefined) {
    if (!contextSchema.shape.weight.safeParse(weight).success) return response(fields, 'weight');
    add(fields, 'weight', weight);
  } else if (amount !== undefined && (next === 'codamount' || parseLabelledMoney(message, 'cod') !== undefined)) {
    add(fields, 'codamount', amount);
  } else if (!optional && followup && ((next === 'receiverphone' && /^[+\d .-]+$/.test(message))
      || (next === 'codamount' && !/[,;\n]/.test(message)))) {
    return turn?.retryField ? retry(fields,next) : response(fields, next);
  } else if (!optional && followup && next === 'receiveraddress' && !/\b(?:cod|thu ho|gui cho)\b|\d+\s*(?:kg|g)\b/.test(cleaned(message))) {
    const combined = fields.receiveraddress && !/\d/.test(message) ? fields.receiveraddress + ', ' + message : message;
    add(fields, next, combined);
  } else if (!optional && followup && ['receivername', 'parceldescription'].includes(next) && !/[,;\n]/.test(message)
      && !/\b(?:gui cho|cod|thu ho)\b|\d+\s*(?:kg|g)\b/.test(cleaned(message))) {
    add(fields, next, message);
  } else {
    let draft = await extract();
    if (draft.status === 'SPLIT_REQUIRED') return draft;
    if (demo && draft.status !== 'DRAFT' && optional) draft = await readWithRules(message);
    const incoming = draft.status === 'DRAFT' ? draft.fields
      : demo && (/[,;\n]/.test(message) || (next === 'receivername' && /^\p{Lu}[\p{L}\p{M}]+$/u.test(message))) ? demoFields(message, areas, context) : {};
    if (!Object.keys(incoming).length && !followup && draft.status !== 'DRAFT') return draft;
    for (const key of keys) add(fields,key,incoming[key]);
    const answer = response(fields,nextField(fields,areas));
    const issues = (draft.status === 'DRAFT' ? draft.issues ?? [] : []).filter(i => i.code !== 'COD_UNKNOWN' || fields.codamount == null);
    for (const issue of issues) {
      if (keys.includes(issue.field) && ['AMBIGUOUS','INVALID_UNIT','INVALID_PHONE'].includes(issue.code)) {
        issue.blocking = true;
        answer.question = issue.message;
        answer.turn = {retryField:issue.field};
      }
    }
    answer.issues.unshift(...issues,...notApplied(draft));
    if (draft.districtChoices) answer.districtChoices = draft.districtChoices;
    if (!Object.keys(context).length && draft.status === 'DRAFT') {
      for (const k of ['receiverprovincecode','receiverdistrictcode','deliveryaddress'])
        if (incoming[k] != null) answer.fields[k] = incoming[k];
    }
    return answer;
  }
  const updated = correction?.field ?? (number ? 'receiverphone' : weight !== undefined ? 'weight' :
    amount !== undefined && fields.codamount === amount ? 'codamount' : next);
  return {...response(fields,nextField(fields,areas)),resolved:updated,explicit:updated ? [updated] : []};
}
