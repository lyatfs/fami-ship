import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeOpenAIExtractor,parts} from '../src/modules/ai/extractor.js';
import {validKey} from '../src/modules/ai/credentials.js';
import {classifyQuota} from '../src/modules/ai/quota.js';
const raw={intent:'CREATE_ONE',...Object.fromEntries(parts.map(k=>[k,null])),ambiguous:[]};
test('provider must match the selected credentials',()=>{
 assert.ok(validKey('openai','sk-proj-example'));
 assert.ok(validKey('gemini','AIza-example'));
 assert.ok(!validKey('openai','sk-ant-example'));
 assert.ok(!validKey('gemini','sk-proj-example'));
});
test('OpenAI uses bearer auth, structured output, no storage and parses response',async()=>{
 const extract=makeOpenAIExtractor({apiKey:'sk-test',fetchImpl:async(url,request)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(request.headers.Authorization,'Bearer sk-test');
 const body=JSON.parse(request.body);assert.equal(body.store,false);assert.equal(body.model,'gpt-6-luna');assert.equal(body.text.format.strict,true);assert.equal(body.input,'gui An');
 return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(raw)}]}]})};
 }});assert.deepEqual(await extract('gui An'),raw);
});
test('OpenAI quota and authentication errors preserve status without leaking provider body',async()=>{
 for(const status of [401,429]){
 const extract=makeOpenAIExtractor({apiKey:'sk-test',fetchImpl:async()=>({ok:false,status,json:async()=>({error:{code:status===429?'insufficient_quota':'invalid_api_key',message:'secret'}})})});
 await assert.rejects(extract('hello'),e=>{assert.equal(e.status,status);assert.ok(!e.message.includes('secret'));if(status===429)assert.equal(classifyQuota(e).code,'AI_CREDITS_EXHAUSTED');return true;});
 }
});
test('OpenAI refuses incomplete or malformed output',async()=>{
 for(const body of [{status:'incomplete',output:[]},{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'oops'}]}]}]){
 const extract=makeOpenAIExtractor({apiKey:'sk-test',fetchImpl:async()=>({ok:true,json:async()=>body})});await assert.rejects(extract('hello'),/AI_NO_USABLE_OUTPUT|AI_INVALID_OUTPUT/);
 }
});
