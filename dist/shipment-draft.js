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

export function attachShipmentDraft(dialog, demo, request, refreshQuote) {
  const form = dialog.querySelector('#modal-form');
  const field = name => form.elements.namedItem(name);
  const initial = Object.fromEntries(allowed.map(name => [name, field(name).value]));
  const edited = new Set();
  const controller = new AbortController();
  const submit = form.querySelector('[type=submit]');
  // No name on the textarea, so its contents never enter the shipment payload.
  form.querySelector('.form-grid').insertAdjacentHTML('afterbegin', `
    <div class="field full">
      <label for="draft-text">Điền từ tin nhắn bằng AI${demo ? ' · Mô phỏng' : ''}</label>
      <textarea id="draft-text" maxlength="1000" autocomplete="off" aria-describedby="draft-help"
        placeholder="Gửi An 1 áo, giá 450k, nặng 500g"></textarea>
      <small id="draft-help">${demo ? 'Dùng câu mẫu để thử. Hệ thống không gọi Gemini.' :
        'Khi tạo bản nháp, hệ thống che số điện thoại trước khi gửi nội dung gồm tên và địa chỉ đến Gemini.'}</small>
      <div><button type="button" class="btn small" data-draft>Tạo bản nháp</button></div>
      <small data-draft-result role="status"></small>
    </div>`);
  const input = form.querySelector('#draft-text');
  if (demo === null) input.closest('.field').style.display = 'none';
  const button = form.querySelector('[data-draft]');
  const status = form.querySelector('[data-draft-result]');
  dialog.addEventListener('close', () => {
    controller.abort();
    attempts.delete(form);
    input.value = '';
  }, { once: true });
  form.addEventListener('input', e => {
    const name = e.target.name;
    if (name) edited.add(name);
    // Never replace one side of a manually specified delivery address.
    if (name === 'receiveraddress' || name === 'deliveryaddress') {
      edited.add('receiveraddress');
      edited.add('deliveryaddress');
    }
  });
  button.addEventListener('click', async () => {
    const text = input.value.trim();
    if (!text) {
      status.textContent = 'Nhập tin nhắn của một đơn hàng để tạo bản nháp.';
      input.focus();
      return;
    }
    input.readOnly = button.disabled = submit.disabled = true;
    status.textContent = 'Đang đọc tin nhắn…';
    try {
      const draft = await request('/ai/shipment-draft', { method: 'POST', body: { text }, signal: controller.signal });
      if (applyDraft(draft)) input.value = '';
    } catch (err) {
      if (!controller.signal.aborted) status.textContent = err.message + ' Các ô hiện tại được giữ nguyên.';
    } finally {
      input.readOnly = button.disabled = submit.disabled = false;
    }
  });

  function applyDraft(draft) {
    if (!dialog.open || !form.isConnected || controller.signal.aborted) return false;
    const values = draftValues(draft, edited, field('receiverprovincecode').value);
    const messages = [...new Set(draft.issues.map(i => i.message))];
    if (values) {
      for (const name of allowed) {
        if (!edited.has(name)) field(name).value = values[name] ?? initial[name];
      }
      refreshQuote(form);
      messages.unshift('Kiểm tra các ô đã điền và bổ sung thông tin còn thiếu trước khi lưu.');
      if (draft.districtChoices?.length && !edited.has('receiverdistrictcode') &&
          field('receiverprovincecode').value === draft.fields.receiverprovincecode) {
        messages.push('Gợi ý mã quận/huyện nhận ' + draft.districtChoices.map(d => d.name + ' (' + d.code + ')').join(', ') + '.');
      }
      input.closest('.field').style.display = '';
    } else {
      messages.push('Các ô hiện tại được giữ nguyên.');
    }
    status.textContent = messages.join(' ');
    return Boolean(values);
  }

  return draft => {
    if (button.disabled) throw new Error('Hãy đợi bản nháp trong biểu mẫu xử lý xong.');
    return applyDraft(draft);
  };
}
