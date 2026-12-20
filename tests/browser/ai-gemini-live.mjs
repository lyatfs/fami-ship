import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Explicit opt-in. This test resets its own database and consumes Gemini quota.
const db = new URL(process.env.TEST_DATABASE_URL || 'postgres://localhost/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(db.hostname) || !db.pathname.endsWith('_live_test')) {
  throw Error('Use a disposable local TEST_DATABASE_URL ending in _live_test.');
}
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) throw Error('Set GEMINI_API_KEY in the backend environment first.');
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
const { resetDb } = await import('../../backend/test/helpers.js');
const { pool } = await import('../../backend/src/db.js');
const { createApp } = await import('../../backend/src/app.js');
const { config } = await import('../../backend/src/config.js');

// Observe real provider calls without logging headers, payloads or the key.
const fetchOriginal = globalThis.fetch;
const responses = [];
let phoneExposed = false;
globalThis.fetch = async (url, init) => {
  if (new URL(url.url ?? url).hostname !== 'generativelanguage.googleapis.com') return fetchOriginal(url, init);
  const body = String(init?.body ?? '');
  if (body.includes('0987654321') || body.includes('0912345678')) {
    phoneExposed = true;
    throw Error('Unmasked phone in test payload');
  }
  const result = await fetchOriginal(url, init);
  responses.push(result.status);
  return result;
};
let api, vite, browser;
try {
  await resetDb();
  const count = async () => Number((await pool.query('SELECT count(*) FROM shipments')).rows[0].count);
  const before = await count();
  const ai = { enabled: true, provider: 'gemini', keyMode: 'server', apiKey, timeoutMs: 45000 };
  api = createApp({ ai }).listen(0, '127.0.0.1');
  await once(api, 'listening');
  process.env.FAMI_API_TARGET = 'http://127.0.0.1:' + api.address().port + '/api';
  vite = await createServer({ server: { port: 0 } });
  assert.equal(vite.config.server.proxy['/api/'].target, new URL(process.env.FAMI_API_TARGET).origin);
  await vite.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  await page.goto(vite.resolvedUrls.local[0]);
  await page.fill('[name=username]', 'shop.an');
  await page.fill('[name=password]', 'demo123');
  await page.click('[data-login] button[type=submit]');
  await page.locator('[data-logout]').waitFor();
  const modal = page.locator('#modal[open]');
  const value = name => page.locator('#modal-form [name=' + name + ']').inputValue();
  const send = async text => {
    if (await page.locator('.pet-chat').isHidden()) await page.click('.pet-launcher');
    await page.waitForFunction(() => !document.querySelector('.pet-composer button').disabled);
    await page.fill('#pet-input', text);
    const response = page.waitForResponse(r => r.url().endsWith('/ai/shipment-draft'), { timeout: 60000 });
    await page.press('#pet-input', 'Enter');
    const result = await response;
    assert(!phoneExposed, 'Phone number was not masked');
    assert.equal(result.status(), 200, 'Draft request failed. Gemini HTTP statuses: ' + responses.join(', '));
    const draft = (await result.json()).data;
    await page.waitForFunction(() => !document.querySelector('.pet-composer button').disabled);
    assert.equal(draft.status, 'DRAFT');
    return draft;
  };
  const sample = await send('Gửi cho Nguyễn Văn An, 0987654321, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k.');
  await modal.waitFor();
  assert.equal(sample.nextField, null);
  assert.equal(await value('receivername'), 'Nguyễn Văn An');
  assert.equal(await value('receiverphone'), '0987654321');
  assert.equal(await value('receiveraddress'), '175 Ngõ Quỳnh, Hà Nội');
  assert.match(await value('parceldescription'), /áo/);
  assert.equal(await value('weight'), '0.5');
  assert.equal(await value('codamount'), '450000');
  await send('Đổi thu hộ thành 420k');
  assert.equal(await value('codamount'), '420000');
  assert.equal(await value('receiverphone'), '0987654321');
  await page.click('#modal [data-close]');
  await page.locator('body > .shipment-pet').waitFor();
  assert.equal(await count(), before);

  await page.setViewportSize({ width: 390, height: 844 });
  const partial = await send('Gửi cho Minh một chiếc túi, nặng 750g, giá 900k.');
  await modal.waitFor();
  assert.equal(partial.nextField, 'receiverphone');
  assert.equal(await value('codamount'), '');
  assert.equal(await value('receiveraddress'), '');
  assert.equal((await send('0912345678')).nextField, 'receiveraddress');
  assert.equal((await send('12 Phố Huế, Hà Nội')).nextField, 'codamount');
  assert.equal((await send('Không thu hộ')).nextField, null);
  assert.equal(await value('codamount'), '0');
  assert.equal(await count(), before);
  await page.click('#modal-form button[type=submit]');
  await page.waitForURL(/#shipments\//);
  const code = decodeURIComponent(new URL(page.url()).hash.split('/')[1]);
  await page.reload();
  await page.locator('[data-logout]').waitFor();
  await page.getByText(code, { exact: false }).first().waitFor();
  assert.equal(await count(), before + 1);
  const order = (await pool.query('SELECT receiverphone,codamount FROM shipments WHERE shipmentcode=$1', [code])).rows[0];
  assert.equal(order.receiverphone, '0912345678');
  assert.equal(Number(order.codamount), 0);
  assert.deepEqual(responses, [200, 200], 'Only new descriptions should reach Gemini.');
  assert.deepEqual(errors, []);
  console.log('PASS', config.ai.model, 'desktop auto-fill and edit, cancel, mobile follow-up, confirmation and reload');
} finally {
  globalThis.fetch = fetchOriginal;
  await browser?.close();
  await vite?.close();
  if (api) await new Promise(resolve => api.close(resolve));
  await pool.end();
}
