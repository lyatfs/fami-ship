import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
// helpers refuses databases not ending in _test, then points the backend at that DB.
if (!process.env.TEST_DATABASE_URL)
  throw new Error('Set TEST_DATABASE_URL to an isolated, disposable PostgreSQL database ending in _test.');
const { resetDb, as } = await import('../../backend/test/helpers.js');
const { pool } = await import('../../backend/src/db.js');
const { createApp } = await import('../../backend/src/app.js');
const { createShipmentReader } = await import('../../backend/src/modules/ai/reader.js');
await resetDb();
let calls = 0;
const reader = createShipmentReader({ ai: { provider: 'fake' } });
const ai = {
  enabled: true,
  provider: 'gemini',
  timeoutMs: 3000,
  userRpm: 100,
  shopRpm: 100,
  readShipment: async (text, signal) => {
    calls++;
    if (text === 'TEST DAILY QUOTA')
      throw Object.assign(new Error('quota'), {
        status: 429,
        details: [{ violations: [{ quotaId: 'RequestsPerDay' }] }],
      });
    if (text === 'TEST CREDITS') throw Object.assign(new Error('billing'), { status: 402 });
    await new Promise((r) => setTimeout(r, 80));
    return reader(text, signal);
  },
};
const api = createApp({ ai }).listen(0, '127.0.0.1');
await once(api, 'listening');
// Exercise the same proxy as the shared backend, always on the disposable API.
process.env.FAMI_API_TARGET = `http://127.0.0.1:${api.address().port}/api`;
const vite = await createServer({ server: { port: 0 } });
assert.equal(vite.config.server.proxy['/api/'].target, new URL(process.env.FAMI_API_TARGET).origin);
await vite.listen();
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }),
    errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error('BROWSER', e.message);
  });
  await page.goto(vite.resolvedUrls.local[0]);
  const login = async (username) => {
    await page.locator('[name=username]').fill(username);
    await page.locator('[name=password]').fill('demo123');
    await page.locator('[data-login] button[type=submit]').click();
    await page.locator('[data-logout]').waitFor();
  };
  page.setDefaultTimeout(9000);
  const screenshot = async (name) => {
    const dir = process.env.AI_SCREENSHOTS;
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: join(dir, name + '.png') });
  };
  await login('shop.an');
  await page.waitForLoadState('networkidle');
  await page.locator('.pet-launcher').click();
  const send = async (text) => {
    await page.locator('#pet-input').fill(text);
    await page.waitForFunction(() => !document.querySelector('.pet-composer button').disabled);
    await page.locator('#pet-input').press('Enter');
  };
  await page.locator('#sidebar').waitFor({state: 'visible'});
  const launcher = await page.locator('.pet-launcher').boundingBox();
  const sidebar = await page.locator('#sidebar').boundingBox();
  assert(launcher && sidebar, 'Shop navigation and the launcher are visible');
  assert(launcher.x + launcher.width <= sidebar.x + sidebar.width);
  await page.getByRole('button', { name: 'Dùng câu mẫu', exact: true }).click();
  const sample = await page.locator('#pet-input').inputValue();
  const shipmentCount = async () => Number((await pool.query('SELECT count(*) FROM shipments')).rows[0].count);
  const initialCount = await shipmentCount();
  await send(sample);
  await page.locator('#modal[open]').waitFor();
  await page.locator('.pet-chat').waitFor({state:'hidden'});
  assert.equal(calls, 1);
  assert.equal(await page.locator('[name=codamount]').inputValue(), '450000');
  await page.locator('[name=codamount]').press('Enter');
  assert(await page.locator('#modal[open]').isVisible());
  await page.locator('.pet-launcher').click();
  await send('Đổi thu hộ thành 420k');
  await page.waitForFunction(() => document.querySelector('[name=codamount]').value === '420000');
  assert.equal(await page.locator('[name=receiverphone]').inputValue(), '0987654321');
  assert.equal(calls, 1, 'explicit edits should stay local');
  // Manual input that arrives after dispatch outranks the delayed correction.
  const pause = Promise.withResolvers();
  await page.route('**/api/ai/shipment-draft', route => pause.resolve(route), {times:1});
  await page.locator('.pet-launcher').click();
  await send('Đổi thu hộ thành 390k');
  const request = await pause.promise;
  const correction = await request.fetch();
  await page.locator('[name=codamount]').fill('430000');
  await request.fulfill({response:correction});
  await page.waitForFunction(() => !document.querySelector('#modal-form button[type=submit]').disabled);
  assert.equal(await page.locator('[name=codamount]').inputValue(),'430000');
  await page.locator('[name=receivername]').fill('Sửa tay');
  await page.locator('.pet-launcher').click();
  await send('Tạo đơn mới');
  await page.waitForFunction(() => [...document.querySelectorAll('#modal-form [name]')].every(n => !n.value));
  await page.keyboard.press('Escape');
  assert.equal(await shipmentCount(), initialCount);
  await page.locator('#modal [data-close]').first().click();
  await page.locator('body > .shipment-pet').waitFor();
  assert.equal(await page.locator('.pet-apply').count(), 0);

  // Hold the old response while a new shipment is opened in the same Shop session.
  const create = page.locator('[data-modal=createShipment]');
  await create.click();
  await page.locator('.pet-launcher').click();
  const intercepted = Promise.withResolvers();
  await page.route(
    '**/api/ai/shipment-draft',
    (route) => intercepted.resolve(route),
    { times: 1 },
  );
  const requested = page.waitForRequest('**/api/ai/shipment-draft');
  await send(sample);
  await requested;
  const delayed = await intercepted.promise;
  assert(await page.locator('#modal-form button[type=submit]').isDisabled());
  const response = await delayed.fetch();
  assert(response.ok());
  await page.keyboard.press('Escape');
  assert(await page.locator('#modal[open]').isVisible());
  await page.locator('#modal [data-close]').first().click();
  await page.locator('body > .shipment-pet').waitFor();
  await create.click();
  await delayed.fulfill({ response });
  await page.locator('.pet-launcher').click();
  await page.waitForFunction(() => !document.querySelector('.pet-composer button').disabled);
  assert.equal(await page.locator('.pet-apply').count(), 0);
  assert.equal(await page.locator('.pet-user').count(), 0);
  assert.equal(await page.locator('[name=receivername]').inputValue(), '');
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.locator('#modal-form [name]').evaluateAll(nodes => nodes.map(n => n.name)), [
    'receivername', 'receiverphone', 'receiveraddress', 'parceldescription', 'weight', 'codamount',
  ]);
  assert.equal(await page.locator('#modal-form [required]').count(), 6);
  await page.locator('[data-draft-tools] summary').click();
  await page.locator('#draft-text').fill(sample);
  await page.locator('[data-draft]').click();
  await page.waitForFunction(() => document.querySelector('[name=codamount]').value === '450000');
  await page.locator('#modal [data-close]').first().click();
  await page.locator('body > .shipment-pet').waitFor();
  await page.locator('.pet-launcher').click();
  await send('Gửi An 1 áo, giá 450k, nặng 500g');
  await page.locator('.pet-warning').filter({hasText:/Số điện thoại người nhận/}).waitFor();
  assert(await page.locator('#modal[open]').isVisible());
  assert.equal(await page.locator('[name=receivername]').inputValue(), 'An');
  await send('0987654321');
  await page.locator('.pet-warning').filter({hasText:/Địa chỉ giao hàng/}).waitFor();
  await send('175 Ngõ Quỳnh, Hà Nội');
  await page.locator('.pet-warning').filter({hasText:/Cần thu hộ/}).waitFor();
  await send('không thu hộ');
  await page.locator('.pet-chat').waitFor({state:'hidden'});
  assert.equal(await page.locator('[name=receivername]').inputValue(), 'An');
  assert.equal(await page.locator('[name=receiverphone]').inputValue(), '0987654321');
  assert.equal(await page.locator('[name=codamount]').inputValue(), '0');
  await page.locator('#modal [data-close]').first().click();
  await page.locator('body > .shipment-pet').waitFor();
  await page.locator('.pet-launcher').click();
  await send(sample);
  await page.locator('#modal[open]').waitFor();
  await page.locator('.pet-chat').waitFor({state:'hidden'});
  assert.equal(await page.locator('[name=receivername]').inputValue(), 'Nguyễn Văn An');
  assert.equal(await page.locator('[name=codamount]').inputValue(), '450000');
  await page.locator('[name=codamount]').fill('420000');
  await screenshot('ai-form');
  await page.locator('.pet-launcher').click();
  await send('Đổi thu hộ thành 410k');
  await page.waitForFunction(() => document.querySelector('[name=codamount]').value === '410000');
  await page.locator('[name=codamount]').fill('420000');
  assert.equal(await shipmentCount(), initialCount);
  await page.locator('[data-quote]').filter({ hasText: 'Shop trả cước tạm tính' }).waitFor();
  // Commit on the server, drop the response, reload and try again with a changed COD.
  await page.route('**/api/shipments', async route => {
    const saved = await route.fetch();
    assert.equal(saved.status(),201);
    await route.abort('failed');
  }, {times:1});
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#modal-error').filter({hasText:'Không kết nối'}).waitFor();
  assert.equal(await shipmentCount(),initialCount+1);
  await page.reload();
  await page.locator('.pet-launcher').click();
  await send(sample);
  await page.locator('#modal[open]').waitFor();
  await page.locator('.pet-chat').waitFor({state:'hidden'});
  await page.locator('[name=codamount]').fill('440000');
  await page.locator('[data-quote]').filter({hasText:'Shop trả cước tạm tính'}).waitFor();
  await page.locator('#modal-form button[type=submit]').click();
  await page.waitForURL(/#shipments\//);
  const code = decodeURIComponent(new URL(page.url()).hash.split('/')[1]);
  assert.equal(await shipmentCount(), initialCount + 1);
  assert.equal(
    (await pool.query('SELECT codamount FROM shipments WHERE shipmentcode=$1', [code])).rows[0].codamount,
    420000,
  );
  await page.reload();
  await page.locator('[data-logout]').waitFor();
  assert.ok((await page.locator('body').innerText()).includes(code));
  await page.locator('.pet-launcher').click();
  await send('TEST DAILY QUOTA');
  await page.waitForFunction(() =>
    document.querySelector('.pet-availability').textContent.includes('Đã hết hạn mức'),
  );
  assert(await page.locator('.pet-composer button').isDisabled());
  const blockedCalls = calls;
  await page.reload();
  await page.locator('.pet-launcher').click();
  await page.waitForFunction(() =>
    document.querySelector('.pet-availability').textContent.includes('Đã hết hạn mức'),
  );
  assert.equal(calls, blockedCalls);
  await page.getByRole('button', { name: 'Tạo vận đơn thủ công', exact: true }).click();
  await page.locator('#modal[open]').waitFor();
  await page.locator('#modal [data-close]').first().click();
  await pool.query("UPDATE ai_quota SET retryat=now()-interval '1 second'");
  await page.locator('.pet-launcher').click();
  await page.getByRole('button', { name: 'Kiểm tra hạn mức', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.pet-composer button').disabled);
  await send(sample);
  await page.locator('#modal[open]').waitFor();
  await page.locator('.pet-chat').waitFor({state:'hidden'});
  await page.locator('.pet-launcher').click();
  await page.locator('.pet-apply').last().waitFor();
  await screenshot('ai-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator('#sidebar')
    .evaluate((sidebar) => Promise.all(sidebar.getAnimations().map((a) => a.finished)));
  const box = await page.locator('.pet-chat').boundingBox();
  assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844);
  await screenshot('ai-mobile');
  await send('TEST CREDITS');
  await page.waitForFunction(() =>
    document.querySelector('.pet-availability').textContent.includes('tín dụng'),
  );
  assert(await page.locator('.pet-composer button').isDisabled());
  await page.keyboard.press('Escape');
  assert(!(await page.locator('.pet-chat').isVisible()));
  await page.locator('#modal [data-close]').first().click();
  await page.locator('body > .shipment-pet').waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('[data-logout]').click();
  await login('quanly');
  assert(!(await page.locator('.pet-launcher').isVisible()));
  await page.goto(vite.resolvedUrls.local[0] + '#shipments');
  await page.getByText(/Chỉ tài khoản Shop được tạo vận đơn/).waitFor();
  assert.equal(await page.locator('[data-modal=createShipment]').count(), 0);
  await page.locator('[data-logout]').click();

  // Hand the six-field shipment over to the warehouse and measure it from inventory.
  const { rows: [parcel] } = await pool.query('SELECT parcelcode, length FROM parcels WHERE shipmentcode=$1', [code]);
  assert.equal(parcel.length, null);
  const dispatch = await as('dieuphoi');
  const picker = await as('layhang');
  const warehouse = await as('kho.hn');
  const { body: { data: task } } = await dispatch.post('/api/pickup-tasks')
    .send({ shipmentcode: code, assignedusercode: 'U003', sourcefacilitycode: 'HN01' }).expect(201);
  const pickup = '/api/pickup-tasks/' + task.pickuptaskcode;
  await picker.post(pickup + '/result').send({ pickupresult: 'SUCCESS' }).expect(200);
  await picker.post(pickup + '/handover').expect(200);
  await warehouse.post('/api/receipts')
    .send({ parcelcode: parcel.parcelcode, facilitycode: 'HN01', pickuptaskcode: task.pickuptaskcode }).expect(201);
  await login('kho.hn');
  await page.waitForLoadState('networkidle');
  await page.goto(vite.resolvedUrls.local[0] + '#inventory');
  await page.locator('[data-filter] input[name=query]').fill(parcel.parcelcode);
  await page.locator('[data-filter] button[type=submit]').click();
  await page.locator(`[data-modal="recordMeasurements"][data-id="${parcel.parcelcode}"]`).click();
  assert.equal(Number(await page.locator('[name=actualweight]').inputValue()), 0.5);
  for (const [field,value] of Object.entries({actuallength: '50', actualwidth: '20', actualheight: '20'})) {
    await page.locator(`[name=${field}]`).fill(value);
  }
  await screenshot('warehouse-size');
  await page.locator('#modal-form button[type=submit]').click();
  await page.locator('#modal[open]').waitFor({ state: 'hidden' });
  const { rows: [shipment] } = await pool.query(
    'SELECT estimatedshippingfee,actualshippingfee FROM shipments WHERE shipmentcode=$1', [code]);
  assert.equal(shipment.estimatedshippingfee, 15000);
  assert.equal(shipment.actualshippingfee, 24000);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: six fields, multi-turn chat, draft isolation, manual COD, fresh order, lost response/reload, quota, manual fallback, mobile, roles, warehouse measurements and repricing. No Google calls.',
  );
} finally {
  await browser?.close();
  await vite.close();
  await new Promise((r) => api.close(r));
  await pool.end();
}
