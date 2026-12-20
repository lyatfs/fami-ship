// Keep the retry key only for this open form, without storing personal data in web storage.
const attempts = new WeakMap();
export function shipmentKey(form, body) {
  const json = JSON.stringify(body);
  const last = attempts.get(form);
  if (last?.json === json) return last.key;
  const key = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
  attempts.set(form, { json, key });
  return key;
}

const allowed = ['receivername', 'receiverphone', 'receiveraddress', 'deliveryaddress',
  'receiverprovincecode', 'receiverdistrictcode', 'parceldescription', 'weight',
  'length', 'width', 'height', 'codamount', 'declaredvalue', 'shippingfeepayer'];

// Replace previous suggestions, preserving manual edits made even while the response was pending.
export function draftValues(draft, edited, currentProvince) {
  if (draft?.version !== 1 || draft.status !== 'DRAFT') return null;
  const values = {};
  const sameProvince = currentProvince === draft.fields.receiverprovincecode;
  for (const name of allowed) {
    if (edited.has(name)) continue;
    if (!sameProvince && name === 'receiverdistrictcode' && edited.has('receiverprovincecode')) continue;
    if (!sameProvince && name === 'receiverprovincecode' && edited.has('receiverdistrictcode')) {
      values[name] = currentProvince;
      continue;
    }
    if (draft.fields[name] != null) values[name] = draft.fields[name];
    else if (['codamount', 'declaredvalue'].includes(name) && draft.issues.some(i => i.field === name)) values[name] = '';
  }
  return values;
}

const shopFields = ['receivername', 'receiverphone', 'receiveraddress', 'parceldescription', 'weight', 'codamount'];

export function attachShipmentDraft(dialog, demo, request, refreshQuote) {
  const form = dialog.querySelector('#modal-form');
  const field = name => form.elements.namedItem(name);
  const edited = new Set();
  const controller = new AbortController();
  const submit = form.querySelector('[type=submit]');
  submit.textContent = 'Xác nhận tạo vận đơn';
  let readingInline = false;
  // A chat response may still change the shipping fee or COD. Only the
  // confirmation button on this form may submit the reviewed values.
  form.addEventListener('submit', event => {
    if (submit.disabled || event.submitter !== submit) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && !event.isComposing) event.preventDefault();
  });
  form.querySelector('.form-grid').insertAdjacentHTML('afterbegin', `
    <div class="field full" data-draft-tools>
      <details>
        <summary>Điền từ tin nhắn${demo ? ' · Mô phỏng' : ''}</summary>
        <label for="draft-text">Tin nhắn hoặc câu trả lời cho Chopper</label>
        <textarea id="draft-text" maxlength="1000" autocomplete="off" aria-describedby="draft-help"
          placeholder="Gửi An 1 áo, giá 450k, nặng 500g"></textarea>
        <small id="draft-help">${demo ? 'Dùng thông tin mẫu để thử tạo đơn.' :
          'Hệ thống che số điện thoại trước khi gửi tin nhắn có tên và địa chỉ đến Gemini.'}</small>
        <div><button type="button" class="btn small" data-draft>Tạo bản nháp</button></div>
      </details>
      <small data-draft-result role="status"></small>
    </div>`);
  const input = form.querySelector('#draft-text');
  const details = form.querySelector('[data-draft-tools] details');
  details.hidden = demo === null;
  const button = form.querySelector('[data-draft]');
  const status = form.querySelector('[data-draft-result]');
  dialog.addEventListener('close', () => {
    controller.abort();
    attempts.delete(form);
    input.value = '';
  }, { once: true });
  form.addEventListener('input', e => {
    if (e.target.name) edited.add(e.target.name);
  });

  function context() {
    const fields = {};
    for (const name of shopFields) {
      const control = field(name);
      const value = control.value.trim();
      if (!value || !control.validity.valid || value.length > 1000) continue;
      if (name === 'receiverphone' && !/^0\d{9}$/.test(value)) continue;
      if (['weight', 'codamount'].includes(name)) {
        if (Number(value) <= 99999999) fields[name] = Number(value);
      } else fields[name] = value;
    }
    return fields;
  }

  function applyDraft(draft) {
    if (!dialog.open || !form.isConnected || controller.signal.aborted) return false;
    if (draft?.version !== 1 || draft.status !== 'DRAFT') {
      status.textContent = draft?.issues?.[0]?.message || 'Chưa đọc được tin nhắn. Hãy nhập lại.';
      return false;
    }
    const kept = [];
    for (const name of shopFields) {
      if (!edited.has(name)) field(name).value = draft.fields[name] ?? '';
      else if (draft.fields[name] != null && String(draft.fields[name]) !== field(name).value.trim()) kept.push(name);
    }
    refreshQuote(form);
    status.textContent = kept.length ? 'Đã giữ các ô bạn sửa tay. Hãy kiểm tra lại trước khi lưu.' :
      draft.question || 'Kiểm tra các ô đã điền trước khi lưu.';
    button.textContent = draft.question ? 'Trả lời Chopper' : 'Tạo bản nháp';
    return { fields: context(), kept };
  }

  button.addEventListener('click', async () => {
    const text = input.value.trim();
    if (!text) {
      status.textContent = 'Nhập mô tả đơn hàng hoặc câu trả lời.';
      input.focus();
      return;
    }
    readingInline = input.readOnly = button.disabled = submit.disabled = true;
    status.textContent = 'Đang đọc tin nhắn…';
    try {
      const draft = await request('/ai/shipment-draft', { method: 'POST', body: { text, context: context() }, signal: controller.signal });
      if (applyDraft(draft)) {
        input.value = '';
        if (!draft.question) details.open = false;
      }
    } catch (err) {
      if (!controller.signal.aborted) status.textContent = err.message + ' Các ô hiện tại được giữ nguyên.';
    } finally {
      readingInline = input.readOnly = button.disabled = submit.disabled = false;
    }
  });

  function applyFromChat(draft) {
    if (readingInline) throw new Error('Hãy đợi bản nháp trong biểu mẫu xử lý xong.');
    return applyDraft(draft);
  }
  applyFromChat.context = context;
  applyFromChat.setChatPending = (pending) => {
    if (readingInline || controller.signal.aborted) return false;
    button.disabled = submit.disabled = pending;
    return true;
  };
  applyFromChat.clearSuggestions = () => {
    if (readingInline) return;
    for (const name of shopFields) if (!edited.has(name)) field(name).value = '';
    input.value = status.textContent = '';
    button.textContent = 'Tạo bản nháp';
    refreshQuote(form);
  };
  return applyFromChat;
}
