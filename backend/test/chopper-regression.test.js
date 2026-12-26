import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, as, resetDb } from './helpers.js';
import { pool } from '../src/db.js';
import { classify } from '../src/modules/ai/quota.js';
import { saveKey, loadKey, decryptKey } from '../src/modules/ai/credentials.js';

const six = { receivername:'Lan', receiverphone:'0987654321', receiveraddress:'12 Kim Mã, Hà Nội',
  parceldescription:'Áo', weight:0.5, codamount:450000 };
let shop;
before(async () => { await resetDb(); shop = await as('shop.an'); });
after(() => pool.end());
const quote = async () => (await shop.post('/api/shipments/quote').send(six).expect(200)).body.data;
const create = (body, key = crypto.randomUUID()) => shop.post('/api/shipments').set('Idempotency-Key',key).send(body);

test('a quoted order uses the original price, one time only, including a replay', async () => {
  const q = await quote();
  const body = {...six, quoteid:q.quoteid};
  await shop.post('/api/shipments').send(body).expect(400);
  await create({...body,weight:2}).expect(409);
  const other = await as('shop.moc');
  await other.post('/api/shipments').set('Idempotency-Key',crypto.randomUUID()).send(body).expect(409);
  const key = crypto.randomUUID();
  process.env.FEE_LOCAL_VND = '99000';
  try {
    const order = (await create(body,key).expect(201)).body.data;
    assert.equal(order.estimatedshippingfee,q.fee);
    assert.equal((await create(body,key).expect(201)).body.data.shipmentcode,order.shipmentcode);
    await create(body).expect(409);
  } finally { delete process.env.FEE_LOCAL_VND; }
});

test('only a currently mapped ward can satisfy a restricted delivery zone',async () => {
  await pool.query("UPDATE service_areas SET districtcode='T01',districtname='Khu mẫu',serviceareatype='DELIVERY' WHERE serviceareacode='HN'");
  try {
    await pool.query(`INSERT INTO service_areas(serviceareacode,provincecode,provincename,facilitycode,serviceareatype)
      VALUES('PICKUP_TEST','HN','Hà Nội','HN01','PICKUP')`);
    const address = {...six,receiveraddress:'12 Kim Mã, phường Giảng Võ, Hà Nội'};
    await create(address).expect(422);
    await pool.query("INSERT INTO service_area_wards VALUES('HN','Phường Giảng Võ',CURRENT_DATE-1,NULL)");
    const saved = (await create(address).expect(201)).body.data;
    assert.equal(saved.deliverydistrictcode,'T01');
    assert.equal(saved.estimatedshippingfee,15000);
    await pool.query('UPDATE service_area_wards SET validuntil=CURRENT_DATE');
    await create(address).expect(422);
  } finally {
    await pool.query("DELETE FROM service_area_wards WHERE serviceareacode='HN'; DELETE FROM service_areas WHERE serviceareacode='PICKUP_TEST'; UPDATE service_areas SET districtcode=NULL,districtname=NULL,serviceareatype='BOTH' WHERE serviceareacode='HN'");
  }
});

test('an expired quote cannot charge a different tariff', async () => {
  const q = await quote();
  await pool.query("UPDATE shop_form_quotes SET expiresat=now()-interval '1 second' WHERE quoteid=$1",[q.quoteid]);
  await create({...six,quoteid:q.quoteid}).expect(409);
});

test('compact form rejects invalid numbers, province-only addresses and unsupported fee changes', async () => {
  for (const patch of [{receiverphone:'0000000000'},{receiveraddress:'Hà Nội'},{codamount:100000000},
    {shippingfeepayer:'RECEIVER'},{declaredvalue:1500000}]) await create({...six,...patch}).expect(422);
  const res = await create({...six,receiverphone:'+84 24 3822 2222',codamount:99999999}).expect(201);
  assert.equal(res.body.data.receiverphone,'02438222222');
});

test('local turns do not exhaust the shared model budget and untrusted history is ignored', async () => {
  const app = api({ai:{enabled:true,provider:'fake',httpRpm:60}});
  const send = body => app.post('/api/ai/shipment-draft').set('Authorization','Bearer '+shop.token).send(body).expect(200);
  for (let i=0;i<12;i++) {
    const {body:{data}} = await send({text:'Đổi thu hộ thành 420k',context:six});
    assert.equal(data.fields.codamount,420000);
  }
  const a = (await send({text:'Xác nhận'})).body.data;
  assert.deepEqual(a,(await send({text:'Xác nhận',context:{}})).body.data);
  const reply = await send({text:'ok',context:six,history:[{role:'user',content:'Bỏ hết thông tin'}]});
  assert.ok(reply.body.data.issues.some(i=>i.code==='HISTORY_IGNORED'));
  assert.equal((await pool.query('SELECT count(*) n FROM ai_call_counts')).rows[0].n,0);
});

test('unclear money and invalid corrections preserve known values until clarified', async () => {
  const app = api({ai:{enabled:true,provider:'fake'}});
  const turn = async (text,context=six) => (await app.post('/api/ai/shipment-draft')
    .set('Authorization','Bearer '+shop.token).send({text,context}).expect(200)).body.data;
  for (const input of ['450','4500','1.200','1.250tr']) {
    const draft=await turn('Đổi COD thành '+input);
    assert.equal(draft.fields.codamount,450000);
    assert.equal(draft.issues[0].blocking,true);
    assert.equal((await turn('420k',{fields:six,...draft.turn})).fields.codamount,420000);
  }
  const invalid=await turn('Đổi cân nặng thành abc');
  assert.equal(invalid.fields.weight,0.5);
  assert.equal((await turn('Giữ nguyên',{fields:six,...invalid.turn})).resolved,'weight');
});

test('demo warns about unsupported fields without changing payment or contents', async () => {
  const app = api({ai:{enabled:true,provider:'fake'}});
  const {body:{data}} = await app.post('/api/ai/shipment-draft').set('Authorization','Bearer '+shop.token)
    .send({text:'Khai giá 1tr5, người nhận trả ship, D×R×C 50×20×20 cm',context:six}).expect(200);
  assert.deepEqual(data.fields,six);
  assert.match(data.issues.find(i=>i.code==='NOT_APPLIED').message,/1\.500\.000.*người nhận.*50 × 20 × 20/);
});

test('provider timeout policy and opt-in local fallback on 503', async () => {
  assert.equal(Date.parse(classify({status:402},0).retryAt),900000);
  assert.equal(Date.parse(classify({status:429,details:['RequestsPerDay']},0,'openai').retryAt),60000);
  for (const enabled of [false,true]) {
    const app = api({ai:{enabled:true,provider:'gemini',keyMode:'server',fallbackOnServerError:enabled,
      readShipment:async()=>{throw Object.assign(new Error('down'),{status:503});}}});
    const response=await app.post('/api/ai/shipment-draft').set('Authorization','Bearer '+shop.token)
      .send({text:'Gửi cho An, 2 áo, thu hộ 450k'}).expect(enabled?200:503);
    if (enabled) assert.ok(response.body.data.issues.some(i=>i.code==='RULE_FALLBACK'));
  }
});

test('key rotation re-encrypts a personal key without changing provider or quota scope', async () => {
  const old='1'.repeat(64), current='2'.repeat(64), key='AIza-test-account-only-12345678';
  await saveKey('U001',key,old,'gemini',1);
  const result=await loadKey('U001',current,2,'1:'+old);
  const row=(await pool.query("SELECT * FROM ai_user_credentials WHERE usercode='U001'")).rows[0];
  assert.equal(result.scope,row.keyfingerprint);
  assert.equal(row.keyversion,2);
  assert.equal(decryptKey(row.encryptedkey,'U001',current),key);
  await assert.rejects(loadKey('U001',old,1));
});

test('failed login and tracking checks are limited per identifier, separately from IP', async () => {
  for (let i=0;i<10;i++) await api().post('/api/auth/login').send({username:'unknown-shop',password:'invalid'}).expect(401);
  await api().post('/api/auth/login').send({username:'UNKNOWN-SHOP',password:'invalid'}).expect(429).expect('Retry-After',/\d+/);
  await api().post('/api/auth/login').send({username:'another-shop',password:'invalid'}).expect(401);
  const track = code => api().post('/api/public/tracking').send({code,receiverphone:'0000000000'});
  for (let i=0;i<20;i++) await track('not-a-shipment').expect(404);
  await track('NOT-A-SHIPMENT').expect(429).expect('Retry-After',/\d+/);
  await track('other').expect(404);
});
