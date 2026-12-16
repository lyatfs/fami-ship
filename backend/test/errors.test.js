import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './helpers.js';
import { pool } from '../src/db.js';
import { after } from 'node:test';

after(() => pool.end());

const app = () => api({
  extraRoutes(r) {
    r.get('/test/pg/:code', (req) => { const e = new Error('pg'); e.code = req.params.code; throw e; });
    r.get('/test/boom', () => { throw new Error('boom'); });
    r.post('/test/echo', (req, res) => res.json({ data: req.body }));
  },
});

test('unique violation maps to 409', async () => {
  assert.equal((await app().get('/api/test/pg/23505')).status, 409);
});

test('check violation maps to 422', async () => {
  assert.equal((await app().get('/api/test/pg/23514')).status, 422);
});

test('unexpected errors return 500 without leaking details', async () => {
  const res = await app().get('/api/test/boom');
  assert.equal(res.status, 500);
  assert.equal(JSON.stringify(res.body).includes('boom'), false);
});

test('malformed JSON body returns 422 in Vietnamese', async () => {
  const res = await app().post('/api/test/echo').set('Content-Type', 'application/json').send('{khong-json');
  assert.equal(res.status, 422);
  assert.equal(res.body.error.message, 'Dữ liệu gửi lên không phải JSON hợp lệ.');
});

for (const [code, status] of [['40P01', 409], ['40001', 409], ['22001', 422], ['22007', 422], ['22008', 422], ['22021', 422]]) {
  test(`postgres ${code} maps to ${status}`, async () => {
    assert.equal((await app().get(`/api/test/pg/${code}`)).status, status);
  });
}
