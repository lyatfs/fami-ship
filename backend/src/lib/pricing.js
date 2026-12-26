import { invalid } from './errors.js';

// Sample standard service. Store a copy on creation so repricing uses the original tariff.
export function defaultPolicy(env = process.env) {
  function option(key, fallback, max = 100000000) {
    const value = Number(env[key] ?? fallback);
    if (!Number.isSafeInteger(value) || value <= 0 || value > max) throw Error('Cấu hình không hợp lệ: ' + key);
    return value;
  }
  return {
    local: { base: option('FEE_LOCAL_VND', 15000), extra: option('EXTRA_LOCAL_VND', 3000), hours: option('SLA_LOCAL_HOURS', 24, 8760) },
    inter: { base: option('FEE_INTER_VND', 25000), extra: option('EXTRA_INTER_VND', 5000), hours: option('SLA_INTER_HOURS', 72, 8760) },
    divisor: option('VOLUME_DIVISOR', 5000),
  };
}

export function quote(sender, receiver, parcels, policy = defaultPolicy()) {
  const province = v => String(v ?? '').trim().toUpperCase();
  if (!province(sender) || !province(receiver) || !parcels.length) throw invalid('Thiếu thông tin vùng hoặc kiện hàng.');
  const zone = province(sender) === province(receiver) ? 'local' : 'inter';
  const { base, extra, hours } = policy[zone];
  let billablekg = 0;
  for (const parcel of parcels) {
    const kg = Number(parcel.actualweight ?? parcel.weight);
    const size = ['length','width','height'].map(k => parcel['actual'+k] ?? parcel[k]);
    const pending = size.every(v => v == null);
    const [l, w, h] = size.map(Number);
    if (!(pending ? [kg] : [kg,l,w,h]).every(n => Number.isFinite(n) && n >= 0.01 && n < 1e8 && Math.abs(Math.round(n*100)-n*100) < 1e-6))
      throw invalid('Khối lượng và kích thước phải dương và có tối đa hai chữ số thập phân.');
    const volume = pending ? 0 : Math.round(l*100) * Math.round(w*100) * Math.round(h*100);
    billablekg += Math.max(Math.ceil(kg), Math.ceil(volume / (policy.divisor * 1e6)));
  }
  const fee = base + (billablekg - 1) * extra;
  if (!Number.isSafeInteger(fee) || billablekg > 9999999999) throw invalid('Kiện vượt giới hạn tính cước.');
  return { zone, billablekg, fee, hours };
}

export async function priceShipment(client, code, { initial = false, edit = false, quotedPolicy } = {}) {
  const s = (await client.query('SELECT * FROM shipments WHERE shipmentcode=$1 FOR UPDATE', [code])).rows[0];
  if (!initial && !s.pricingpolicy) return; // historical shipment
  const policy = s.pricingpolicy ?? quotedPolicy ?? defaultPolicy();
  const { rows } = await client.query('SELECT * FROM parcels WHERE shipmentcode=$1', [code]);
  const { fee, hours, billablekg } = quote(s.pickupprovincecode, s.deliveryprovincecode, rows, policy);
  await client.query(`UPDATE shipments SET pricingpolicy=$2, billablekg=$3, servicetype='STANDARD',
    estimatedshippingfee=CASE WHEN $4 THEN $5 ELSE estimatedshippingfee END,
    actualshippingfee=$5, deliverydueat=createddate + $6 * interval '1 hour' WHERE shipmentcode=$1`,
  [code, policy, billablekg, initial || edit, fee, hours]);
}
