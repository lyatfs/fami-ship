import { COD_MAX } from '../../lib/shipment-input.js';
// Deterministic conversion after Gemini identifies the original labelled fragment.
// Never infer COD from an unlabelled price.
const fold=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').trim().replace(/\s+/g,' ');
export function parseVietnameseAmount(input) {
  const text=fold(input).replace(/\s*(?:vnd|dong|d)$/,'').trim();
  let amount;
  const million=text.match(/^(\d+)(?:[.,](\d{1,3}))?\s*(?:trieu|tr)(?:\s*(\d{1,3})(?:\s*(k|nghin|ngan))?)?$/);
  if(million){
    if(million[2]?.length===3 || (million[2]&&million[3]))return;
    const fraction=million[2]||(!million[4]?million[3]:null);
    amount=Number(million[1])*1000000+(million[4]?Number(million[3])*1000:Number((fraction||'').padEnd(6,'0')));
  }else{
    const groupedThousands=text.match(/^(\d{1,3}(?:\.\d{3})+)\s*(?:k|nghin|ngan)$/);
    const thousand=text.match(/^(\d+)(?:[.,](\d{1,3}))?\s*(?:k|nghin|ngan)$/);
    if(groupedThousands)amount=Number(groupedThousands[1].replaceAll('.',''))*1000;
    else if(thousand)amount=Number(thousand[1])*1000+Number((thousand[2]||'').padEnd(3,'0'));
    else if(/^\d{1,3}(?:\.\d{3})+$/.test(text)||/^\d{1,3}(?:,\d{3})+$/.test(text))amount=Number(text.replace(/[.,]/g,''));
    else if(/^\d+$/.test(text)){
      amount=Number(text);
    }
  }
  if (amount > 0 && amount < 10000 && /^[\d.,]+$/.test(fold(input))) return;
  if(Number.isSafeInteger(amount)&&amount>=0&&amount<=COD_MAX)return amount;
}
export function parseLabelledMoney(fragment,label) {
  if(!fragment)return;
  const text=fold(fragment);
  if(label==='cod'&&/^(?:khong|ko|k)\s*(?:thu ho|(?:thu\s+)?cod)$/.test(text))return 0;
  const tag=label==='cod'?'(?:tien\\s+)?(?:thu ho|(?:thu\\s+)?cod)(?:\\s+giup\\s+(?:minh|toi|em))?':'(?:khai gia|gia tri khai bao)';
  const prefix=text.match(new RegExp('^'+tag+'\\s*[:=]?\\s*(.+)$'));
  const suffix=label==='cod'?text.match(new RegExp('^(.+?)\\s+'+tag+'$')):null;
  const amount=(prefix||suffix)?.[1];
  return amount===undefined?undefined:parseVietnameseAmount(amount);
}
