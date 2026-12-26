import {z} from 'zod';
import {fieldsSchema} from './service.js';
import {parseVietnameseAmount} from './money.js';
export const contextSchema=z.strictObject({retryField:z.enum(['receivername','receiverphone','receiveraddress','parceldescription','weight','codamount']).optional(),fields:fieldsSchema.extend({deliveryaddress:z.string().max(1000).optional(),receiverprovincecode:z.string().max(100).optional(),receiverdistrictcode:z.string().max(100).optional()}).default({}),pending:z.enum(['cod','price','address']).nullable().default(null),goodsPrice:z.number().int().nonnegative().max(99999999).optional()});
const fold=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').trim();
export function prepareTurn(text,previous){
 const context=contextSchema.parse(previous||{}),fields={...context.fields};let goodsPrice=context.goodsPrice,pending=context.pending;
 const f=fold(text).replace(/[.!?]+$/, '');let handled=false,review=false,question=null;
 if(/^(?:luu(?: luon| don| lai)?(?: di)?|xac nhan(?: tao (?:van )?don)?|gui di|chot don|dong y|ok|tao don)$/.test(f)){handled=true;review=true;question='Hãy kiểm tra biểu mẫu rồi bấm xác nhận để tạo đơn.';}
 else if(/^(?:gia hang|gia san pham|nhap gia|hoi gia)$/.test(f)){pending='price';handled=true;question='Giá hàng là bao nhiêu? (Không phải tiền thu hộ.)';}
 else if(/^(?:thu ho|cod|nhap cod|tien thu ho)$/.test(f)){pending='cod';handled=true;question='Cần thu hộ bao nhiêu tiền?';}
 else if(pending && parseVietnameseAmount(text)!==undefined && pending!=='address'){
 const value=parseVietnameseAmount(text);if(pending==='cod')fields.codamount=value;else goodsPrice=value;pending=null;handled=true;
 }
 const qty=f.match(/^(them|doi thanh)\s+(\d+|mot|hai|ba)\s+(?:chiec\s+)?(ao|sach|quan)$/);
 if(!handled&&qty){handled=true;const n=Number(qty[2])||({mot:1,hai:2,ba:3}[qty[2]]);const old=fold(fields.parceldescription||'').match(/^(\d+)\s+(?:chiec\s+)?(ao|sach|quan)$/);if(old&&old[2]===qty[3])fields.parceldescription=(qty[1]==='them'?Number(old[1])+n:n)+' '+({ao:'áo',quan:'quần',sach:'sách'}[qty[3]]);else question='Bạn muốn sửa số lượng mặt hàng nào? Hãy mô tả lại hàng hóa.';}
 if(!handled&&pending==='address'&&!/\b(?:gui|cod|gia|them|doi|luu)\b/.test(f)){
 handled=true;if(/\d/.test(f)&&f.length>=10){fields.receiveraddress=text;pending=null;}else question='Vui lòng nhập địa chỉ đầy đủ: số nhà/phòng, đường, phường và tỉnh/thành.';
 }
 let source=text;
 const compact=text.match(/^gui(\d+)(ao|sach|quan)cho(.+)$/i);
 const prose=text.match(/^[Gg]ửi cho (.+?) (một|hai|ba|\d+) (?:chiếc )?(áo|sách|quần)[.!]?$/);
 if(compact)source='Gửi cho '+compact[3]+', '+compact[1]+' '+({ao:'áo',sach:'sách',quan:'quần'}[compact[2].toLowerCase()]);
 if(prose)source='Gửi cho '+prose[1]+', '+(({một:1,hai:2,ba:3}[prose[2]])||prose[2])+' '+prose[3];
 const addressUnknown=/\bktbbk\b/.test(f);
 if(addressUnknown){pending='address';question='“ktbbk” là địa chỉ nào? Vui lòng ghi rõ số phòng/nhà, đường và tỉnh/thành.';}
 return {source,handled,fields,goodsPrice,pending,question,review,addressUnknown};
}
export function finishTurn(turn,draft){
 const fields={...turn.fields,...(draft.status==='DRAFT'?draft.fields:{})};
 if(turn.addressUnknown){delete fields.receiveraddress;delete fields.deliveryaddress;delete fields.receiverprovincecode;delete fields.receiverdistrictcode;}
 const context={fields,pending:turn.pending,...(turn.goodsPrice!==undefined?{goodsPrice:turn.goodsPrice}:{})};
 return {...draft,status:draft.status==='SPLIT_REQUIRED'?'SPLIT_REQUIRED':Object.keys(fields).length||turn.handled||turn.question?'DRAFT':draft.status,fields,context,question:turn.question,review:turn.review,goodsPrice:turn.goodsPrice};
}
