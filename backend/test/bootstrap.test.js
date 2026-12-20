import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb } from './helpers.js';
import { pool } from '../src/db.js';
import { bootstrapAdmin } from '../scripts/bootstrap-admin.js';

after(() => pool.end());

test('bootstrap creates only one administrator in an empty database', async () => {
  await resetDb({ seed: false });
  const client = await pool.connect();
  try {
    await bootstrapAdmin(client, { username: 'admin', password: 'Initial-pass-2026!' });
    const { rows } = await client.query('SELECT username FROM users ORDER BY usercode');
    assert.deepEqual(rows.map(x => x.username), ['admin']);
    await assert.rejects(() => bootstrapAdmin(client, { username: 'other', password: 'Initial-pass-2026!' }), /đã có tài khoản/);
  } finally { client.release(); }
  const login = await api().post('/api/auth/login').send({ username: 'admin', password: 'Initial-pass-2026!' });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.role, 'ADMIN');
});
