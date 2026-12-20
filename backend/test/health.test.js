import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './helpers.js';
import { pool } from '../src/db.js';

after(() => pool.end());

test('GET /api/health reports ok and database reachable', async () => {
  const res = await api().get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, 'ok');
  assert.equal(res.body.data.db, true);
});

test('unknown route returns 404 with error envelope', async () => {
  const res = await api().get('/api/khong-co');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
  assert.ok(res.body.error.traceId);
});
