import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShipmentReader } from '../src/modules/ai/reader.js';
import { parts } from '../src/modules/ai/extractor.js';

const raw = { intent: 'CREATE_ONE', ...Object.fromEntries(parts.map(k => [k, null])), ambiguous: [] };
const read = (text, fragments) => createShipmentReader({ extract: async () => ({ ...raw, ...fragments }) })(text);

test('street and administrative fragments stay together without duplication or sender data', async () => {
  const addressText = '175 Ngõ Quỳnh', districtText = 'Hai Bà Trưng', provinceText = 'Hà Nội';
  const full = [addressText, districtText, provinceText].join(', ');
  for (const street of [addressText, addressText + ', ' + districtText, full]) {
    const draft = await read('Gửi cho An, ' + full + ', 2 áo', { addressText: street, districtText, provinceText });
    assert.equal(draft.fields.receiveraddress, full);
  }
  const result = await read(addressText + ', người gửi ở Hà Nội', { addressText, provinceText });
  assert.equal(result.fields.receiveraddress, addressText);
});

test('T03–T06: explicit COD, zero, declared value, fee and ambiguous amounts', async () => {
  for (const codText of ['thu hộ 450k', 'COD 450.000đ', 'thu hộ 450 nghìn']) {
    assert.equal((await read('Hãy gửi An, ' + codText, { codText })).fields.codamount, 450000);
  }
  for (const codText of ['không thu hộ', 'COD 0']) assert.equal((await read(codText, { codText })).fields.codamount, 0);
  const other = await read('giá 450k, khai giá 300k, ship 30k, người nhận trả phí',
    { codText: 'giá 450k', declaredText: 'khai giá 300k', feePayerText: 'người nhận trả phí' });
  assert.deepEqual(other.fields, { declaredvalue: 300000, shippingfeepayer: 'RECEIVER' });
  assert.equal(other.issues[0].code, 'COD_UNKNOWN');
  for (const [text, codText] of [['thu hộ 450k, đổi thành 400k', 'thu hộ 450k'], ['COD 450k / 540k', 'COD 450k'],
    ['COD 450000đ', 'COD 4500'], ['COD 1000 nghìn', 'COD 1000'], ['COD 450k hay 540k', 'COD 450k'],
    ['COD -450k', 'COD -450k'], ['thu hộ 450', 'thu hộ 450'], ['COD 99.999.999.999.999.999đ', 'COD 99.999.999.999.999.999đ']]) {
    assert.equal((await read(text, { codText })).fields.codamount, undefined, text);
  }
});

test('T07–T08: round whole weight fragments up to 10g and ordered cm', async () => {
  for (const [weightText, expected] of [['1,25 kg', 1.25], ['500g', 0.5], ['1.5kg', 1.5],
    ['505g', 0.51], ['500', undefined], ['5g', 0.01], ['1255g', 1.26]]) {
    assert.equal((await read(weightText, { weightText })).fields.weight, expected);
  }
  for (const text of ['-500g', '1500g', '2 áo mỗi áo 500g', '1,500g']) {
    assert.equal((await read(text, { weightText: '500g' })).fields.weight, undefined);
  }
  for (const dimensionsText of ['D×R×C 30×20×5 cm', 'dài 30 cm, rộng 20 cm, cao 5 cm']) {
    assert.deepEqual((await read(dimensionsText, { dimensionsText })).fields, { length: 30, width: 20, height: 5 });
  }
  for (const dimensionsText of ['D×R×C 30×20×5', 'D×R×C 0×20×5 cm', '30×20×5 cm']) {
    assert.deepEqual((await read(dimensionsText, { dimensionsText })).fields, {});
  }
});

test('T09: unique request-local phone references, no sender or ambiguous number', async () => {
  const refs = new Set();
  const reader = createShipmentReader({ extract: async masked => {
    assert.doesNotMatch(masked, /0987654321|\+84 987 654 321|0987 654 321/);
    const phoneRef = masked.match(/\[TEL_[a-f0-9-]+\]/)[0];
    refs.add(phoneRef);
    return { ...raw, phoneRef };
  } });
  for (const phone of ['+84 987 654 321', '0987 654 321']) assert.equal((await reader('Gửi An ' + phone)).fields.receiverphone, '0987654321');
  assert.equal(refs.size, 2);
  assert.equal((await reader('Người gửi 0987654321, giao cho An')).fields.receiverphone, undefined);
  assert.equal((await reader('Gửi An 0987654321 hoặc 0912345678')).fields.receiverphone, undefined);
  await assert.rejects(reader('Gửi An 09876543'), /CHECK_PHONE_MANUALLY/);
  await assert.rejects(reader('Gửi An [TEL_1]'), /INVALID_PHONE_REF/);
});

test('T10–T11: unaccented text, reordered fields, multiple parcels or recipients', async () => {
  const result = await read('COD 450k, 500g, 2 ao gui An', { receiverName: 'An', weightText: '500g', goodsText: '2 ao', codText: 'COD 450k' });
  assert.deepEqual(result.fields, { receivername: 'An', parceldescription: '2 ao', codamount: 450000, weight: 0.5 });
  for (const text of ['Gửi An 2 kiện áo', 'Gửi An và Bình ở hai địa chỉ']) {
    const split = await read(text, { receiverName: 'An' });
    assert.equal(split.status, 'SPLIT_REQUIRED');
    assert.deepEqual(split.fields, {});
  }
});

test('SDK receives masked text only, rejects malformed JSON and incomplete output without retries', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    assert.doesNotMatch(init.body, /0987654321/);
    assert.match(body.contents[0].parts[0].text, /\[TEL_/);
    const finishReason = calls === 1 ? 'STOP' : 'MAX_TOKENS';
    return Response.json({ candidates: [{ finishReason, content: { parts: [{ text: '{' }] } }] });
  });
  const reader = createShipmentReader({ quotaGuard: { run: fn => fn() }, ai: { provider: 'gemini', apiKey: 'test-only', model: 'fake', timeoutMs: 1000 } });
  await assert.rejects(reader('Gửi An 0987654321'), /AI_INVALID_OUTPUT/);
  await assert.rejects(reader('Gửi An 0987654321'), /AI_NO_USABLE_OUTPUT/);
  assert.equal(calls, 2);
});


test('Gemini schema restricts phone choices per request and preserves long colloquial COD', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    const masked = body.contents[0].parts[0].text;
    const refs = masked.match(/\[TEL_[a-f0-9-]+\]/g) || [];
    const choices = body.generationConfig.responseJsonSchema.properties.phoneRef.anyOf;
    assert.deepEqual(choices, [{type:'null'}, ...(refs.length ? [{type:'string',enum:refs}] : [])]);
    assert.doesNotMatch(init.body, /0987654321|0912345678/);
    seen.push(refs);
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
      ...raw, receiverName:'An', goodsText:'2 áo', addressText:'175 Ngõ Quỳnh Hà Nội',
      weightText:'500g', codText:'thu hộ giúp mình 1 triệu 2', phoneRef:refs.length === 1 ? refs[0] : null,
    })}]}}]});
  });
  const reader = createShipmentReader({quotaGuard:{run:fn=>fn()},ai:{provider:'gemini',apiKey:'test-only',model:'fake',timeoutMs:1000}});
  const sentence = 'Gửi cho An 2 áo tới 175 Ngõ Quỳnh Hà Nội, PHONE nặng 500g, thu hộ giúp mình 1 triệu 2';
  for (const phone of ['0987654321,', '0987654321,', '', '0987654321 hoặc 0912345678,']) {
    const result = await reader(sentence.replace('PHONE', phone));
    assert.equal(result.status, 'DRAFT');
    assert.equal(result.fields.codamount, phone.includes('hoặc') ? undefined : 1200000);
    assert.equal(result.fields.weight, phone.includes('hoặc') ? undefined : 0.5);
    assert.equal(result.fields.receiverphone, phone === '0987654321,' ? '0987654321' : undefined);
  }
  assert.notEqual(seen[0][0], seen[1][0]);
});
