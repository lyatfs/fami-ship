import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVietnameseAmount} from '../src/modules/ai/money.js';
import {createShipmentReader} from '../src/modules/ai/reader.js';
import {parts} from '../src/modules/ai/extractor.js';
const raw={intent:'CREATE_ONE',...Object.fromEntries(parts.map(k=>[k,null])),ambiguous:[]};
const read=(text,fields)=>createShipmentReader({extract:async()=>({...raw,...fields})})(text);
for(const phrase of ['COD 1tr2','1tr2 cod','thu hộ 1 triệu 2','thu ho 1,2tr','COD 1.2 triệu','thu hộ giúp mình 1tr200k','COD 1 triệu 200 nghìn','COD 1.200.000đ','Thu hộ 1200k','COD 1.200k','COD 1,200,000 VND'])test('colloquial COD: '+phrase,async()=>{
 const result=await read('Gửi An 2 áo, '+phrase,{receiverName:'An',goodsText:'2 áo',codText:phrase});
 assert.equal(result.fields.codamount,1200000);
});
for(const [phrase,value]of [['COD 2tr5',2500000],['COD 1tr05',1050000],['COD 1tr005',1005000],['COD 12,5k',12500],['ko thu hộ',0],['k cod',0],['COD 0đ',0]])test('amount '+phrase,async()=>assert.equal((await read(phrase,{codText:phrase})).fields.codamount,value));
test('distinct prices are never treated as COD',async()=>{
 const result=await read('Giá áo 1tr2, ship 30k, khai giá 1tr5, COD 800k',{codText:'COD 800k',declaredText:'khai giá 1tr5'});
 assert.equal(result.fields.codamount,800000);assert.equal(result.fields.declaredvalue,1500000);
});
test('a recipient named Tâm does not make a precise amount approximate', async () => {
  const result = await read('Gửi Tâm, COD 450k', { receiverName: 'Tâm', codText: 'COD 450k' });
  assert.equal(result.fields.codamount, 450000);
});
for(const [text,fragment]of [
 ['1 triệu 2','1 triệu 2'],['Giá hàng 1tr2','Giá hàng 1tr2'],['COD -1tr2','COD -1tr2'],
 ['COD 1tr2 hoặc 1tr5','COD 1tr2'],['COD 1tr2 đổi lại 900k','COD 1tr2'],['COD tầm 1tr2','COD tầm 1tr2'],
 ['COD 1tr2','COD 1tr'],['COD 1tr2','COD 1'],['-1tr2 cod','1tr2 cod'],['COD 1tr2 triệu','COD 1tr2'],['không COD 1tr2','COD 1tr2'],
 ['COD 1tr2, COD 1tr5','COD 1tr2']
])test('ambiguous or truncated: '+text+' / '+fragment,async()=>assert.equal((await read(text,{codText:fragment})).fields.codamount,undefined));
test('provider ambiguity is respected even for a recognizable amount',async()=>assert.equal((await read('COD 1tr2',{codText:'COD 1tr2',ambiguous:['codText']})).fields.codamount,undefined));
for(const amount of ['100tr','1tr2000','1,2tr3','1tr-2','1e6','NaN','1 củ','1 chai','-1tr2'])test('unsupported amount '+amount,()=>assert.equal(parseVietnameseAmount(amount),undefined));
