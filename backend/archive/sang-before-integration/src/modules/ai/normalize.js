import { Extraction } from './schema.js'
const fold = value => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/giu, 'd').toLowerCase()
export function normalize(input, { text, maskedText, phoneMap }) {
  const raw = Extraction.parse(input)
  const foldedText = fold(text)
  const fields = {}, issues = []
  const issue = (field, code = 'AMBIGUOUS') => issues.push({ field, code, message: 'Vui lòng kiểm tra và nhập lại thông tin này.' })
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'intent' || key === 'ambiguous' || value === null) continue
    if (!value.trim() || !maskedText.includes(value)) throw new Error('UNSUPPORTED_FRAGMENT')
  }
  const multiple = /(?:^|\s)(?:hai|ba|bon|nam|sau|bay|tam|chin|muoi|nhieu)\s+kien\b/u.test(foldedText) || /\b(?:hai|nhieu)\s+(?:nguoi nhan|dia chi)\b/u.test(foldedText) || raw.intent === 'MULTIPLE' || /(?:^|\s)(?:[2-9]|[1-9]\d+)\s*kiện(?=\s|[,.!?]|$)/iu.test(text)
  if (multiple || raw.intent === 'OTHER') return { status: multiple ? 'SPLIT_REQUIRED' : 'UNSUPPORTED', fields, provinceText: null, districtText: null, issues: [{ field: null, code: multiple ? 'MULTIPLE_SHIPMENTS' : 'UNSUPPORTED', message: 'Hãy nhập một đơn, một người nhận và một kiện.' }] }
  const get = key => raw.ambiguous.includes(key) ? null : raw[key]
  for (const [source, target] of Object.entries({ receiverName: 'receivername', addressText: 'receiveraddress', goodsText: 'parceldescription' })) {
    if (get(source)) fields[target] = get(source)
    if (raw.ambiguous.includes(source)) issue(target)
  }
  const ref = get('phoneRef')
  if (ref && !phoneMap.has(ref)) throw new Error('INVALID_PHONE_REF')
  if (ref && phoneMap.size === 1 && !/\b(?:nguoi gui|so cua shop|sdt shop|dien thoai shop)\b/u.test(foldedText)) fields.receiverphone = phoneMap.get(ref)
  else issue('receiverphone', 'INVALID_PHONE')
  const money = (fragment, label) => {
    if (!fragment) return null
    const match = fold(fragment).match(new RegExp('^(?:' + fold(label) + ')\\s*[:=]?\\s*(\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:\\s*)(k|nghin|ngan|d|dong|vnd)?$', 'u'))
    if (!match) return null
    const amount = Number(match[1].replaceAll('.', '')) * (['k','nghin','ngan'].includes(match[2]) ? 1000 : 1)
    return Number.isSafeInteger(amount) && amount >= 0 && amount <= 99999999 && (match[2] || amount === 0 || amount >= 1000) ? amount : null
  }
  const cod = get('codText') ? fold(get('codText')) : null
  const codOccurrences = foldedText.match(/(?:thu ho|cod)\s*[:=]?\s*\d/giu) ?? []
  const codValue = cod?.toLowerCase() === 'khong thu ho' ? 0 : money(cod, 'thu hộ|cod')
  if (codValue !== null && codOccurrences.length <= 1 && !/(?:hay|hoac|doi thanh|sua thanh|moi|2 lan)/u.test(foldedText)) fields.codamount = codValue
  else issue('codamount', cod ? 'AMBIGUOUS' : 'COD_UNKNOWN')
  const declared = get('declaredText')
  if (declared) { const value = money(declared, 'khai giá|giá trị khai báo'); if (value !== null && (text.match(/(?:khai giá|giá trị khai báo)\s*\d/giu) ?? []).length <= 1) fields.declaredvalue = value; else issue('declaredvalue') }
  if (raw.ambiguous.includes('declaredText')) issue('declaredvalue')
  const weight = (get('weightText') ? fold(get('weightText')) : null)?.match(/^(?:nang\s*)?(\d+(?:[.,]\d{1,3})?)\s*(kg|g)$/iu)
  if (weight && !/moi|doi thanh|sua thanh/u.test(foldedText) && (text.match(/\d+(?:[.,]\d+)?\s*(?:kg|g)(?=\s|[,.;!?]|$)/giu) ?? []).length <= 1) {
    const grams = Number(weight[1].replace(',', '.')) * (weight[2].toLowerCase() === 'kg' ? 1000 : 1)
    if (Number.isSafeInteger(grams) && grams >= 10 && grams % 10 === 0 && grams / 1000 <= 99999999) fields.weight = grams / 1000
    else issue('weight', 'INVALID_UNIT')
  } else if (raw.weightText) issue('weight', 'INVALID_UNIT')
  const dimensions = get('dimensionsText') ? fold(get('dimensionsText')) : null
  if (dimensions) {
    const match = dimensions.match(/^(?:D\s*[×x]\s*R\s*[×x]\s*C\s*)(\d+)\s*[×x]\s*(\d+)\s*[×x]\s*(\d+)\s*cm$/iu) ?? dimensions.match(/^dai\s*(\d+)\s*cm[,\s]+rong\s*(\d+)\s*cm[,\s]+cao\s*(\d+)\s*cm$/iu)
    if (match && match.slice(1).every(v => Number(v) >= 1 && Number(v) <= 99999999)) [fields.length, fields.width, fields.height] = match.slice(1).map(Number)
    else for (const field of ['length','width','height']) issue(field, 'INVALID_UNIT')
  }
  if (raw.ambiguous.includes('dimensionsText')) for (const field of ['length','width','height']) issue(field)
  const payer = get('feePayerText') ? fold(get('feePayerText')) : null
  if (payer === 'nguoi nhan tra phi') fields.shippingfeepayer = 'RECEIVER'
  else if (payer === 'shop tra phi') fields.shippingfeepayer = 'SHOP'
  else if (raw.feePayerText || raw.ambiguous.includes('feePayerText')) issue('shippingfeepayer')
  const change = /\b(?:doi thanh|sua thanh|thay bang)\b/u.test(foldedText)
  const conflictingPayer = /nguoi nhan tra phi/u.test(foldedText) && /shop tra phi/u.test(foldedText)
  if (conflictingPayer || (change && raw.feePayerText)) { delete fields.shippingfeepayer; issue('shippingfeepayer') }
  if (change && raw.declaredText) { delete fields.declaredvalue; issue('declaredvalue') }
  if ((change || (foldedText.match(/d\s*[×x]\s*r\s*[×x]\s*c|dai\s*\d/gu) ?? []).length > 1) && raw.dimensionsText) {
    for (const key of ['length','width','height']) { delete fields[key]; issue(key) }
  }
  return { status: 'DRAFT', fields, provinceText: get('provinceText'), districtText: get('districtText'), issues }
}