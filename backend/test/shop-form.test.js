import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, api, login, resetDb } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

const six = {
  receivername: 'Sáng', receiverphone: '0987654321', receiveraddress: 'KTX B3, Hai Bà Trưng, Hà Nội',
  parceldescription: 'Áo', weight: 0.5, codamount: 0,
};

test('compact shipment, quantity, price and COD follow-ups work on the six-field form', async () => {
  const token = await login('shop.an');
  const client = api({ai:{enabled:true,provider:'fake',userRpm:100,shopRpm:100}});
  const turn = async (text, context = {}) => (await client.post('/api/ai/shipment-draft')
    .set('Authorization', 'Bearer ' + token).send({ text, context }).expect(200)).body.data;
  const first = await turn('gui2aochoAn');
  assert.equal(first.fields.receivername, 'An');
  const more = await turn('thêm 1 áo', first.fields);
  assert.equal(more.fields.parceldescription, '3 áo');
  const price = await turn('giá hàng', more.fields);
  const answered = await turn('100k', { fields: price.fields, ...price.turn });
  assert.equal(answered.turn.goodsPrice, 100000);
  assert.equal(answered.fields.codamount, undefined);
  const cod = await turn('thu hộ', answered.context);
  const result = await turn('80k', cod.context);
  assert.equal(result.fields.codamount, 80000);
  assert.equal(result.fields.parceldescription, '3 áo');
  assert.equal(result.turn.goodsPrice, 100000);
});

test('a connection error returns a local draft and a visible warning', async () => {
  const token = await login('shop.an');
  const client = api({ai:{enabled:true,provider:'gemini',keyMode:'server',
    readShipment:async()=>{throw Object.assign(new Error('offline'),{code:'ENETUNREACH'});}}});
  const { body: { data } } = await client.post('/api/ai/shipment-draft')
    .set('Authorization','Bearer '+token).send({text:'Gửi cho An, 2 áo, thu 10tr',context:{}}).expect(200);
  assert.equal(data.fields.codamount, 10000000);
  assert.ok(data.issues.some(i=>i.code==='RULE_FALLBACK'));
});

test('edits change just one field, reject ambiguous amounts and never trigger a save', async () => {
  const token = await login('shop.an');
  let calls = 0;
  const client = api({ ai: { enabled: true, provider: 'gemini', userRpm: 100, shopRpm: 100,
    readShipment: async () => { calls++; throw Error('Unexpected Gemini call'); } } });
  const turn = async (text, context = six) => (await client.post('/api/ai/shipment-draft')
    .set('Authorization', 'Bearer ' + token).send({ text, context }).expect(200)).body.data;
  const count = async () => (await pool.query('SELECT count(*) FROM shipments')).rows[0].count;
  const before = await count();
  for (const [text, key, value] of [
    ['Đổi thu hộ thành 420k.', 'codamount', 420000],
    ['Sửa COD còn 1 triệu 2', 'codamount', 1200000],
    ['Đổi SĐT thành +84 912 345 678', 'receiverphone', '0912345678'],
    ['Sửa tên người nhận thành Lê Thùy Dương', 'receivername', 'Lê Thùy Dương'],
    ['Đổi địa chỉ giao hàng sang 12 Phố Huế, Hà Nội', 'receiveraddress', '12 Phố Huế, Hà Nội'],
    ['Cập nhật khối lượng: 1,25 kg', 'weight', 1.25],
    ['Đổi hàng thành 2 bộ quần áo', 'parceldescription', '2 bộ quần áo'],
  ]) {
    const draft = await turn(text);
    assert.deepEqual(draft.fields, { ...six, [key]: value }, text);
    assert.equal(draft.nextField, null);
  }
  const unclear = await turn('Đổi thu hộ thành 100k hoặc 200k');
  assert.equal(unclear.nextField, 'codamount');
  assert.equal(unclear.fields.codamount, six.codamount);
  assert.equal(unclear.issues[0].blocking,true);
  assert.equal((await turn('450k', {fields:unclear.fields,...unclear.turn})).fields.codamount, 450000);
  assert.equal((await turn('Sửa số điện thoại thành 0912')).nextField, 'receiverphone');
  assert.equal((await turn('Sửa cân nặng thành 505g')).fields.weight, 0.51);
  assert.equal((await turn('Đổi địa chỉ thành 10 đường A')).nextField, 'receiveraddress');
  assert.equal((await turn('Xác nhận tạo vận đơn')).review, true);
  assert.deepEqual((await turn('Tạo đơn mới')).fields, {});
  assert.equal(calls, 0);
  assert.equal(await count(), before);
});

test('six-field order uses the authenticated shop, warehouse measures and reprices', async () => {
  const shop = await as('shop.an');
  const endpoint = '/api/shipments';
  for (const field of Object.keys(six)) await shop.post(endpoint).send({ ...six, [field]: undefined }).expect(422);
  await shop.post(endpoint).send({ ...six, receiveraddress: 'Chưa rõ tỉnh' }).expect(422);
  const { body: { data: quote } } = await shop.post(endpoint+'/quote').send({ receiveraddress:six.receiveraddress, weight:six.weight }).expect(200);
  assert.equal(quote.fee, 15000);
  const create = () => shop.post(endpoint).set('Idempotency-Key', 'quick-six').send({ ...six, quoteid:quote.quoteid, sendername:'Other', shopcode:'SHOP002', actualweight:999 });
  const { body: { data: order } } = await create().expect(201);
  assert.equal((await create().expect(201)).body.data.shipmentcode, order.shipmentcode);
  assert.equal(order.sendername, 'Cửa hàng An Nhiên');
  assert.equal(order.senderphone, '0900000001');
  assert.equal(order.pickupaddress, order.senderaddress);
  assert.equal(order.deliveryaddress, six.receiveraddress);
  assert.equal(order.pickupprovincecode, 'HN');
  assert.equal(order.deliveryprovincecode, 'HN');
  assert.equal(order.estimatedshippingfee, quote.fee);
  assert.equal(order.shippingfeepayer, 'SHOP');
  assert.equal(order.declaredvalue, 0);
  const edit = {receivername:six.receivername, receiverphone:six.receiverphone, receiveraddress:'45 Hoàng Diệu, Đà Nẵng'};
  const edited=(await shop.patch(endpoint+'/'+order.shipmentcode).send(edit).expect(200)).body.data;
  assert.equal(edited.deliveryprovincecode, 'DN');
  assert.equal(edited.deliveryaddress, edit.receiveraddress);
  assert.equal(edited.estimatedshippingfee, 25000);
  await shop.patch(endpoint+'/'+order.shipmentcode).send({...edit, receiveraddress:six.receiveraddress}).expect(200);
  const parcel = order.parcels[0];
  for (const key of ['length', 'width', 'height', 'actualweight']) assert.equal(parcel[key], null);
  const { body: {data:task} } = await (await as('dieuphoi')).post('/api/pickup-tasks')
    .send({ shipmentcode:order.shipmentcode, assignedusercode:'U003', sourcefacilitycode:'HN01' }).expect(201);
  const picker=await as('layhang'), wh=await as('kho.hn');
  await picker.post('/api/pickup-tasks/'+task.pickuptaskcode+'/result').send({pickupresult:'SUCCESS'}).expect(200);
  await picker.post('/api/pickup-tasks/'+task.pickuptaskcode+'/handover').expect(200);
  const receipt = {parcelcode:parcel.parcelcode,facilitycode:'HN01',pickuptaskcode:task.pickuptaskcode};
  for (const measurementreason of ['BULKY','MISMATCH']) {
    await wh.post('/api/receipts').send({...receipt, measurementreason}).expect(422);
    await wh.post('/api/receipts').send({...receipt, measurementreason, actualweight:0.5}).expect(422);
    for (const missing of ['actualweight','actuallength','actualwidth','actualheight']) {
      const partial = {...receipt, measurementreason, actualweight:0.5, actuallength:50, actualwidth:20, actualheight:20};
      delete partial[missing];
      await wh.post('/api/receipts').send(partial).expect(422);
    }
  }
  await wh.post('/api/receipts').send({...receipt, actualwidth:10}).expect(422);
  await wh.post('/api/receipts').send(receipt).expect(201);
  const measure='/api/parcels/'+parcel.parcelcode+'/measure';
  const size = {actualweight:0.5,actuallength:50,actualwidth:20,actualheight:20};
  await shop.post(measure).send(size).expect(403);
  await wh.post(measure).send(size).expect(200);
  const updated=(await shop.get(endpoint+'/'+order.shipmentcode).expect(200)).body.data;
  assert.equal(updated.estimatedshippingfee, 15000);
  assert.equal(updated.actualshippingfee, 24000);
  assert.equal(updated.parcels[0].actuallength,50);
});

test('missing shop profile or ambiguous service area cannot create a shipment', async () => {
  const shop = await as('shop.an');
  await shop.post('/api/shipments').send({ ...six, receiveraddress:'Quận 1, TP.HCM, Hà Nội' }).expect(422);
  await pool.query("UPDATE shops SET contactphone=null WHERE shopcode='SHOP001'");
  try {
    const res=await shop.post('/api/shipments').send(six).expect(422);
    assert.match(res.body.error.message, /Hồ sơ Shop/);
  } finally {
    await pool.query("UPDATE shops SET contactphone='0900000001' WHERE shopcode='SHOP001'");
  }
});

test('agent remembers the six answers, checks the area and asks for explicit COD without saving', async () => {
  const token = await login('shop.an');
  const app = api({ai:{enabled:true,provider:'fake',userRpm:100,shopRpm:100}});
  const count = async () => (await pool.query('SELECT count(*) FROM shipments')).rows[0].count;
  const start = await count();
  const turn = async (text, context={}) => (await app.post('/api/ai/shipment-draft')
    .set('Authorization','Bearer '+token).send({text,context}).expect(200)).body.data;
  let draft=await turn('Sáng, Ký túc xá B3 Bách Khoa, một cái ôm, 1 triệu 2');
  for (const [field,answer] of [['receiverphone','0987654321'],['receiveraddress','Hà Nội'],['weight','500g'],['codamount','1tr2']]) {
    assert.equal(draft.nextField, field);
    assert.ok(draft.question);
    draft = await turn(answer, draft.fields);
  }
  assert.equal(draft.nextField,null);
  assert.deepEqual(draft.fields,{...six,receiveraddress:'Ký túc xá B3 Bách Khoa, Hà Nội',parceldescription:'một cái ôm',codamount:1200000});
  const noCod=await turn('không thu hộ',{...six,codamount:undefined});
  assert.equal(noCod.fields.codamount,0);
  assert.equal(noCod.question,null);
  const oneShot = await turn('Sáng, 0987654321, KTX B3, Hai Bà Trưng, Hà Nội, Áo, 0,5 kg, COD 1tr2');
  assert.equal(oneShot.nextField,null);
  assert.deepEqual(oneShot.fields, {...six,codamount:1200000});
  const corrected = await turn('Đổi thu hộ thành 420k', oneShot.fields);
  assert.deepEqual(corrected.fields, {...six,codamount:420000});
  assert.equal(corrected.nextField, null);
  const uncertain = await turn('Sáng, 0987654321, KTX B3, Hai Bà Trưng, Hà Nội, Áo, 0,5 kg, COD 100k, COD 200k');
  assert.equal(uncertain.nextField,'codamount');
  const invalid = await turn('chưa rõ', uncertain.fields);
  assert.deepEqual(invalid.fields, uncertain.fields);
  const fresh=await turn('Tạo đơn', draft.fields);
  assert.equal(fresh.nextField,'receivername');
  assert.deepEqual(fresh.fields,{});
  let current=fresh;
  for (const [key, value] of Object.entries(six)) {
    assert.equal(current.nextField,key);
    current=await turn(key==='weight' ? '500g' : String(value), current.fields);
  }
  assert.deepEqual(current.fields,six);
  assert.equal(current.nextField,null);
  assert.equal(await count(),start);
});
