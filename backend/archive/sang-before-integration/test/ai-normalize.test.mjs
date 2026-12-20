import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalize } from '../src/modules/ai/normalize.js'
import { maskPhones } from '../src/modules/ai/phones.js'
import { createShipmentReader } from '../src/modules/ai/reader.js'
const empty=()=>({intent:'CREATE_ONE',receiverName:null,phoneRef:null,addressText:null,provinceText:null,districtText:null,goodsText:null,weightText:null,dimensionsText:null,codText:null,declaredText:null,feePayerText:null,ambiguous:[]})
const cases=JSON.parse(readFileSync(new URL('../docs/ai/development-cases.json',import.meta.url)))
for(const c of cases)test(c.id+' '+c.text,()=>{
 const result=normalize({...empty(),...c.raw},{text:c.text,maskedText:c.text,phoneMap:new Map()})
 assert.equal(result.status,c.expected.status)
 for(const [key,value] of Object.entries(c.expected.fields))assert.equal(result.fields[key],value,key)
 for(const key of c.expected.absent)assert.equal(key in result.fields,false,key)
})
for(const phone of ['0987654321','0987 654 321','+84 987 654 321'])test('phone '+phone,async()=>{
 const read=createShipmentReader({extract:async text=>{assert.ok(!text.includes(phone));const ref=text.match(/\[TEL_[^\]]+\]/)[0];return {...empty(),receiverName:'An',phoneRef:ref}}})
 assert.equal((await read('Gửi An '+phone)).fields.receiverphone,'0987654321')
})
test('two numbers remain unresolved',()=>{
 const text='An 0987654321, Bình 0912345678';const ctx=maskPhones(text)
 const ref=[...ctx.phoneMap.keys()][0]
 assert.equal(normalize({...empty(),phoneRef:ref},{text,...ctx}).fields.receiverphone,undefined)
})
test('injected marker rejected before provider',async()=>{
 let calls=0;const read=createShipmentReader({extract:async()=>{calls++;return empty()}})
 await assert.rejects(read('[TEL_fake] An'),/INVALID_PHONE_REF/);assert.equal(calls,0)
})
test('invented fragment rejected',()=>assert.throws(()=>normalize({...empty(),receiverName:'Bình'},{text:'An',maskedText:'An',phoneMap:new Map()}),/UNSUPPORTED_FRAGMENT/))
test('extra JSON key rejected',()=>assert.throws(()=>normalize({...empty(),extra:1},{text:'An',maskedText:'An',phoneMap:new Map()})))
test('invalid phone stops before provider',async()=>{
 let calls=0;const read=createShipmentReader({extract:async()=>{calls++;return empty()}})
 await assert.rejects(read('Gửi An 098765432'),/CHECK_PHONE_MANUALLY/);assert.equal(calls,0)
})
for(const text of ['gửi 2 kiện áo','gửi 10 kiện áo'])test('independent split detection '+text,()=>{
 assert.equal(normalize(empty(),{text,maskedText:text,phoneMap:new Map()}).status,'SPLIT_REQUIRED')
})
test('multiple declared values are not silently selected',()=>{
 const text='khai giá 100k, khai giá 200k'
 assert.equal(normalize({...empty(),declaredText:'khai giá 100k'},{text,maskedText:text,phoneMap:new Map()}).fields.declaredvalue,undefined)
})
test('multiple weights are not silently selected',()=>{
 const text='500g hoặc 1kg'
 assert.equal(normalize({...empty(),weightText:'500g'},{text,maskedText:text,phoneMap:new Map()}).fields.weight,undefined)
})

for (const [text,raw,expected] of [
 ['thu ho 450 nghin',{codText:'thu ho 450 nghin'},{codamount:450000}],
 ['khong thu ho',{codText:'khong thu ho'},{codamount:0}],
 ['khai gia 300k',{declaredText:'khai gia 300k'},{declaredvalue:300000}],
 ['nang 500g',{weightText:'nang 500g'},{weight:.5}],
 ['dai 30 cm, rong 20 cm, cao 5 cm',{dimensionsText:'dai 30 cm, rong 20 cm, cao 5 cm'},{length:30,width:20,height:5}],
 ['nguoi nhan tra phi',{feePayerText:'nguoi nhan tra phi'},{shippingfeepayer:'RECEIVER'}]
]) test('unaccented '+text,()=>{
 const result=normalize({...empty(),...raw},{text,maskedText:text,phoneMap:new Map()})
 for(const [key,value] of Object.entries(expected))assert.equal(result.fields[key],value)
})
for(const text of ['gửi hai kiện áo','gui nhieu kien','gửi hai người nhận','giao tới hai địa chỉ'])test('split words '+text,()=>assert.equal(normalize(empty(),{text,maskedText:text,phoneMap:new Map()}).status,'SPLIT_REQUIRED'))
test('sender phone cannot be assigned to receiver',()=>{
 const text='nguoi gui 0987654321, nguoi nhan An';const ctx=maskPhones(text)
 assert.equal(normalize({...empty(),phoneRef:[...ctx.phoneMap.keys()][0]},{text,...ctx}).fields.receiverphone,undefined)
})
for(const [text,raw,absent] of [
 ['shop trả phí hoặc người nhận trả phí',{feePayerText:'shop trả phí'},['shippingfeepayer']],
 ['khai giá 100k sửa thành 200k',{declaredText:'khai giá 100k'},['declaredvalue']],
 ['D×R×C 30×20×5 cm đổi thành 40×30×10 cm',{dimensionsText:'D×R×C 30×20×5 cm'},['length','width','height']]
])test('conflict '+text,()=>{
 const result=normalize({...empty(),...raw},{text,maskedText:text,phoneMap:new Map()})
 for(const key of absent) assert.equal(key in result.fields,false)
})
