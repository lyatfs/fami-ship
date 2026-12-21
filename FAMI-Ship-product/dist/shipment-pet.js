const petImage = new URL('./assets/chopper-christmas.png', import.meta.url).href;
const labels = {receivername:'Người nhận',receiverphone:'Điện thoại',receiveraddress:'Địa chỉ',receiverprovincecode:'Tỉnh/thành',receiverdistrictcode:'Quận/huyện',deliveryaddress:'Địa chỉ giao',parceldescription:'Hàng hóa',weight:'Khối lượng (kg)',codamount:'COD (₫)',declaredvalue:'Giá trị khai báo (₫)',shippingfeepayer:'Bên trả phí',length:'Dài (cm)',width:'Rộng (cm)',height:'Cao (cm)'};
export function mountShipmentPet({ applyDraft }) {
  const root = document.createElement('aside');
  root.className = 'shipment-pet'; root.hidden = true;
  root.innerHTML = `<section class="pet-chat" id="pet-chat" aria-labelledby="pet-title" hidden>
    <header class="pet-header"><img src="${petImage}" alt=""><div><strong id="pet-title">Chuppee · Trợ lý vận đơn</strong><small>Hỗ trợ điền thông tin đơn hàng</small></div><button type="button" class="pet-collapse" aria-label="Thu gọn khung chat">−</button></header>
    <div class="pet-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
    <div class="pet-footer-note">Bạn kiểm tra và xác nhận trước khi tạo đơn.</div>
    <form class="pet-composer"><label class="pet-sr" for="pet-input">Mô tả đơn hàng</label><textarea id="pet-input" maxlength="1000" rows="2" placeholder="Nhập mô tả đơn hàng…" required></textarea><button type="submit" aria-label="Gửi mô tả">➤</button><small><span class="pet-counter">0</span>/1000 · Enter để gửi, Shift+Enter xuống dòng</small></form>
  </section><button type="button" class="pet-launcher" aria-label="Mở trợ lý Chuppee" aria-expanded="false" aria-controls="pet-chat"><span>Tạo đơn cùng mình nhé!</span><img src="${petImage}" alt="Chuppee Giáng sinh"></button>`;
  document.body.append(root);
  const panel = root.querySelector('.pet-chat'), launcher = root.querySelector('.pet-launcher'), log = root.querySelector('.pet-messages'), form = root.querySelector('form'), input = root.querySelector('textarea'), send = form.querySelector('button');
  let controller, owner, active = false, busy = false;
  function message(text, kind = '') { const el = document.createElement('div'); el.className = `pet-message ${kind}`; el.textContent = text; log.append(el); log.scrollTop = log.scrollHeight; return el; }
  function toggle(open) { panel.hidden = !open; launcher.setAttribute('aria-expanded', String(open)); launcher.setAttribute('aria-label', open ? 'Thu gọn trợ lý Chuppee' : 'Mở trợ lý Chuppee'); if (open) input.focus(); else launcher.focus(); }
  function showDraft(draft, example = false) {
    if (draft.status !== 'DRAFT' || !draft.fields || typeof draft.fields !== 'object') { message('Chưa đọc được một đơn hàng rõ ràng. Hãy mô tả từng đơn hoặc nhập tay.'); return; }
    const fields = Object.fromEntries(Object.entries(draft.fields).filter(([name,value]) => name in labels && ['string','number'].includes(typeof value)));
    if (!Object.keys(fields).length) { message('Chưa có thông tin phù hợp để điền. Bạn có thể nhập tay.'); return; }
    const card = message(example ? 'Bản nháp ví dụ · chưa gọi AI' : 'Mình đã đọc được các thông tin sau:', 'pet-draft');
    const dl = document.createElement('dl');
    for (const [name,value] of Object.entries(fields)) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = labels[name]; dd.textContent = String(value); dl.append(dt,dd); }
    card.append(dl);
    const issues = document.createElement('p'); issues.className = 'pet-warning';
    issues.textContent = (Array.isArray(draft.issues) ? draft.issues.map(x => x?.message).filter(x => typeof x === 'string') : []).join(' ') || 'Kiểm tra lại thông tin và bổ sung các trường còn thiếu.'; card.append(issues);
    const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'pet-apply'; apply.textContent = 'Điền vào biểu mẫu';
    apply.onclick = () => { if (!active) return; applyDraft(fields); toggle(false); };
    card.append(apply); log.scrollTop = log.scrollHeight;
  }
  function reset() { controller?.abort(); controller = null; busy = false; send.disabled = false; input.value = ''; root.querySelector('.pet-counter').textContent = '0'; log.replaceChildren(); panel.hidden = true; launcher.setAttribute('aria-expanded','false'); launcher.setAttribute('aria-label','Mở trợ lý Chuppee');
    message('Chào bạn! Hãy mô tả người nhận, địa chỉ, hàng hóa và tiền thu hộ. Mình sẽ giúp bạn điền đơn.');
    const sample = document.createElement('button'); sample.type = 'button'; sample.className = 'pet-example'; sample.textContent = 'Xem ví dụ'; sample.onclick = () => { message('Gửi cho Minh ở Hà Nội, 2 áo thun, nặng 0,5 kg, thu hộ 250.000đ.', 'pet-user'); showDraft({status:'DRAFT',fields:{receivername:'Minh',parceldescription:'2 áo thun',weight:0.5,codamount:250000},issues:[{message:'Cần bổ sung: số điện thoại, địa chỉ cụ thể và chọn khu vực.'}]},true); }; log.append(sample);
  }
  launcher.onclick = () => toggle(panel.hidden);
  root.querySelector('.pet-collapse').onclick = () => toggle(false);
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); toggle(false); } });
  input.oninput = () => { root.querySelector('.pet-counter').textContent = input.value.length; };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) form.requestSubmit(); } };
  form.onsubmit = async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text || busy || !active) return;
    message(text,'pet-user'); input.value = ''; input.oninput(); busy = true; send.disabled = true;
    const pending = message('Chuppee đang đọc thông tin…');
    const request = new AbortController(); controller = request; const timeout = setTimeout(() => request.abort(),15000);
    try {
      const token = sessionStorage.getItem('fami-ship-api-token');
      if (!token) throw new Error('Bản giao diện hiện tại chưa kết nối đăng nhập backend AI. Bạn có thể chọn “Xem ví dụ” hoặc nhập đơn bằng tay.');
      const response = await fetch('/api/ai/shipment-draft',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({text}),signal:request.signal});
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message || (response.status === 429 ? 'Đã chạm giới hạn lượt gọi. Vui lòng chờ rồi thử lại hoặc nhập tay.' : 'Trợ lý AI chưa sẵn sàng. Bạn vẫn có thể nhập tay.'));
      if (controller === request) showDraft(payload?.data ?? payload);
    } catch (error) { if (controller === request) message(error.name === 'AbortError' ? 'Yêu cầu mất quá nhiều thời gian. Hãy thử lại hoặc nhập tay.' : error.message, 'pet-error'); }
    finally { clearTimeout(timeout); pending.remove(); if (controller === request) { controller = null; busy = false; send.disabled = false; } }
  };
  return { update(userId, enabled) { if (owner !== userId || (active && !enabled)) reset(); owner = userId; active = enabled; root.hidden = !enabled; } };
}
