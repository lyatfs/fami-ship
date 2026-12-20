import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQuotaGuard, nextPacificMidnight, quotaHttpResponse } from '../src/modules/ai/quota.js'
async function fixture(t) { const dir = await mkdtemp(join(tmpdir(),'fami-quota-')); t.after(() => rm(dir,{recursive:true,force:true})); return join(dir,'state.json') }
test('402 survives a new guard and never calls provider again', async t => {
  const path = await fixture(t)
  await assert.rejects(createQuotaGuard({path}).run(async () => { throw {status:402} }), {code:'AI_CREDITS_EXHAUSTED'})
  let called = false
  await assert.rejects(createQuotaGuard({path}).run(async () => { called=true }), {code:'AI_CREDITS_EXHAUSTED'})
  assert.equal(called,false)
  assert.equal((await createQuotaGuard({path}).status()).available,false)
})
test('structured daily quota waits until Pacific reset', async t => {
  const path = await fixture(t); let clock = Date.parse('2026-07-01T12:00:00Z')
  const guard = createQuotaGuard({path,now:()=>clock})
  await assert.rejects(guard.run(async()=>{throw {status:429,message:JSON.stringify({error:{details:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel'}]}})}}),{code:'AI_QUOTA_EXHAUSTED'})
  assert.equal((await guard.status()).retryAt,'2026-07-02T07:00:00.000Z')
  clock=Date.parse('2026-07-02T07:00:00Z'); assert.equal(await guard.run(async()=>42),42)
})
test('generic 429 cools down; unrelated errors are not quota', async t => {
  const path = await fixture(t); let clock=0; const guard=createQuotaGuard({path,now:()=>clock})
  await assert.rejects(guard.run(async()=>{throw {status:429,message:'daily appears only in untrusted prose'}}),{code:'AI_RATE_LIMITED'})
  clock=60_000; const failure=new Error('network'); await assert.rejects(guard.run(async()=>{throw failure}),error=>error===failure)
  assert.equal((await guard.status()).available,true)
})
test('parallel worker is refused while first owns the lock', async t => {
  const path=await fixture(t); let release, entered
  const started=new Promise(r=>entered=r)
  const first=createQuotaGuard({path}).run(()=>{entered();return new Promise(r=>release=r)})
  await started
  await assert.rejects(createQuotaGuard({path}).run(async()=>0),{code:'AI_QUOTA_BUSY'})
  release(1); assert.equal(await first,1)
})
test('corrupt state and stale lock fail closed', async t => {
  const path=await fixture(t); await writeFile(path,'broken')
  await assert.rejects(createQuotaGuard({path}).run(async()=>assert.fail('provider called')),{code:'AI_QUOTA_STORE_UNAVAILABLE'})
  await writeFile(path+'.lock','')
  await assert.rejects(createQuotaGuard({path}).run(async()=>assert.fail('provider called')),{code:'AI_QUOTA_BUSY'})
})
test('winter reset and safe HTTP contract',()=>{
  assert.equal(nextPacificMidnight(Date.parse('2026-12-20T12:00:00Z')),'2026-12-21T08:00:00.000Z')
  const result=quotaHttpResponse({code:'AI_QUOTA_EXHAUSTED',message:'secret provider payload'})
  assert.equal(result.status,429); assert.equal(result.body.error.manualEntryAllowed,true)
  assert.ok(!JSON.stringify(result).includes('secret provider payload'))
})
for(const state of [{version:1},{version:1,block:false},{version:1,block:{code:'AI_CREDITS_EXHAUSTED',retryAt:'2099-01-01'}}])test('reject malformed quota state '+JSON.stringify(state),async t=>{
 const path=await fixture(t);await writeFile(path,JSON.stringify(state))
 await assert.rejects(createQuotaGuard({path}).run(async()=>assert.fail('provider called')),{code:'AI_QUOTA_STORE_UNAVAILABLE'})
})
test('status reports orphan lock',async t=>{
 const path=await fixture(t);await writeFile(path+'.lock','')
 assert.equal((await createQuotaGuard({path}).status()).code,'AI_QUOTA_BUSY')
})
