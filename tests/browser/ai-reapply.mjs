import {chromium} from 'playwright';
import assert from 'node:assert/strict';
// Requires the local demo server. AI is mocked; no Gemini calls or shipment saves.
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.APP_URL||'http://localhost:4173');await page.locator('[name=username]').fill('shop.an');await page.locator('[name=password]').fill('demo123');await page.locator('[data-login] button[type=submit]').click();
 await page.route('**/api/ai/status',r=>r.fulfill({json:{data:{eligible:true,available:true,provider:'fake'}}}));
 let requests=0;
 await page.route('**/api/ai/shipment-draft',r=>{requests++;return requests===2?r.fulfill({status:503,json:{error:{message:'Test provider failure'}}}):r.fulfill({json:{data:{version:1,status:'DRAFT',fields:{receivername:'An',weight:.5,codamount:450000},issues:[]}}});});
 const openChat=async()=>{await page.locator('.pet-launcher').click();await page.waitForFunction(()=>!document.querySelector('.pet-composer button').disabled);};
 await openChat();await page.locator('#pet-input').fill('Mẫu kiểm tra');await page.locator('#pet-input').press('Enter');await page.locator('.pet-apply').click();
 assert.equal(await page.locator('[name=receivername]').inputValue(),'An');
 await page.locator('[name=codamount]').fill('420000');await openChat();await page.locator('.pet-apply').click();assert.equal(await page.locator('[name=codamount]').inputValue(),'420000');
 await openChat();await page.locator('#pet-input').fill('Yêu cầu lỗi');await page.locator('#pet-input').press('Enter');await page.getByText('Test provider failure',{exact:true}).waitFor();assert(await page.locator('.pet-apply').isEnabled());await page.locator('.pet-apply').click();assert.equal(await page.locator('[name=codamount]').inputValue(),'420000');
 assert.equal(await page.locator('#pet-input').inputValue(),'Yêu cầu lỗi');
 assert.equal(requests,2);assert.deepEqual(errors,[]);
 await page.keyboard.press('Escape');
 await page.locator('#modal[open]').waitFor({state:'hidden'});
 await openChat();
 assert.equal(await page.locator('.pet-apply').count(),0);
 await page.locator('.pet-collapse').click();
 await page.locator('[data-logout]').click();
 console.log('PASS: draft cleared after Escape; repeat application preserves edits; draft survives failed AI request; no extra AI requests or saved shipments.');
}finally{await browser.close();}
