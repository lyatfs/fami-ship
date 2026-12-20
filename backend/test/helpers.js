import 'dotenv/config';
if (!process.env.TEST_DATABASE_URL || !/^\/[a-zA-Z0-9_]+_test$/.test(new URL(process.env.TEST_DATABASE_URL).pathname))
  throw new Error('Cần TEST_DATABASE_URL riêng với tên database kết thúc bằng _test.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.PAYOUT_PROVIDER = 'sandbox';
process.env.PAYOUT_SANDBOX_RESULT = 'SUCCEEDED';
delete process.env.PAYOUT_SANDBOX_LOOKUP_RESULT;
for (const key of ['FEE_LOCAL_VND','EXTRA_LOCAL_VND','FEE_INTER_VND','EXTRA_INTER_VND','VOLUME_DIVISOR','SLA_LOCAL_HOURS','SLA_INTER_HOURS'])
  delete process.env[key];
const { default: supertest } = await import('supertest');
const { createApp } = await import('../src/app.js');

let app;
export function api(options) {
  if (options) return supertest(createApp(options));
  app ||= createApp();
  return supertest(app);
}

export async function login(username, password = 'demo123') {
  const res = await api().post('/api/auth/login').send({ username, password });
  if (res.status !== 200) throw new Error(`login ${username} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

// Authenticated request helpers: (await as('shop.an')).get('/api/shipments')
export async function as(username) {
  const token = await login(username);
  const wrap = method => path => api()[method](path).set('Authorization', `Bearer ${token}`);
  return { token, get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), delete: wrap('delete') };
}

export async function resetDb({ seed = true } = {}) {
  const { pool } = await import('../src/db.js');
  const target = new URL(process.env.TEST_DATABASE_URL).pathname.slice(1);
  const actual = (await pool.query('SELECT current_database() AS name')).rows[0].name;
  if (actual !== target || !actual.endsWith('_test')) throw new Error('Kết nối không trỏ tới đúng database kiểm thử.');
  const { reset } = await import('../scripts/reset.js');
  await reset({ seed });
}
