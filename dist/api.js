const TOKEN_KEY = 'fami-ship-api-token';

export const authToken = () => sessionStorage.getItem(TOKEN_KEY);
export const clearAuthToken = () => sessionStorage.removeItem(TOKEN_KEY);

export async function apiRequest(path, { method = 'GET', body, token = authToken() } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Không kết nối được backend. Hãy kiểm tra API và PostgreSQL đang chạy.');
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Yêu cầu thất bại (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload?.data ?? null;
}

export async function loginAccount(username, password) {
  const data = await apiRequest('/auth/login', { method: 'POST', body: { username, password }, token: null });
  sessionStorage.setItem(TOKEN_KEY, data.token);
  return data.user;
}

export async function logoutAccount() {
  try { if (authToken()) await apiRequest('/auth/logout', { method: 'POST' }); }
  finally { clearAuthToken(); }
}
