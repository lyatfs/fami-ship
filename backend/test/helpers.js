import 'dotenv/config';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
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
  const { reset } = await import('../scripts/reset.js');
  await reset({ seed });
}
