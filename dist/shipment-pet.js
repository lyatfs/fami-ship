import { apiRequest } from './api.js';
const petImage = new URL('./assets/chopper-christmas.png', import.meta.url).href;
const labels = {
  receivername: 'Người nhận',
  receiverphone: 'Điện thoại',
  receiveraddress: 'Địa chỉ',
  parceldescription: 'Hàng hóa',
  weight: 'Khối lượng (kg)',
  codamount: 'COD (₫)',
};
const blockedMessages = {
  CHECKING: 'Đang kiểm tra trạng thái trợ lý…',
  AI_KEY_REQUIRED: 'Nhập khóa Gemini hoặc OpenAI của bạn để dùng trợ lý.',
  AI_KEY_STORAGE_UNAVAILABLE: 'Chưa thể mở kho khóa AI. Bạn vẫn có thể nhập tay.',
  AI_DISABLED: 'Trợ lý chưa được bật. Bạn vẫn có thể nhập tay.',
  AI_FORBIDDEN: 'Tài khoản không được dùng trợ lý tạo đơn.',
  AI_QUOTA_EXHAUSTED: 'Đã hết hạn mức AI trong ngày. Hãy chờ được cấp lại.',
  AI_CREDITS_EXHAUSTED: 'Hạn mức tín dụng đã hết. Trợ lý đang khóa.',
  AI_RATE_LIMITED: 'Đã chạm giới hạn lượt gọi. Vui lòng chờ.',
  AI_QUOTA_BUSY: 'Trợ lý đang xử lý yêu cầu khác.',
  AI_QUOTA_STORE_UNAVAILABLE: 'Chưa kiểm tra được hạn mức. Bạn vẫn có thể nhập tay.',
};
export function mountShipmentPet({ openShipment, currentForm }) {
  const root = document.createElement('aside');
  root.className = 'shipment-pet';
  root.hidden = true;
  root.innerHTML = `
    <section class="pet-chat" id="pet-chat" aria-labelledby="pet-title" hidden>
      <header class="pet-header">
        <img src="${petImage}" alt="">
        <div>
          <strong id="pet-title">Chopper · Trợ lý vận đơn</strong>
          <small>Hỗ trợ điền thông tin đơn hàng</small>
        </div>
        <button type="button" class="pet-collapse" aria-label="Thu gọn khung chat">−</button>
      </header>
      <div class="pet-availability" role="status" hidden></div>
      <section class="pet-key-settings" hidden>
        <form class="pet-key-form">
          <label for="pet-api-key">Khóa API Gemini hoặc OpenAI cá nhân</label>
          <label for="pet-provider">Nhà cung cấp</label>
          <select id="pet-provider" required><option value="">Chọn nhà cung cấp</option><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option></select>
          <input id="pet-api-key" type="password" minlength="20" maxlength="256" autocomplete="off" required>
          <small>Khóa được mã hóa trên máy chủ và chỉ dùng cho tài khoản của bạn.</small>
          <div>
            <button type="submit">Lưu khóa</button>
            <button type="button" class="pet-key-delete">Xóa khóa</button>
          </div>
          <p class="pet-key-result" role="status"></p>
        </form>
      </section>
      <div class="pet-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
      <div class="pet-tools">
        <button type="button" class="pet-manual">Tạo vận đơn thủ công</button>
        <button type="button" class="pet-key-toggle" hidden>Khóa AI</button>
        <button type="button" class="pet-refresh">Kiểm tra hạn mức</button>
        <button type="button" class="pet-clear">Xóa dữ liệu AI</button>
      </div>
      <div class="pet-footer-note">Bạn kiểm tra và xác nhận trước khi tạo đơn.</div>
      <form class="pet-composer">
        <label class="pet-sr" for="pet-input">Mô tả đơn hàng</label>
        <textarea id="pet-input" maxlength="1000" autocomplete="off" rows="2"
          placeholder="Nhập mô tả đơn hàng…" required></textarea>
        <button type="submit" aria-label="Gửi mô tả">➤</button>
        <small><span class="pet-counter">0</span>/1000 · Enter để gửi, Shift+Enter xuống dòng</small>
      </form>
    </section>
    <button type="button" class="pet-launcher" aria-label="Mở trợ lý Chopper" aria-expanded="false"
      aria-controls="pet-chat">
      <span>Tạo đơn cùng mình nhé!</span><img src="${petImage}" alt="Chopper Giáng sinh">
    </button>`;
  document.body.append(root);
  const panel = root.querySelector('.pet-chat'),
    launcher = root.querySelector('.pet-launcher'),
    log = root.querySelector('.pet-messages'),
    form = root.querySelector('.pet-composer'),
    keyForm = root.querySelector('.pet-key-form'),
    keyPanel = root.querySelector('.pet-key-settings'),
    keyInput = root.querySelector('#pet-api-key'),
    keyToggle = root.querySelector('.pet-key-toggle'),
    keyDelete = root.querySelector('.pet-key-delete'),
    keySubmit = keyForm.querySelector('[type=submit]'),
    keyResult = root.querySelector('.pet-key-result'),
    input = root.querySelector('textarea'),
    send = form.querySelector('button'),
    banner = root.querySelector('.pet-availability'),
    refreshButton = root.querySelector('.pet-refresh');
  const manual = root.querySelector('.pet-manual');
  let pendingFields = {};
  let turn;
  let generation = 0,
    owner,
    active = false,
    busy = false,
    controller,
    statusController,
    keyController,
    retryTimer,
    availability = { available: false },
    refreshSequence = 0;
  function message(text, kind = '') {
    const node = document.createElement('div');
    node.className = 'pet-message ' + kind;
    node.textContent = text;
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }
  function setAvailability(status) {
    availability = status;
    const personal = status.keyMode === 'user';
    const needsKey = personal && status.code === 'AI_KEY_REQUIRED';
    keyToggle.hidden = !personal || needsKey;
    keyDelete.hidden = !status.credential?.configured;
    keyPanel.hidden = !needsKey;
    keyInput.value = '';
    keyResult.textContent = status.credential?.lastFour ? 'Khóa hiện tại kết thúc bằng ' + status.credential.lastFour : '';
    form.hidden = needsKey;
    send.disabled = busy || !status.available;
    manual.disabled = busy || status.manualEntryAllowed === false;
    root.querySelector('.pet-footer-note').textContent =
      status.available && ['gemini', 'openai'].includes(status.provider)
        ? 'Hệ thống che số điện thoại trước khi gửi tên và địa chỉ đến ' + (status.provider === 'openai' ? 'OpenAI.' : 'Gemini.')
        : 'Bạn kiểm tra và xác nhận trước khi tạo đơn.';
    banner.hidden = status.available && status.provider !== 'fake';
    banner.textContent = status.available
      ? status.provider === 'fake'
        ? 'Đang mô phỏng. Ngăn cách thông tin bằng dấu phẩy hoặc dùng câu mẫu.'
        : ''
      : blockedMessages[status.code] || 'Chưa kết nối được trợ lý. Bạn có thể nhập tay.';
    if (status.retryAt)
      banner.textContent +=
        ' Có thể kiểm tra lại lúc ' + new Date(status.retryAt).toLocaleString('vi-VN') + '.';
    clearTimeout(retryTimer);
    if (status.retryAt && !panel.hidden) {
      const wait = Date.parse(status.retryAt) - Date.now();
      if (Number.isFinite(wait) && wait > 0)
        retryTimer = setTimeout(() => refreshStatus(), Math.min(wait + 100, 2147483647));
    }
  }
  async function refreshStatus() {
    if (!active) return;
    statusController?.abort();
    const request = new AbortController();
    statusController = request;
    const sequence = ++refreshSequence;
    refreshButton.disabled = true;
    send.disabled = true;
    const timer = setTimeout(() => request.abort(), 10000);
    try {
      const status = await apiRequest('/ai/status', { signal: request.signal });
      if (sequence === refreshSequence) setAvailability(status);
    } catch (error) {
      if (sequence === refreshSequence) setAvailability({ available: false, code: error.code });
    } finally {
      clearTimeout(timer);
      if (sequence === refreshSequence) {
        statusController = null;
        refreshButton.disabled = false;
      }
    }
  }
  function toggle(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    launcher.setAttribute('aria-label', open ? 'Thu gọn trợ lý Chopper' : 'Mở trợ lý Chopper');
    if (open) {
      input.focus();
      refreshStatus();
    } else {
      clearTimeout(retryTimer);
      keyInput.value = '';
      launcher.focus();
    }
  }
  async function showDraft(draft, request, previous) {
    if (draft?.version !== 1 || draft.status !== 'DRAFT' || !draft.fields) {
      if (previous) previous.disabled = false;
      message(
        draft?.status === 'SPLIT_REQUIRED'
          ? 'Hãy tách thành từng đơn, mỗi đơn một người nhận và một kiện.'
          : draft?.issues?.[0]?.message || 'Chưa đọc được một đơn hàng rõ ràng. Hãy mô tả lại hoặc nhập tay.',
      );
      return;
    }
    let fields = Object.fromEntries(
      Object.entries(draft.fields).filter(
        ([key, value]) => Object.hasOwn(labels, key) && ['string', 'number'].includes(typeof value),
      ),
    );
    // Until the form opens, keep even a complete draft in memory for the next turn.
    pendingFields = fields;
    turn = draft.turn;
    for (const issue of draft.issues ?? [])
      if (['RULE_FALLBACK','NOT_APPLIED'].includes(issue.code) ||
          (['AMBIGUOUS','INVALID_UNIT'].includes(issue.code) && !issue.blocking)) message(issue.message);
    const valid = () => active && controller === request && !request.signal.aborted;
    let applied;
    if (Object.keys(fields).length || (draft.reset && currentForm())) {
      try {
        applied = await openShipment({ ...draft, fields }, valid);
      } catch (error) {
        if (valid()) message(error.message, 'pet-error');
      }
      if (!valid()) return;
      if (applied) {
        // The form now owns the draft, including edits made during the request.
        fields = applied.fields;
        pendingFields = {};
      }
    }
    input.placeholder = draft.question ? 'Trả lời Chopper…' : 'Nhập mô tả đơn hàng…';
    const card = message('Thông tin đơn hàng', 'pet-draft'),
      dl = document.createElement('dl');
    for (const [key, value] of Object.entries(fields)) {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd');
      dt.textContent = labels[key];
      dd.textContent = typeof value === 'number' ? value.toLocaleString('vi-VN') : String(value);
      dl.append(dt, dd);
    }
    card.append(dl);
    const warning = document.createElement('p');
    warning.className = 'pet-warning';
    const complete = !draft.question && !draft.issues?.some(i => i.blocking || ['NOT_APPLIED','AMBIGUOUS','INVALID_UNIT'].includes(i.code)) &&
      ['receivername','receiverphone','receiveraddress','parceldescription','weight','codamount'].every(k => fields[k]!=null);
    warning.textContent = draft.question || (complete
      ? 'Đã đủ 6 thông tin. Hãy kiểm tra trước khi lưu.'
      : 'Hãy bổ sung các ô còn thiếu trong biểu mẫu.');
    if (applied?.kept.length) warning.textContent += ' Đã giữ ô bạn sửa tay: ' + applied.kept.map(k => labels[k]).join(', ') + '.';
    if (draft.reset) card.firstChild.textContent = 'Đã mở đơn mới';
    for (const issue of draft.issues ?? []) {
      if (issue.blocking && !warning.textContent.includes(issue.message)) warning.textContent += ' ' + issue.message;
    }
    card.append(warning);
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'pet-apply';
    apply.textContent = applied ? 'Xem biểu mẫu' : 'Thử điền lại';
    apply.onclick = () => useForm(apply, applied ? undefined : { ...draft, fields });
    if (Object.keys(fields).length) card.append(apply);
    log.scrollTop = log.scrollHeight;
    if (applied && !panel.hidden) {
      if (complete) toggle(false);
      else input.focus();
    }
  }
  async function useForm(button, draft) {
    if (!active || button.disabled) return;
    const current = generation;
    const valid = () => active && generation === current;
    button.disabled = true;
    try {
      await openShipment(draft, valid);
      if (valid()) {
        if (draft) pendingFields = {};
        toggle(false);
      }
    } catch (error) {
      if (valid()) {
        message(error.message, 'pet-error');
        button.disabled = false;
      }
    } finally {
      if (valid()) button.disabled = false;
    }
  }
  function reset() {
    turn = undefined;
    generation++;
    keyController?.abort();
    keyController = null;
    keyDelete.disabled = keySubmit.disabled = false;
    pendingFields = {};
    input.placeholder = 'Nhập mô tả đơn hàng…';
    controller?.abort();
    statusController?.abort();
    controller = null;
    statusController = null;
    refreshSequence++;
    clearTimeout(retryTimer);
    busy = false;
    setAvailability({ available: false, code: 'CHECKING' });
    refreshButton.disabled = false;
    input.value = '';
    root.querySelector('.pet-counter').textContent = '0';
    log.replaceChildren();
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-label', 'Mở trợ lý Chopper');
    message('Bạn gửi cho ai? Cho mình tên, điện thoại, địa chỉ, hàng hóa, khối lượng và tiền thu hộ. Thiếu gì mình sẽ hỏi thêm.');
    const example = document.createElement('button');
    example.type = 'button';
    example.className = 'pet-example';
    example.textContent = 'Dùng câu mẫu';
    example.onclick = () => {
      pendingFields = {};
      turn = undefined;
      input.value =
        'Gửi cho Nguyễn Văn An, 0987654321, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k.';
      input.oninput();
      input.focus();
    };
    log.append(example);
  }
  async function changeKey(method) {
    if (!active || keyController || availability.keyMode !== 'user') return;
    const request = new AbortController();
    keyController = request;
    const body = method === 'PUT' ? { provider: root.querySelector('#pet-provider').value, apiKey: keyInput.value.trim() } : undefined;
    keyInput.value = '';
    keyDelete.disabled = keySubmit.disabled = true;
    keyResult.textContent = 'Đang cập nhật…';
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      await apiRequest('/ai/credential', { method, body, signal: request.signal });
      if (keyController === request) await refreshStatus();
    } catch (error) {
      if (keyController === request)
        keyResult.textContent = error.name === 'AbortError' ? 'Hãy kiểm tra lại trạng thái khóa.' : error.message;
    } finally {
      clearTimeout(timeout);
      if (keyController === request) {
        keyController = null;
        keyDelete.disabled = keySubmit.disabled = false;
      }
    }
  }
  keyForm.onsubmit = (event) => {
    event.preventDefault();
    changeKey('PUT');
  };
  keyDelete.onclick = () => changeKey('DELETE');
  keyToggle.onclick = () => {
    keyPanel.hidden = !keyPanel.hidden;
    keyInput.value = '';
    if (!keyPanel.hidden) keyInput.focus();
  };
  launcher.onclick = () => toggle(panel.hidden);
  root.querySelector('.pet-clear').onclick = () => {
    currentForm()?.clearSuggestions();
    reset();
    toggle(true);
  };
  root.querySelector('.pet-collapse').onclick = () => toggle(false);
  refreshButton.onclick = refreshStatus;
  manual.onclick = () => useForm(manual);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      e.preventDefault();
      e.stopPropagation();
      toggle(false);
    }
  });
  input.oninput = () => {
    root.querySelector('.pet-counter').textContent = input.value.length;
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!send.disabled) form.requestSubmit();
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy || !active || statusController || !availability.available) return;
    const target = currentForm();
    if (target && !target.setChatPending(true)) {
      message('Hãy đợi biểu mẫu xử lý xong rồi gửi lại.', 'pet-error');
      return;
    }
    const previous = log.querySelector('.pet-apply:not(:disabled)');
    if (previous) previous.disabled = true;
    message(text, 'pet-user');
    input.value = '';
    input.oninput();
    busy = true;
    manual.disabled = true;
    send.disabled = true;
    const pending = message('Chopper đang đọc thông tin…'),
      request = new AbortController();
    controller = request;
    const timeout = setTimeout(() => request.abort(), 65000);
    try {
      const fields = target?.context() ?? pendingFields;
      if (target) turn = target.turn();
      const draft = await apiRequest('/ai/shipment-draft', {
        method: 'POST',
        body: { text, context: turn ? { fields, ...turn } : fields },
        signal: request.signal,
      });
      if (controller === request) await showDraft(draft, request, previous);
    } catch (error) {
      if (controller === request) {
        if (previous) previous.disabled = false;
        // Let the shop retry explicitly after a timeout or provider outage.
        // Keep any newer message typed while waiting.
        if (!input.value) {
          input.value = text;
          input.oninput();
        }
        message(
          error.name === 'AbortError'
            ? 'Yêu cầu mất quá nhiều thời gian. Hãy thử lại hoặc nhập tay.'
            : error.message,
          'pet-error',
        );
        if ([401, 403, 404, 409, 422, 429, 503].includes(error.status)) {
          const delay = Number(error.retryAfter);
          await refreshStatus();
          if (controller === request && availability.available && error.status === 429 && delay > 0)
            setAvailability({
              ...availability,
              available: false,
              code: 'AI_RATE_LIMITED',
              retryAt: new Date(Date.now() + delay * 1000).toISOString(),
            });
        }
      }
    } finally {
      clearTimeout(timeout);
      pending.remove();
      target?.setChatPending(false);
      if (controller === request) {
        controller = null;
        busy = false;
        manual.disabled = availability.manualEntryAllowed === false;
        send.disabled = !!statusController || !availability.available;
      }
    }
  };
  return {
    update(userId, enabled) {
      if (owner !== userId || (active && !enabled)) reset();
      owner = userId;
      active = enabled;
      root.hidden = !enabled;
    },
    attach(parent) {
      parent.append(root);
    },
    reset,
  };
}
