import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { createQuotaGuard } from '../src/modules/ai/quota.js'
import { createFakeExtractor } from '../src/modules/ai/fake-extractor.js'
const moduleUrl=new URL('../src/modules/ai/quota.js',import.meta.url).href
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'fami-process-'));t.after(()=>rm(dir,{recursive:true,force:true}));return join(dir,'state.json')}
test('quota survives actual child process exit',async t=>{
 const path=await fixture(t)
 const source=`import {createQuotaGuard} from ${JSON.stringify(moduleUrl)}; try { await createQuotaGuard({path:process.argv[1]}).run(async()=>{throw {status:402}}) } catch(e) { if(e.code!=='AI_CREDITS_EXHAUSTED') throw e }`
 await promisify(execFile)(process.execPath,['--input-type=module','-e',source,path])
 await assert.rejects(createQuotaGuard({path}).run(async()=>assert.fail('called')),{code:'AI_CREDITS_EXHAUSTED'})
})
test('crashed worker leaves lock and another process is refused',{timeout:10000},async t=>{
 const path=await fixture(t)
 const source=`import {createQuotaGuard} from ${JSON.stringify(moduleUrl)}; await createQuotaGuard({path:process.argv[1]}).run(()=>{ console.log('LOCKED'); return new Promise(()=>setInterval(()=>{},1000)) })`
 const child=spawn(process.execPath,['--input-type=module','-e',source,path],{stdio:['ignore','pipe','pipe']})
 t.after(()=>{if(child.exitCode===null)child.kill()})
 const ready=await once(child.stdout,'data');assert.match(ready[0].toString(),/LOCKED/)
 const exit=once(child,'exit');child.kill();await exit
 assert.equal((await createQuotaGuard({path}).status()).code,'AI_QUOTA_BUSY')
 await assert.rejects(createQuotaGuard({path}).run(async()=>assert.fail('called')),{code:'AI_QUOTA_BUSY'})
})
test('fake extractor rejects unknown input and respects abort',async()=>{
 const fake=createFakeExtractor([])
 await assert.rejects(fake('unregistered'),/FAKE_FIXTURE_NOT_FOUND/)
 const c=new AbortController();c.abort()
 await assert.rejects(fake('unregistered',c.signal),{name:'AbortError'})
 assert.throws(()=>createFakeExtractor([{maskedText:'x'},{maskedText:'x'}]),/DUPLICATE_FIXTURE/)
})