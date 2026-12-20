import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGeminiExtractor } from '../src/modules/ai/extractor.js'
const raw={intent:'CREATE_ONE',receiverName:'An',phoneRef:null,addressText:null,provinceText:null,districtText:null,goodsText:null,weightText:null,dimensionsText:null,codText:null,declaredText:null,feePayerText:null,ambiguous:[]}
const make=generateContent=>createGeminiExtractor({apiKey:'fake-test-only',model:'fake-model',client:{models:{generateContent}},quotaGuard:{run:fn=>fn(),status:async()=>({available:true})}})
test('extractor sends schema/system prompt and preserves AbortSignal',async()=>{
 const signal=new AbortController().signal
 const extract=make(async request=>{assert.equal(request.config.responseMimeType,'application/json');assert.equal(request.config.responseJsonSchema.additionalProperties,false);assert.equal(request.config.abortSignal,signal);return {candidates:[{finishReason:'STOP'}],text:JSON.stringify(raw)}})
 assert.equal((await extract('An',signal)).receiverName,'An')
})
for(const [label,result,code] of [
 ['broken JSON',{candidates:[{finishReason:'STOP'}],text:'{'},'AI_INVALID_OUTPUT'],
 ['empty',{candidates:[],text:''},'AI_NO_USABLE_OUTPUT'],
 ['incomplete',{candidates:[{finishReason:'MAX_TOKENS'}],text:'{}'},'AI_NO_USABLE_OUTPUT'],
 ['invented',{candidates:[{finishReason:'STOP'}],text:JSON.stringify({...raw,receiverName:'Bình'})},'UNSUPPORTED_FRAGMENT'],
 ['extra field',{candidates:[{finishReason:'STOP'}],text:JSON.stringify({...raw,extra:1})},'AI_INVALID_OUTPUT']
])test(label,async()=>assert.rejects(make(async()=>result)('An'),new RegExp(code)))
test('already aborted request never reaches provider',async()=>{
 const controller=new AbortController();controller.abort();let calls=0
 await assert.rejects(make(async()=>{calls++})('An',controller.signal),{name:'AbortError'});assert.equal(calls,0)
})
test('provider timeout propagates once, no retry',async()=>{
 let calls=0;const timeout=Object.assign(new Error('timeout'),{name:'TimeoutError'})
 await assert.rejects(make(async()=>{calls++;throw timeout})('An'),e=>e===timeout);assert.equal(calls,1)
})