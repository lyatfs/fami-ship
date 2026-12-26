import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resetDb, api, as } from './helpers.js';
import { pool, query } from '../src/db.js';
import { guardedRead } from '../src/modules/ai/service.js';
import { conversationDraft } from '../src/modules/ai/conversation.js';
import { createShipmentReader } from '../src/modules/ai/reader.js';
import { makeOpenAIExtractor } from '../src/modules/ai/extractor.js';
import { classify } from '../src/modules/ai/quota.js';
import { parts } from '../src/modules/ai/schema.js';

const six = { receivername: 'An', receiverphone: '0987654321', receiveraddress: '175 Ngõ Quỳnh, Hà Nội', parceldescription: '2 áo', weight: 0.5, codamount: 450000 };
const count = async () => Number((await query('SELECT count(*) AS n FROM shipments')).rows[0].n);
const never = async () => assert.fail('model called');
const turn = (text, context = six, extract = never) => conversationDraft({ query }, { text, context }, extract);
let shop;
before(async () => { await resetDb(); shop = await as('shop.an'); });
after(() => pool.end());

test('model calls share limited slots without holding database connections', async () => {
  // A fixed sleep can end before Windows has opened all ten database connections.
  // Wait for all admission decisions, then sample the pool while the four calls are live.
  const admitted = Promise.withResolvers();
  const release = Promise.withResolvers();
  let decisions = 0, live = 0;
  function decided() { if (++decisions === 10) admitted.resolve(); }
  const slow = async () => {
    live++;
    decided();
    await release.promise;
    return 'ok';
  };
  const calls = Array.from({length:10}, () => guardedRead(slow,'gemini',4).catch(err => {
    decided();
    return err.code;
  }));
  const timer = setTimeout(() => admitted.reject(new Error('admission timed out')),15000);
  try {
    await admitted.promise;
    assert.equal(live,4);
    assert.equal(pool.totalCount-pool.idleCount,0);
  } finally {
    clearTimeout(timer);
    release.resolve();
  }
  const result = await Promise.all(calls);
  assert.equal(result.filter(x => x === 'AI_QUOTA_BUSY').length,6);
  assert.equal(result.filter(x => x === 'ok').length,4);
  assert.equal(Number((await query('SELECT count(*) AS n FROM llm_leases')).rows[0].n), 0);
  await query("INSERT INTO llm_leases (scope, expiresat) VALUES ('gemini', now() - interval '1 second')");
  assert.equal(await guardedRead(async () => 'ok', 'gemini', 1), 'ok');
});

test('details without a form field are reported, not dropped', async () => {
  const extract = async () => ({ status: 'DRAFT', fields: { ...six, declaredvalue: 1500000, shippingfeepayer: 'RECEIVER', length: 50, width: 20, height: 20 }, issues: [] });
  const draft = await turn('Gửi An 2 áo khai giá 1tr5 người nhận trả phí', {}, extract);
  assert.deepEqual(draft.fields, six);
  const issue = draft.issues.find(x => x.code === 'NOT_APPLIED');
  assert.match(issue.message, /khai giá \(1\.500\.000 đ\), bên trả cước \(người nhận\), kích thước \(50 × 20 × 20 cm\)/);
  assert.equal((await turn('Gửi An', {}, async () => ({ status: 'DRAFT', fields: { ...six, shippingfeepayer: 'SHOP' }, issues: [] }))).issues.length, 0);
});

test('an explicit edit, a new order and a save request are distinguishable', async () => {
  const edit = await turn('Đổi thu hộ thành 420k');
  assert.deepEqual([edit.fields.codamount, edit.explicit], [420000, ['codamount']]);
  const fresh = await turn('Tạo đơn mới');
  assert.deepEqual([fresh.reset, fresh.fields, fresh.nextField], [true, {}, 'receivername']);
  for (const text of ['Xác nhận tạo vận đơn', 'Lưu đơn', 'Chốt đơn', 'ok', 'Lưu luôn đi']) {
    const draft = await turn(text);
    assert.equal(draft.review, true, text);
    assert.deepEqual(draft.fields, six, text);
  }
  const { weight, ...missing } = six;
  assert.match((await turn('Xác nhận', missing)).question, /nặng bao nhiêu/);
});

test('Vietnamese text in decomposed Unicode is read', async () => {
  const read = createShipmentReader({ extract: async () => ({ intent: 'CREATE_ONE', ...Object.fromEntries(parts.map(k => [k, null])), ambiguous: [], receiverName: 'Nguyễn Văn An', codText: 'thu hộ 450k' }) });
  const draft = await read('Gửi cho Nguyễn Văn An, thu hộ 450k'.normalize('NFD'));
  assert.deepEqual(draft.fields, { receivername: 'Nguyễn Văn An', codamount: 450000 });
});

test('OpenAI Retry-After controls the block', async () => {
  const call = headers => makeOpenAIExtractor({ apiKey: 'x', fetchImpl: async () => new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429, headers }) })('x').catch(e => e);
  assert.equal(classify(await call({ 'retry-after': '3600' }), 0).retryAt, new Date(3600000).toISOString());
  assert.equal(classify(await call({}), 0).retryAt, new Date(60000).toISOString());
});

test('retry keys ignore property order, accept older hashes and report a lost response', async () => {
  const key = randomUUID(), start = await count();
  const { receivername, ...rest } = six;
  const first = (await shop.post('/api/shipments').set('Idempotency-Key', key).send(six).expect(201)).body.data.shipmentcode;
  assert.equal((await shop.post('/api/shipments').set('Idempotency-Key', key).send({ ...rest, receivername }).expect(201)).body.data.shipmentcode, first);
  await shop.post('/api/shipments').set('Idempotency-Key', key).send({ ...six, codamount: 1 }).expect(409);
  const { createHash } = await import('node:crypto');
  await query('UPDATE idempotency_keys SET requesthash=$1 WHERE key=$2', [createHash('sha256').update(JSON.stringify({ params: {}, body: six })).digest('hex'), key]);
  await shop.post('/api/shipments').set('Idempotency-Key', key).send(six).expect(201);
  assert.equal(await count(), start + 1);
  assert.equal((await shop.get('/api/shipments/attempts/' + key).expect(200)).body.data.shipmentcode, first);
  assert.equal((await shop.get('/api/shipments/attempts/' + randomUUID()).expect(200)).body.data.shipmentcode, null);
  assert.equal((await (await as('shop.moc')).get('/api/shipments/attempts/' + key).expect(200)).body.data.shipmentcode, null);
});

test('oversized bodies return 413', async () => {
  await api().post('/api/auth/login').send({ username: 'a'.repeat(1100000) }).expect(413);
});
