import { apiRequest } from './api.js';
const petImage=new URL('./assets/chopper-christmas.png',import.meta.url).href;
const labels={receivername:'Người nhận',receiverphone:'Điện thoại',receiveraddress:'Địa chỉ',receiverprovincecode:'Tỉnh/thành',receiverdistrictcode:'Quận/huyện',deliveryaddress:'Địa chỉ giao',parceldescription:'Hàng hóa',weight:'Khối lượng (kg)',codamount:'COD (₫)',declaredvalue:'Khai giá (₫)',shippingfeepayer:'Bên trả phí',length:'Dài (cm)',width:'Rộng (cm)',height:'Cao (cm)'};
const blockedMessages={AI_KEY_REQUIRED:'Nhập API key Gemini của bạn để bắt đầu.',AI_KEY_STORAGE_UNAVAILABLE:'Backend chưa mở được kho khóa. Chạy cấu hình AI và kiểm tra khóa mã hóa.',AI_PROVIDER_REJECTED:'Gemini từ chối yêu cầu. Kiểm tra hoặc thay API key của bạn.',AI_DISABLED:'Trợ lý chưa được bật. Bạn vẫn có thể nhập tay.',AI_FORBIDDEN:'Tài khoản không được dùng trợ lý tạo đơn.',AI_QUOTA_EXHAUSTED:'Đã hết hạn mức Gemini trong ngày. Hãy chờ được cấp lại.',AI_CREDITS_EXHAUSTED:'Hạn mức tín dụng đã hết. Trợ lý đang khóa.',AI_RATE_LIMITED:'Đã chạm giới hạn lượt gọi. Vui lòng chờ.',AI_QUOTA_BUSY:'Trợ lý đang xử lý yêu cầu khác.',AI_QUOTA_STORE_UNAVAILABLE:'Chưa kiểm tra được hạn mức. Bạn vẫn có thể nhập tay.'};
export function mountShipmentPet({applyDraft,openManual}) {
 const root=document.createElement('aside');root.className='shipment-pet';root.hidden=true;
 root.innerHTML=`<section class="pet-chat" id="pet-chat" aria-labelledby="pet-title" hidden><header class="pet-header"><img src="${petImage}" alt=""><div><strong id="pet-title">Chopper · Trợ lý vận đơn</strong><small>Hỗ trợ điền thông tin đơn hàng</small></div><button type="button" class="pet-collapse" aria-label="Thu gọn khung chat">−</button></header><div class="pet-availability" role="status" hidden></div><section class="pet-key-settings" hidden><form class="pet-key-form"><label for="pet-api-key">API key Gemini của bạn</label><input id="pet-api-key" type="password" autocomplete="off" spellcheck="false" minlength="20" maxlength="256" placeholder="Dán API key tại đây" required><small>Khóa được lưu mã hóa ở backend theo tài khoản này. Không cần nhập lại sau khi mở ứng dụng.</small><div><button type="submit">Lưu khóa</button><button type="button" class="pet-key-delete" hidden>Xóa khóa đã lưu</button></div><p class="pet-key-result" role="status"></p></form></section><div class="pet-messages" role="log" aria-live="polite" aria-relevant="additions"></div><div class="pet-tools"><button type="button" class="pet-manual">Nhập tay</button><button type="button" class="pet-refresh">Kiểm tra hạn mức</button><button type="button" class="pet-key-toggle" hidden>Khóa Gemini</button></div><div class="pet-footer-note">Bạn kiểm tra và xác nhận trước khi tạo đơn.</div><form class="pet-composer"><label class="pet-sr" for="pet-input">Mô tả đơn hàng</label><textarea id="pet-input" maxlength="1000" rows="2" placeholder="Nhập mô tả đơn hàng…" required></textarea><button type="submit" aria-label="Gửi mô tả">➤</button><small><span class="pet-counter">0</span>/1000 · Enter để gửi, Shift+Enter xuống dòng</small></form></section><button type="button" class="pet-launcher" aria-label="Mở trợ lý Chopper" aria-expanded="false" aria-controls="pet-chat"><span>Tạo đơn cùng mình nhé!</span><img src="${petImage}" alt="Chopper Giáng sinh"></button>`;
 document.body.append(root);
 const panel=root.querySelector('.pet-chat'),launcher=root.querySelector('.pet-launcher'),log=root.querySelector('.pet-messages'),form=root.querySelector('.pet-composer'),input=root.querySelector('textarea'),send=form.querySelector('button'),banner=root.querySelector('.pet-availability'),refreshButton=root.querySelector('.pet-refresh');
 const keyPanel=root.querySelector('.pet-key-settings'),keyForm=root.querySelector('.pet-key-form'),keyInput=root.querySelector('#pet-api-key'),keyToggle=root.querySelector('.pet-key-toggle'),keyDelete=root.querySelector('.pet-key-delete'),keyResult=root.querySelector('.pet-key-result'),keySave=keyForm.querySelector('[type=submit]');
 let keyController,keyBusy=false;
 let owner,active=false,busy=false,controller,statusController,retryTimer,availability={available:false},refreshSequence=0,applying=false;
 function message(text,kind=''){const node=document.createElement('div');node.className='pet-message '+kind;node.textContent=text;log.append(node);log.scrollTop=log.scrollHeight;return node;}
 function setAvailability(status){
   availability=status;send.disabled=busy||!status.available;
   const personal=status.keyMode==='user';keyToggle.hidden=!personal;
   keyToggle.textContent=status.credential?.configured?'Khóa Gemini · …'+status.credential.lastFour:'Nhập khóa Gemini';
   keyDelete.hidden=!status.credential?.configured;
   if(!personal)keyPanel.hidden=true;
   else if(status.code==='AI_KEY_REQUIRED'||status.code==='AI_KEY_STORAGE_UNAVAILABLE')keyPanel.hidden=false;
   form.hidden=personal&&status.code==='AI_KEY_REQUIRED';
   banner.hidden=status.available&&status.provider!=='fake';
   banner.textContent=status.available?(status.provider==='fake'?'Chế độ kiểm thử: phản hồi mẫu từ backend, không gọi Gemini.':''):(blockedMessages[status.code]||'Chưa kết nối được trợ lý. Bạn có thể nhập tay.');
   if(status.retryAt)banner.textContent+=' Có thể kiểm tra lại lúc '+new Date(status.retryAt).toLocaleString('vi-VN')+'.';
   clearTimeout(retryTimer);
   if(status.retryAt&&!panel.hidden){const wait=Date.parse(status.retryAt)-Date.now();if(Number.isFinite(wait)&&wait>0)retryTimer=setTimeout(()=>refreshStatus(),Math.min(wait+100,2147483647));}
 }
 async function refreshStatus(){
   if(!active)return;statusController?.abort();const request=new AbortController();statusController=request;const sequence=++refreshSequence;
   refreshButton.disabled=true;send.disabled=true;const timer=setTimeout(()=>request.abort(),10000);
   try{const status=await apiRequest('/ai/status',{signal:request.signal});if(sequence===refreshSequence)setAvailability(status);}
   catch(error){if(sequence===refreshSequence)setAvailability({available:false,code:error.code});}
   finally{clearTimeout(timer);if(sequence===refreshSequence){statusController=null;refreshButton.disabled=false;}}
 }
 function toggle(open){panel.hidden=!open;launcher.setAttribute('aria-expanded',String(open));launcher.setAttribute('aria-label',open?'Thu gọn trợ lý Chopper':'Mở trợ lý Chopper');if(open){input.focus();refreshStatus();}else{clearTimeout(retryTimer);keyInput.value='';launcher.focus();}}
 function showDraft(draft){
   if(draft?.status!=='DRAFT'||!draft.fields){message(draft?.status==='SPLIT_REQUIRED'?'Hãy tách thành từng đơn, mỗi đơn một người nhận và một kiện.':'Chưa đọc được một đơn hàng rõ ràng. Hãy mô tả lại hoặc nhập tay.');return;}
   const fields=Object.fromEntries(Object.entries(draft.fields).filter(([key,value])=>Object.hasOwn(labels,key)&&['string','number'].includes(typeof value)));
   const card=message('Mình đã đọc được các thông tin sau:','pet-draft'),dl=document.createElement('dl');
   for(const [key,value] of Object.entries(fields)){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=labels[key];dd.textContent=typeof value==='number'?value.toLocaleString('vi-VN'):String(value);dl.append(dt,dd);}card.append(dl);
   const warning=document.createElement('p');warning.className='pet-warning';warning.textContent=(draft.issues||[]).map(x=>x.message).join(' ')||'Kiểm tra thông tin trước khi điền.';card.append(warning);
   if(Array.isArray(draft.districtChoices)&&draft.districtChoices.length){const hint=document.createElement('p');hint.textContent='Có nhiều khu vực phù hợp. Hãy chọn lại quận/huyện trong biểu mẫu.';card.append(hint);}
   const apply=document.createElement('button');apply.type='button';apply.className='pet-apply';apply.textContent='Điền vào biểu mẫu';
   apply.onclick=async()=>{
     if(!active||applying||apply.disabled)return;
     applying=true;apply.disabled=true;const currentOwner=owner;
     try{await applyDraft(fields,()=>active&&owner===currentOwner);if(active&&owner===currentOwner)toggle(false);}
     catch(error){if(active&&owner===currentOwner)message(error.message,'pet-error');}
     finally{applying=false;apply.disabled=false;}
   };
   card.append(apply);log.scrollTop=log.scrollHeight;
 }
 function reset(){keyController?.abort();keyController=null;keyBusy=false;keySave.disabled=false;keyDelete.disabled=false;keyInput.value='';keyResult.textContent='';keyPanel.hidden=true;keyToggle.hidden=true;form.hidden=false;controller?.abort();statusController?.abort();controller=null;statusController=null;refreshSequence++;clearTimeout(retryTimer);busy=false;availability={available:false};input.value='';root.querySelector('.pet-counter').textContent='0';log.replaceChildren();panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.setAttribute('aria-label','Mở trợ lý Chopper');message('Chào bạn! Hãy mô tả người nhận, địa chỉ, hàng hóa và tiền thu hộ. Mình sẽ giúp bạn điền đơn.');
 const example=document.createElement('button');example.type='button';example.className='pet-example';example.textContent='Dùng câu mẫu';example.onclick=()=>{input.value='Gửi cho Nguyễn Văn An, 0987654321, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k.';input.oninput();input.focus();};log.append(example);}
 async function updateKey(method){
   if(!active||keyBusy||busy)return;
   const currentOwner=owner,request=new AbortController();keyController=request;keyBusy=true;keySave.disabled=true;keyDelete.disabled=true;keyResult.textContent='Đang lưu thay đổi…';
   const apiKey=keyInput.value.trim();keyInput.value='';const timer=setTimeout(()=>request.abort(),15000);
   try{
     await apiRequest('/ai/credential',{method,...(method==='PUT'?{body:{apiKey}}:{}),signal:request.signal});
     if(active&&owner===currentOwner&&keyController===request){
       keyResult.textContent=method==='PUT'?'Đã lưu khóa. Khóa sẽ được kiểm tra khi bạn gửi mô tả đơn.':'Đã xóa khóa khỏi backend.';
       keyPanel.hidden=method==='PUT';await refreshStatus();
     }
   }catch(error){if(active&&owner===currentOwner&&keyController===request)keyResult.textContent=error.name==='AbortError'?'Chưa xác nhận thay đổi. Hãy kiểm tra lại trạng thái khóa.':error.message;}
   finally{clearTimeout(timer);if(keyController===request){keyController=null;keyBusy=false;keySave.disabled=false;keyDelete.disabled=false;}}
 }
 keyForm.onsubmit=e=>{e.preventDefault();updateKey('PUT');};
 keyDelete.onclick=()=>updateKey('DELETE');
 keyToggle.onclick=()=>{keyPanel.hidden=!keyPanel.hidden;keyInput.value='';keyResult.textContent='';if(!keyPanel.hidden)keyInput.focus();};
 launcher.onclick=()=>toggle(panel.hidden);root.querySelector('.pet-collapse').onclick=()=>toggle(false);refreshButton.onclick=refreshStatus;
 root.querySelector('.pet-manual').onclick=async()=>{try{await openManual();toggle(false);}catch(error){message(error.message,'pet-error');}};
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();toggle(false);}});
 input.oninput=()=>{root.querySelector('.pet-counter').textContent=input.value.length;};
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!send.disabled)form.requestSubmit();}};
 form.onsubmit=async e=>{
   e.preventDefault();const text=input.value.trim();if(!text||busy||keyBusy||!active||!availability.available)return;
   statusController?.abort();refreshSequence++;refreshButton.disabled=false;
   message(text,'pet-user');input.value='';input.oninput();busy=true;send.disabled=true;
   const pending=message('Chopper đang đọc thông tin…'),request=new AbortController();controller=request;const timeout=setTimeout(()=>request.abort(),65000);
   try{const draft=await apiRequest('/ai/shipment-draft',{method:'POST',body:{text},signal:request.signal});if(controller===request)showDraft(draft);}
   catch(error){if(controller===request){message(error.name==='AbortError'?'Yêu cầu mất quá nhiều thời gian. Hãy thử lại hoặc nhập tay.':error.message,'pet-error');if(error.manualEntryAllowed||error.status===401||error.status===403)setAvailability({...availability,available:false,code:error.code,retryAt:error.retryAt});}}
   finally{clearTimeout(timeout);pending.remove();if(controller===request){controller=null;busy=false;send.disabled=!availability.available;}}
 };
 return {update(userId,enabled){if(owner!==userId||(active&&!enabled))reset();owner=userId;active=enabled;root.hidden=!enabled;},attach(parent){parent.append(root);},collapse(){toggle(false);}};
}
