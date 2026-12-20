import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, as } from './helpers.js';
import { pool } from '../src/db.js';

before(() => resetDb());
after(() => pool.end());

test('incident lifecycle with scope and resolution rules', async () => {
  const kho = await as('kho.hn');
  const created = await kho.post('/api/incidents').send({ parcelcode: 'K20261208004', incidenttype: 'Hư hỏng', description: 'Móp hộp', blocksflow: true });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.incidentstatus, 'OPEN');
  const code = created.body.data.incidentcode;

  assert.equal((await kho.post('/api/incidents').send({ parcelcode: 'K20261208009', description: 'x' })).status, 404);
  assert.equal((await kho.patch(`/api/incidents/${code}`).send({ incidentstatus: 'RESOLVED' })).status, 422);
  const resolved = await kho.patch(`/api/incidents/${code}`).send({ incidentstatus: 'RESOLVED', resolution: 'Đã đóng gói lại' });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.data.resolvedbyusercode, 'U004');
  assert.equal((await kho.patch(`/api/incidents/${code}`).send({ incidentstatus: 'CLOSED', resolution: 'Xong' })).status, 200);
  assert.equal((await kho.patch(`/api/incidents/${code}`).send({ incidentstatus: 'OPEN' })).status, 409);
});

test('incident list is scoped to the reporter facility', async () => {
  const res = await (await as('kho.hcm')).get('/api/incidents');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every(i => i.parcelcode !== 'K20261208004'));
});
