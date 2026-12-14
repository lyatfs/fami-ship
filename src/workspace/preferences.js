export const freshList = () => ({
  query: '',
  status: '',
  from: '',
  to: '',
  view: '',
  savedView: '',
  advanced: false,
  selected: new Set(),
  pageNo: 1,
  sort: '',
  dir: 1,
});

export const freshDashboardFilters = () => ({
  from: '',
  to: '',
  shop: '',
  facility: '',
  status: '',
});

export function readRoute() {
  const [page = 'overview', id = ''] = window.location.hash.slice(1).split('/');
  try {
    return { page: decodeURIComponent(page) || 'overview', id: decodeURIComponent(id) };
  } catch {
    return { page: 'overview', id: '' };
  }
}

const listKey = (usercode, page) => `fami-ship-list:${usercode}:${page}`;

export function readListPrefs(usercode, page) {
  try {
    const prefs = JSON.parse(localStorage.getItem(listKey(usercode, page)));
    if (Array.isArray(prefs?.views) && Array.isArray(prefs?.hidden)) return prefs;
  } catch {
    /* Invalid preferences can be replaced from the list. */
  }
  return { views: [], hidden: [] };
}

export function writeListPrefs(usercode, page, prefs) {
  localStorage.setItem(listKey(usercode, page), JSON.stringify(prefs));
}

const sessionUserKeys = ['fami-ship-user', 'nelms-user'];
const sessionTimeKeys = ['fami-ship-login-at', 'nelms-login-at'];

export function readSession(state) {
  const code = sessionUserKeys.map((key) => sessionStorage.getItem(key)).find(Boolean);
  const user = state.users.find(
    (item) => item.usercode === code && item.accountstatus === 'ACTIVE',
  );
  const loginAt = Number(
    sessionTimeKeys.map((key) => sessionStorage.getItem(key)).find(Boolean),
  );
  return {
    usercode: user?.usercode ?? null,
    expired: !!user && (!Number.isFinite(loginAt) || Date.now() - loginAt > 8 * 60 * 60 * 1000),
  };
}

export function startSession(usercode) {
  sessionStorage.setItem(sessionUserKeys[0], usercode);
  sessionStorage.setItem(sessionTimeKeys[0], String(Date.now()));
}

export function clearSession() {
  for (const key of [...sessionUserKeys, ...sessionTimeKeys]) sessionStorage.removeItem(key);
}
