import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
let text;
try{text=await readFile('.env','utf8');}catch(error){if(error.code!=='ENOENT')throw error;text=await readFile('.env.example','utf8');}
function set(name,value){const pattern=new RegExp('^'+name+'=.*$','m');text=pattern.test(text)?text.replace(pattern,()=>name+'='+value):text.trimEnd()+'\n'+name+'='+value+'\n';}
const existing=text.match(/^AI_KEY_ENCRYPTION_KEY=(.*)$/m)?.[1]?.trim();
if(existing&&!/^[a-f0-9]{64}$/i.test(existing))throw Error('AI_KEY_ENCRYPTION_KEY hiện có không hợp lệ. Không tự ghi đè để tránh mất quyền đọc khóa đã lưu.');
if(!existing)set('AI_KEY_ENCRYPTION_KEY',randomBytes(32).toString('hex'));
const jwt=text.match(/^JWT_SECRET=(.*)$/m)?.[1]?.trim();
if(!jwt||jwt==='change-me')set('JWT_SECRET',randomBytes(48).toString('base64url'));
set('AI_KEY_MODE','user');set('AI_SHIPMENT_ENABLED','true');set('AI_PROVIDER','gemini');
await writeFile('.env',text,{mode:0o600});
console.log('Đã cấu hình AI với khóa riêng theo tài khoản. Giữ an toàn backend/.env; không đưa lên Git. Khởi động lại backend sau khi chạy migration.');
