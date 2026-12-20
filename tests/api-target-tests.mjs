import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiTarget } from '../vite.config.js';

test('FAMI API target defaults to local and keeps exactly one /api prefix', () => {
  assert.equal(apiTarget(), 'http://127.0.0.1:3300');
  assert.equal(apiTarget('http://localhost:3301/api'), 'http://localhost:3301');
  assert.equal(apiTarget('https://fami.example.org/api/'), 'https://fami.example.org');
});

test('Shared API requires HTTPS and rejects credentials, tokens and paths', () => {
  for (const value of ['http://fami.example.org', 'https://name:secret@fami.example.org',
    'https://fami.example.org/api?key=secret', 'https://fami.example.org/api/ai/status',
    'https://fami.example.org/#secret', 'file:///api', 'secret']) {
    assert.throws(() => apiTarget(value), error =>
      error.message.includes('FAMI_API_TARGET') && !error.message.includes('secret'));
  }
});
