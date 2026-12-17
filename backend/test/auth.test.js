import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, login } from './helpers.js';
import { pool } from '../src/db.js';
import { DEMO_USERS } from '../seed/demo-data.js';

before(() => resetDb());
after(() => pool.end());

test('every demo account logs in with demo123', async () => {
  for (const u of DEMO_USERS) {
    const res = await api().post('/api/auth/login').send({ username: u.username, password: 'demo123' });
    assert.equal(res.status, 200, u.username);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.role, u.role);
    assert.equal(JSON.stringify(res.body).includes('passwordhash'), false);
  }
});

test('login returns the pages the account may open', async () => {
  const res = await api().post('/api/auth/login').send({ username: 'shop.an', password: 'demo123' });
  assert.ok(res.body.data.user.permissions.includes('shipments'));
  assert.equal(res.body.data.user.permissions.includes('cod'), false);
});

test('wrong password is rejected with a generic message', async () => {
  const res = await api().post('/api/auth/login').send({ username: 'shop.an', password: 'sai' });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.message, 'Tên đăng nhập hoặc mật khẩu không đúng.');
});

test('me requires a valid token', async () => {
  assert.equal((await api().get('/api/auth/me')).status, 401);
  assert.equal((await api().get('/api/auth/me').set('Authorization', 'Bearer rac')).status, 401);
  const token = await login('ketoan');
  const res = await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.usercode, 'U009');
});

test('logout revokes the token and is repeatable', async () => {
  const token = await login('quanly');
  const auth = { Authorization: `Bearer ${token}` };
  assert.equal((await api().post('/api/auth/logout').set(auth)).status, 204);
  assert.equal((await api().get('/api/auth/me').set(auth)).status, 401);
  assert.equal((await api().post('/api/auth/logout').set(auth)).status, 204);
});

test('a user changes their password and old sessions stop working', async () => {
  const token = await login('shop.an');
  const auth = { Authorization: `Bearer ${token}` };
  assert.equal((await api().post('/api/auth/change-password').set(auth).send({ currentPassword: 'wrong', newPassword: 'New-pass-2026!' })).status, 409);
  assert.equal((await api().post('/api/auth/change-password').set(auth).send({ currentPassword: 'demo123', newPassword: 'short' })).status, 422);
  assert.equal((await api().post('/api/auth/change-password').set(auth).send({ currentPassword: 'demo123', newPassword: 'New-pass-2026!' })).status, 200);
  assert.equal((await api().get('/api/auth/me').set(auth)).status, 401);
  assert.equal((await api().post('/api/auth/login').send({ username: 'shop.an', password: 'demo123' })).status, 401);
  assert.ok(await login('shop.an', 'New-pass-2026!'));
});
