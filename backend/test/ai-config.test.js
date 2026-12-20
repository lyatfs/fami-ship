import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { geminiSettings } from '../src/modules/ai/settings.js';

test('Gemini model and deadline accept existing deployments and the new defaults', () => {
  const settings = geminiSettings({});
  assert.equal(settings.model, 'gemini-3.5-flash-lite');
  assert.equal(settings.timeoutMs, 30000);
  assert.equal(geminiSettings({ AI_MODEL: 'legacy' }).model, 'legacy');
  assert.equal(geminiSettings({ AI_MODEL: 'legacy', GEMINI_MODEL: ' new ' }).model, 'new');
  for (const [value, expected] of [['8000', 10000], ['12000', 12000], ['90000', 60000], ['bad', 30000]]) {
    assert.equal(geminiSettings({ AI_TIMEOUT_MS: value }).timeoutMs, expected);
  }
});

// Check the startup path without reading local secrets or contacting the provider.
function startup(env) {
  const script = `
    import {config} from './src/config.js';
    const {enabled, provider} = config.ai;
    console.log(JSON.stringify({enabled, provider}));
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8',
    env: { DOTENV_CONFIG_PATH: 'test/unused.env', DOTENV_CONFIG_QUIET: 'true', ...env },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr, /test-key-value/);
  return JSON.parse(run.stdout);
}

test('Gemini requires opt-in and a server key, fake mode must be explicit', () => {
  const on = { AI_SHIPMENT_ENABLED: 'true' };
  const key = { GEMINI_API_KEY: 'test-key-value' };
  assert.deepEqual(startup(key), { enabled: false, provider: 'gemini' });
  assert.deepEqual(startup(on), { enabled: false, provider: 'gemini' });
  assert.deepEqual(startup({ ...on, ...key }), { enabled: true, provider: 'gemini' });
  assert.deepEqual(startup({ ...on, AI_PROVIDER: 'fake' }), { enabled: true, provider: 'fake' });
});
