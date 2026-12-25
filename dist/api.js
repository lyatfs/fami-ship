const TOKEN_KEY = 'fami-ship-api-token';

export const authToken = () => sessionStorage.getItem(TOKEN_KEY);
const ROLE_KEY = 'fami-ship-active-role';
export const selectRole = role => sessionStorage.setItem(ROLE_KEY, role);
export const clearAuthToken = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(ROLE_KEY);
};

export async function apiRequest(path, { method = 'GET', body, token = authToken(), idempotencyKey, signal } = {}) {
  const activeRole = token && sessionStorage.getItem(ROLE_KEY);
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, signal,
      headers: { ...(activeRole ? { 'X-Fami-Role': activeRole } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    signal?.throwIfAborted();
    throw new Error('Không kết nối được backend. Hãy kiểm tra API và PostgreSQL đang chạy.');
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Yêu cầu thất bại (${response.status}).`);
    error.status = response.status;
    error.retryAfter = response.headers?.get('Retry-After');
    throw error;
  }
  if (idempotencyKey && !payload?.data) throw new Error('Chưa xác nhận giao dịch. Hãy thử lại cùng nội dung.');
  return payload?.data ?? null;
}

export async function loginAccount(username, password) {
  const data = await apiRequest('/auth/login', { method: 'POST', body: { username, password }, token: null });
  sessionStorage.removeItem(ROLE_KEY);
  sessionStorage.setItem(TOKEN_KEY, data.token);
  return data.user;
}

export async function logoutAccount() {
  try { if (authToken()) await apiRequest('/auth/logout', { method: 'POST' }); }
  finally { clearAuthToken(); }
}

// A retry after losing a response must reuse the same key, including after reload.
const inFlight = new Map();
export function financialRequest(actor, path, body) {
  const slot = 'fami-ship:pending:'+JSON.stringify([actor,path,body]);
  if (inFlight.has(slot)) return inFlight.get(slot);
  const idempotencyKey = sessionStorage.getItem(slot) || crypto.randomUUID();
  sessionStorage.setItem(slot,idempotencyKey);
  const request = apiRequest(path,{method:'POST', body, idempotencyKey})
    .then(data => { sessionStorage.removeItem(slot); return data; })
    .catch(error => {
      if (error.status >= 400 && error.status < 500 && error.status !== 408) sessionStorage.removeItem(slot);
      throw error;
    })
    .finally(() => inFlight.delete(slot));
  inFlight.set(slot,request);
  return request;
}

// Cross-shipment documents can span multiple cursor pages. Recombine their
// detail rows before exposing them to existing operations and CSV exports.
export async function fetchOperations(request = apiRequest, query = '') {
  const endpoint = '/workspace'+(query ? '?'+query : '');
  const state = await request(endpoint);
  const links = { users:['usercode'], trips:['tripcode','parcels'],
    settlements:['settlementcode','details'], cashHandovers:['cashhandovercode','details'] };
  const index = Object.fromEntries(Object.entries(links).map(([key,[id]])=>[key,new Map(state[key].map(x=>[x[id],x]))]));
  const cursors = new Set();
  while (state.next) {
    if (cursors.has(state.next)) throw new Error('Dữ liệu phân trang không hợp lệ.');
    cursors.add(state.next);
    const part = await request(endpoint+(query?'&':'?')+'after='+encodeURIComponent(state.next));
    for (const [key,rows] of Object.entries(part)) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (links[key]) {
          const [id,children] = links[key];
          const item = index[key].get(row[id]);
          if (item) {
            if (children) item[children].push(...row[children]);
            continue;
          }
          index[key].set(row[id],row);
        }
        state[key].push(row);
      }
    }
    state.next = part.next;
  }
  if (cursors.size) {
    for (const trip of state.trips) trip.parcels.sort((a,b)=>a.position-b.position || a.parcelcode.localeCompare(b.parcelcode));
    state.tracking.sort((a,b)=>Date.parse(a.occurredat)-Date.parse(b.occurredat) || a.trackingeventcode.localeCompare(b.trackingeventcode));
  }
  return state;
}
