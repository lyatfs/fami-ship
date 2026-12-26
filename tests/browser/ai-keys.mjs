import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
try {
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let configured=false,saves=0,deletes=0;
 await page.route('**/api/ai/status',r=>r.fulfill({json:{data:{eligible:true,available:configured,provider:'gemini',keyMode:'user',code:configured?null:'AI_KEY_REQUIRED',credential:{configured,lastFour:configured?'abcd':null}}}}));
 await page.route('**/api/ai/credential',async r=>{
  if(r.request().method()==='PUT'){assert.equal(r.request().postDataJSON().apiKey,'test-browser-api-key-abcd');configured=true;saves++;}
  else {assert.equal(r.request().method(),'DELETE');configured=false;deletes++;}
  await r.fulfill({json:{data:{configured,lastFour:configured?'abcd':null}}});
 });
 const signIn=async(user)=>{await page.locator('[name=username]').fill(user);await page.locator('[name=password]').fill('demo123');await page.locator('[data-login] button[type=submit]').click();};
 await page.goto(process.env.APP_URL||'http://localhost:4173');await signIn('shop.an');await page.locator('.pet-launcher').click();
 await page.locator('#pet-api-key').waitFor({state:'visible'});assert(await page.locator('.pet-composer').isHidden());
 await page.locator('#pet-provider').selectOption('gemini');
 await page.locator('#pet-api-key').fill('test-browser-api-key-abcd');await page.locator('.pet-key-form [type=submit]').click();
 await page.waitForFunction(()=>!document.querySelector('.pet-composer button').disabled);assert.equal(saves,1);assert.equal(await page.locator('#pet-api-key').inputValue(),'');
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.ok(!storage.includes('test-browser-api-key-abcd'));
 await page.reload();await page.locator('.pet-launcher').click();await page.waitForFunction(()=>!document.querySelector('.pet-composer button').disabled);assert(await page.locator('.pet-key-settings').isHidden());
 await page.locator('.pet-key-toggle').click();await page.locator('.pet-key-delete').click();await page.waitForFunction(()=>document.querySelector('.pet-composer').hidden);assert.equal(deletes,1);
 await page.locator('#pet-api-key').fill('unsaved-key-should-be-cleared');await page.locator('[data-logout]').focus();await page.keyboard.press('Enter');
 await signIn('shop.moc');await page.locator('.pet-launcher').click();await page.locator('#pet-api-key').waitFor({state:'visible'});assert.equal(await page.locator('#pet-api-key').inputValue(),'');
 assert.deepEqual(errors,[]);await page.locator('[data-logout]').focus();await page.keyboard.press('Enter');
 console.log('PASS: key entry, save, reload, delete, no browser storage, account switch clears input. API mocked; no Gemini quota consumed.');
}finally{await browser.close();}
