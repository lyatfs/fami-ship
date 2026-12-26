import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {api,login,resetDb} from './helpers.js';
import {pool} from '../src/db.js';
import {decryptKey,fingerprint} from '../src/modules/ai/credentials.js';
import { parts } from '../src/modules/ai/schema.js';
const secret='1'.repeat(64),keyA='AIza-test-key-account-a-1234567890',keyB='AIza-test-key-account-b-0987654321';
const settings={enabled:true,provider:'gemini',keyMode:'user',encryptionKey:secret,userRpm:100,shopRpm:100};
const seen=[];
const reader=async(text,signal,key)=>{seen.push(key);return {status:'DRAFT',fields:{receivername:'An'},issues:[]};};
const app=()=>api({ai:{...settings,readShipment:reader}});
let an,moc,admin;
const auth=(request,token=an)=>request.set('Authorization','Bearer '+token);
const save=(client,key,token=an)=>auth(client.put('/api/ai/credential'),token).send({apiKey:key,provider:key.startsWith('sk-')?'openai':'gemini'});
const draft=(client,token=an)=>auth(client.post('/api/ai/shipment-draft'),token).send({text:'Gửi An'});
before(async()=>{await resetDb();an=await login('shop.an');moc=await login('shop.moc');admin=await login('quantri');});
after(()=>pool.end());
test('credentials require auth, Shop and strict input without echoing secrets',async()=>{
 await app().put('/api/ai/credential').send({apiKey:keyA}).expect(401);
 await save(app(),keyA,admin).expect(403);
 await auth(app().put('/api/ai/credential')).send({apiKey:keyA,usercode:'U999'}).expect(422);
 await save(app(),'short').expect(422);
 assert.equal((await auth(app().get('/api/ai/status')).expect(200)).body.data.code,'AI_KEY_REQUIRED');
 await draft(app()).expect(422);assert.equal(seen.length,0);
});
test('encrypted keys bind to owner, survive fresh app and never use server fallback',async()=>{
 const result=await save(app(),keyA).expect(200);assert.equal(result.body.data.lastFour,keyA.slice(-4));assert.ok(!JSON.stringify(result.body).includes(keyA));
 const row=(await pool.query('SELECT * FROM ai_user_credentials')).rows[0];
 assert.ok(!row.encryptedkey.includes(keyA));assert.equal(decryptKey(row.encryptedkey,row.usercode,secret),keyA);
 assert.throws(()=>decryptKey(row.encryptedkey,'someone-else',secret));assert.throws(()=>decryptKey(row.encryptedkey,row.usercode,'2'.repeat(64)));
 const status=await auth(app().get('/api/ai/status')).expect(200);assert.equal(status.body.data.available,true);assert.ok(!JSON.stringify(status.body).includes(keyA));
 await draft(app()).expect(200);assert.equal(seen.at(-1),keyA);
 assert.equal((await auth(app().get('/api/ai/status'),moc)).body.data.code,'AI_KEY_REQUIRED');await draft(app(),moc).expect(422);
 await save(app(),keyB,moc).expect(200);await draft(app(),moc).expect(200);assert.equal(seen.at(-1),keyB);
 await draft(app()).expect(200);assert.equal(seen.at(-1),keyA);
});
test('quota isolates keys, shares identical keys and survives delete/resave',async()=>{
 const exhausted=api({ai:{...settings,readShipment:async()=>{throw Object.assign(new Error('rate limit'),{status:429});}}});
 await draft(exhausted).expect(429);
 assert.equal((await auth(app().get('/api/ai/status'))).body.data.code,'AI_RATE_LIMITED');await draft(app(),moc).expect(200);
 await auth(app().delete('/api/ai/credential')).expect(200);await draft(app()).expect(422);
 await save(app(),keyA).expect(200);await draft(app()).expect(429);
 await save(app(),keyA,moc).expect(200);await draft(app(),moc).expect(429);
 await save(app(),keyB,moc).expect(200);await draft(app(),moc).expect(200);
 assert.equal((await pool.query('SELECT reason FROM ai_quota WHERE provider=$1',[fingerprint(keyA,'gemini')])).rows[0].reason,'AI_RATE_LIMITED');
});
test('missing encryption config and provider rejection do not reveal secrets',async()=>{
 const broken=api({ai:{...settings,encryptionKey:'',readShipment:reader}});
 const saveError=await save(broken,keyB).expect(503);assert.ok(!JSON.stringify(saveError.body).includes(keyB));
 const rejected=api({ai:{...settings,readShipment:async()=>{throw Object.assign(new Error('provider echoed '+keyB),{status:403});}}});
 const response=await draft(rejected,moc).expect(502);assert.equal(response.body.error.code,'AI_PROVIDER_REJECTED');assert.ok(!JSON.stringify(response.body).includes(keyB));
});

test('the Gemini SDK uses the signed-in Shop key and never sends the phone number', async t => {
  const client = api({ ai: { ...settings, apiKey: 'server-key-must-not-be-used', model: 'test' } });
  await save(client, keyB, moc).expect(200);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const masked = JSON.parse(init.body).contents[0].parts[0].text;
    calls.push({ key: new Headers(init.headers).get('x-goog-api-key'), masked });
    const raw = { intent: 'CREATE_ONE', ...Object.fromEntries(parts.map(k => [k, null])),
      ambiguous: [], receiverName: 'An', phoneRef: masked.match(/\[TEL_[a-f0-9-]+\]/)?.[0], codText: 'COD 1tr2' };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(raw) }] } }] });
  });
  const result = await auth(client.post('/api/ai/shipment-draft'), moc)
    .send({ text: 'Gửi cho An, 0987654321, COD 1tr2', context: {} }).expect(200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, keyB);
  assert.doesNotMatch(calls[0].masked, /0987654321/);
  assert.equal(result.body.data.fields.receiverphone, '0987654321');
  assert.equal(result.body.data.fields.codamount, 1200000);
});

test('OpenAI uses the signed-in Shop key and masked message without sending history', async t => {
  const key = 'sk-test-example-account-1234567';
  const client = api({ ai: settings });
  await save(client, key, moc).expect(200);
  const status = await auth(client.get('/api/ai/status'), moc).expect(200);
  assert.equal(status.body.data.provider, 'openai');
  assert.equal(status.body.data.available, true);
  let sent;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    sent = { url, key: init.headers.Authorization, body };
    const raw = { intent:'CREATE_ONE', ...Object.fromEntries(parts.map(k => [k, null])), ambiguous: [],
      receiverName:'An', phoneRef:body.input.match(/\[TEL_[a-f0-9-]+\]/)?.[0], codText:'thu 10tr' };
    return Response.json({status:'completed', output:[{type:'message', content:[{type:'output_text',text:JSON.stringify(raw)}]}]});
  });
  const response = await auth(client.post('/api/ai/shipment-draft'), moc).send({
    text: 'Gửi cho An, 0987654321, thu 10tr', context: { fields: {}, pending: null },
    history: [{role:'user',content:'unrelated-old-message'}],
  }).expect(200);
  assert.equal(sent.url, 'https://api.openai.com/v1/responses');
  assert.equal(sent.key, 'Bearer ' + key);
  assert.equal(sent.body.store, false);
  assert.doesNotMatch(JSON.stringify(sent.body), /0987654321|unrelated-old-message/);
  assert.equal(response.body.data.fields.receiverphone, '0987654321');
  assert.equal(response.body.data.fields.codamount, 10000000);
});
