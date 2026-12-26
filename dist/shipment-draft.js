// One unresolved operation per user and shop. Only the opaque key survives a reload.
export async function submitShipment(actor, body, request, storage = localStorage) {
  const slot = 'fami-ship:shipment:' + JSON.stringify(actor);
  const pending = storage.getItem(slot);
  const key = pending || crypto.randomUUID();
  const clear = () => { if (storage.getItem(slot) === key) storage.removeItem(slot); };
  if (pending) {
    const previous = await request('/shipments/attempts/' + encodeURIComponent(key));
    if (previous?.status === 'CREATED' && previous.shipmentcode) {
      clear();
      return { ...previous, recovered: true };
    }
    if (previous?.status !== 'UNKNOWN') throw new Error('Chưa kiểm tra được vận đơn trước. Vui lòng thử lại.');
  }
  if (!body.quoteid) throw new Error('Hãy chờ báo giá và kiểm tra cước trước khi xác nhận.');
  // UNKNOWN can race with the first POST. Reuse its key even if the form has changed.
  storage.setItem(slot, key);
  try {
    const data = await request('/shipments', {method:'POST', body, idempotencyKey:key});
    if (!data?.shipmentcode) throw new Error('Chưa nhận được mã vận đơn. Hãy kiểm tra lại.');
    clear();
    return data;
  } catch (error) {
    if (!pending && [400,403,404,409,422].includes(error.status)) clear();
    throw error;
  }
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

const shopFields = ['receivername','receiverphone','receiveraddress','parceldescription','weight','codamount'];

export function attachShipmentDraft(dialog, demo, request, refreshQuote) {
  const form = dialog.querySelector('#modal-form');
  const field = name => form.elements.namedItem(name);
  // Edits made after dispatch win over late results. Earlier edits are already in context.
  const codMax = 99_999_999;
  field('codamount').max = String(codMax);
  const edited = new Set();
  const editedWhilePending = new Set();
  const unresolved = new Set();
  let turn;
  function clearIssue(name) {
    unresolved.delete(name);
    field(name)?.setCustomValidity('');
  }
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
          'Số điện thoại được che. Tên và địa chỉ có thể được gửi tới nhà cung cấp AI đã chọn.'}</small>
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
    input.value = '';
  }, { once: true });
  form.addEventListener('input', e => {
    if (e.target.name) {
      edited.add(e.target.name);
      editedWhilePending.add(e.target.name);
      clearIssue(e.target.name);
      if (turn?.retryField === e.target.name) turn = undefined;
    }
  });

  function context() {
    const fields = {};
    for (const name of shopFields) {
      const control = field(name);
      const value = control.value.trim();
      if (!value || (!control.validity.valid && !control.validity.customError) || value.length > 1000) continue;
      if (name === 'receiverphone') {
        const phone = value.replace(/[ ().-]/g,'').replace(/^\+84/,'0');
        if (/^0\d{9,10}$/.test(phone)) fields[name] = phone;
        continue;
      }
      if (name === 'weight' || name === 'codamount') {
        if (Number(value) <= (name === 'codamount' ? codMax : 99999999.99)) fields[name] = Number(value);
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
    if (draft.reset) { edited.clear(); for (const name of unresolved) clearIssue(name); }
    for (const name of draft.explicit ?? []) if (!editedWhilePending.has(name)) edited.delete(name);
    for (const name of editedWhilePending) edited.add(name);
    turn = draft.turn;
    if (draft.resolved && !editedWhilePending.has(draft.resolved)) clearIssue(draft.resolved);
    const kept = [];
    for (const name of shopFields) {
      if (!edited.has(name)) {
        if (draft.reset || draft.fields[name] != null) {
          field(name).value = draft.fields[name] ?? '';
        }
      }
      else if (draft.fields[name] != null && String(draft.fields[name]) !== field(name).value.trim()) kept.push(name);
    }
    const warnings = [];
    for (const issue of draft.issues ?? []) {
      if (issue.code === 'NEEDS_INPUT' || issue.code === 'AREA_REQUIRED') continue;
      if (issue.field && editedWhilePending.has(issue.field)) continue;
      if (issue.code === 'COD_UNKNOWN' && draft.fields.codamount != null && !issue.blocking) continue;
      warnings.push(issue.message);
      if (issue.blocking && shopFields.includes(issue.field)) {
        unresolved.add(issue.field);
        field(issue.field).setCustomValidity(issue.message);
      }
    }
    refreshQuote(form);
    status.textContent = kept.length ? 'Đã giữ các ô bạn sửa tay. Hãy kiểm tra lại trước khi lưu.' :
      draft.question || 'Kiểm tra các ô đã điền trước khi lưu.';
    for (const warning of new Set(warnings)) {
      if (!status.textContent.includes(warning)) status.textContent += ' ' + warning;
    }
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
    editedWhilePending.clear();
    readingInline = input.readOnly = button.disabled = submit.disabled = true;
    status.textContent = 'Đang đọc tin nhắn…';
    try {
      const draft = await request('/ai/shipment-draft', { method: 'POST', body: { text, context: turn ? {fields: context(), ...turn} : context() }, signal: controller.signal });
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
  applyFromChat.turn = () => turn;
  applyFromChat.setChatPending = (pending) => {
    if (readingInline || controller.signal.aborted) return false;
    if (pending) editedWhilePending.clear();
    button.disabled = submit.disabled = pending;
    return true;
  };
  applyFromChat.clearSuggestions = () => {
    if (readingInline) return;
    turn = undefined;
    for (const name of shopFields) if (!edited.has(name)) { field(name).value = ''; clearIssue(name); }
    input.value = status.textContent = '';
    button.textContent = 'Tạo bản nháp';
    refreshQuote(form);
  };
  return applyFromChat;
}
