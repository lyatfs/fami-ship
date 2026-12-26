import {parts} from './extractor.js';
import {createShipmentReader} from './reader.js';
const fold=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
export function ruleExtract(text){
 const raw={intent:'CREATE_ONE',...Object.fromEntries(parts.map(k=>[k,null])),ambiguous:[]};
 // Fold each character separately and retain source offsets for exact fragments.
 let flat='',map=[];for(let i=0;i<text.length;i++){const f=fold(text[i]);for(const c of f){flat+=c;map.push(i);}}
 const capture=(re,group=0)=>{const m=re.exec(flat);if(!m)return null;const start=m.index+(group?m[0].indexOf(m[group]):0);return text.slice(map[start],map[start+m[group].length-1]+1);};
 raw.receiverName=capture(/\b(?:gui|giao)(?:\s+cho)?\s+([^,;\n]+?)(?=\s+(?:o|tai|sdt|dc|dia chi)\b|[,;\n]|$)/,1);
 raw.phoneRef=text.match(/\[TEL_[a-f0-9-]+\]/)?.[0]||null;
 const clauses=text.split(/[,;\n]/).map(x=>x.trim().replace(/[.!?]+$/, '')).filter(Boolean);
 const assign=(key,values)=>{if(values.length===1)raw[key]=values[0];else if(values.length>1)raw.ambiguous.push(key);};
 assign('codText',clauses.filter(x=>/\b(?:cod|thu ho)\b/.test(fold(x))));
 assign('declaredText',clauses.filter(x=>/\b(?:khai gia|gia tri khai bao)\b/.test(fold(x))));
 raw.weightText=capture(/\b(?:nang\s+)?\d+(?:[.,]\d+)?\s*(?:kg|g)\b/);
 raw.dimensionsText=capture(/\b(?:d\s*[x×]\s*r\s*[x×]\s*c\s*)?\d+\s*[x×]\s*\d+\s*[x×]\s*\d+\s*cm\b/);
 raw.feePayerText=capture(/\b(?:nguoi nhan|shop) (?:tra|chiu) (?:phi|ship|cuoc)(?: van chuyen)?\b/);
 assign('addressText',clauses.filter(x=>!x.includes('[TEL_')&&!/\b(?:gui|giao|cod|thu ho|khai gia)\b/.test(fold(x))&&/^(?:o |tai |dc |dia chi |\d+\s+(?:ngo|ngach|duong|pho)\b)|\b(?:ha noi|hanoi|ktx|duong|pho|quan|phuong)\b/.test(fold(x))).map(x=>x.replace(/^(?:ở|o|tại|tai|đc|dc|địa chỉ|dia chi)\s*:?\s*/i,'')));
 assign('goodsText',clauses.filter(x=>!x.includes('[TEL_')&&!/\b(?:gui|giao|cod|thu ho|khai gia|dia chi)\b/.test(fold(x))&&/\b(?:ao|quan|sach|giay|hang|banh|tui|hop)\b/.test(fold(x))&&x!==raw.addressText));
 if(!/\b(?:gui|giao|nguoi nhan|cod|thu ho|khai gia|shop tra|cm)\b/.test(flat))raw.intent='OTHER';
 return raw;
}
const read=createShipmentReader({extract:ruleExtract});
export async function readWithRules(text){const result=await read(text);result.issues.push({field:null,code:'RULE_FALLBACK',message:'Chopper đang đọc bằng quy tắc, không dùng API. Hãy kiểm tra thông tin và bổ sung các mục còn thiếu.'});return result;}
