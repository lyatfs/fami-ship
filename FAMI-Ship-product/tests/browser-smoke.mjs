import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const results = [], errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = createServer(async (req, res) => {
  try {
    const path = resolve(root, 'dist', '.' + new URL(req.url, 'http://localhost').pathname);
    if (!path.startsWith(resolve(root, 'dist'))) throw new Error('Invalid path');
    const file = path === resolve(root, 'dist') ? join(path, 'index.html') : path;
    res.setHeader('Content-Type', ({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'fami-ui-'));
const browser = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],
  {windowsHide:true, stdio:'ignore'});
let socket;
try {
  let port;
  for (let n=0;n<200;n++) { try { port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]; break; } catch {await sleep(50);} }
  assert(port, 'Chrome debugging port must open');
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(origin)}`, {method:'PUT'})).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
  let seq=0; const pending=new Map();
  socket.onmessage=({data})=>{const msg=JSON.parse(data); if(msg.id){const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(msg.error):p.resolve(msg.result);}} else if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text + ': ' + (msg.params.exceptionDetails.exception?.description || ''));};
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  await call('Runtime.enable'); await call('Page.enable');
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;};
  const until=async expression=>{for(let n=0;n<100;n++){if(await evaluate(expression))return;await sleep(30);}throw new Error('UI timeout: '+expression+' '+await evaluate("JSON.stringify({error:document.querySelector('#modal-error')?.textContent,invalid:[...document.querySelectorAll(':invalid')].map(x=>({name:x.name,value:x.value,message:x.validationMessage}))})"));};
  await until("document.querySelector('[data-login]') !== null");
  const login=async (id,page='overview')=>{
    await evaluate(`sessionStorage.setItem('fami-ship-user',${JSON.stringify(id)}); sessionStorage.setItem('fami-ship-login-at',Date.now()); location.hash=${JSON.stringify('#'+page)};`);
    await call('Page.reload'); await until("document.querySelector('.app-shell') !== null");
  };
  const check=async(name,fn)=>{await fn();results.push({name,status:'PASS'});console.log('PASS',name);};
  await check('Public tracking requires matching phone',async()=>{
    await evaluate("location.hash='#tracking'");await until("document.querySelector('[data-track]') !== null");
    await evaluate("document.querySelector('[name=shipmentcode]').value='VD20261208009';document.querySelector('[name=receiverphone]').value='0000000000';document.querySelector('[data-track]').requestSubmit()");
    assert(await evaluate("document.querySelector('#track-error').textContent.length>0"));
  });
  await check('Failed public lookup clears previously displayed result',async()=>{
    await evaluate("document.querySelector('[name=receiverphone]').value='0910000009';document.querySelector('[data-track]').requestSubmit()");
    await until("document.querySelector('.public-result')!==null");
    await evaluate("document.querySelector('[name=receiverphone]').value='0000000000';document.querySelector('[data-track]').requestSubmit()");
    assert.equal(await evaluate("document.querySelector('.public-result')!==null"),false);
  });
  for(const [id,pages] of [['U006',['overview','deliveries','returns','incidents']],['U005',['warehouse','inventory']],['U007',['deliveries']],['U010',['returns','incidents']],['U001',['shipments','returns']]]) {
    for(const page of pages) await check(`${id} renders ${page}`,async()=>{await login(id,page);assert.equal(await evaluate("document.querySelectorAll('h1').length"),1);assert.equal(await evaluate("document.querySelector('.error-box')!==null"),false);});
  }
  await check('Warehouse handover then shipper completion persists outbox',async()=>{
    await login('U005','warehouse');
    await evaluate("window.confirm=()=>true;document.querySelector('[data-run=confirmDeliveryHandover]').click()");
    await until("JSON.parse(localStorage.getItem('nelms-demo-v2')).deliveryTasks.find(t=>t.deliverytaskcode==='GH022').taskstatus==='IN_PROGRESS'");
    await login('U007','deliveries/GH022');
    await evaluate("document.querySelector('[data-modal=deliveryResult]').click()");
    await until("document.querySelector('#modal-form')!==null");
    await evaluate("document.querySelector('[name=deliveryproof]').value='Biên nhận UI';document.querySelector('#modal-form').requestSubmit()");
    await until("JSON.parse(localStorage.getItem('nelms-demo-v2')).deliveryTasks.find(t=>t.deliverytaskcode==='GH022').taskstatus==='COMPLETED'");
    assert.equal(await evaluate("JSON.parse(localStorage.getItem('nelms-demo-v2')).sangOutbox.filter(e=>e.shipmentCode==='VD20261208022').length"),1);
  });
  await check('Failed storage write does not commit an in-memory cancellation',async()=>{
    await login('U006','deliveries/GH023');
    await evaluate("window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='nelms-demo-v2')throw new Error('Quota exceeded');return window.originalSetItem.call(this,k,v)};window.confirm=()=>true;document.querySelector('[data-run=cancelDelivery]').click();Storage.prototype.setItem=window.originalSetItem;location.hash='#deliveries'");
    await until("document.querySelector('.detail-header')===null");
    await evaluate("location.hash='#deliveries/GH023'");
    await until("document.querySelector('.detail-header')!==null");
    assert(await evaluate("document.querySelector('[data-run=cancelDelivery]')!==null"));
  });
  await check('Only Manager can confirm a suspected lost parcel in the UI',async()=>{
    await login('U010','incidents');
    await evaluate("document.querySelector('[data-modal=createIncident]').click()");
    await until("document.querySelector('#modal-form')!==null");
    await evaluate("document.querySelector('#modal-form [name=parcelcode]').value='K20261208007';document.querySelector('#modal-form [name=incidenttype]').value='Mất kiện';document.querySelector('#modal-form [name=description]').value='Không tìm thấy kiện khi kiểm đếm';document.querySelector('#modal-form').requestSubmit()");
    await until("!document.querySelector('#modal').open");
    const incident=await evaluate("JSON.parse(localStorage.getItem('nelms-demo-v2')).incidents.at(-1).incidentcode");
    await login('U006',`incidents/${incident}`);
    assert.equal(await evaluate("document.querySelector('[data-modal=confirmLostParcel]')!==null"),false);
    await login('U010',`incidents/${incident}`);
    await evaluate("document.querySelector('[data-modal=confirmLostParcel]').click()");
    await until("document.querySelector('#modal-form')!==null");
    await evaluate("document.querySelector('[name=resolution]').value='Quản lý xác minh thất lạc';document.querySelector('#modal-form').requestSubmit()");
    await until("JSON.parse(localStorage.getItem('nelms-demo-v2')).parcels.find(p=>p.parcelcode==='K20261208007').parcelstatus==='LOST'");
  });
  await check('Mobile delivery page has no document overflow',async()=>{
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await login('U007','deliveries');
    assert(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'));
  });
  assert.deepEqual(errors,[], 'No uncaught browser errors');
  await mkdir(join(root,'tests','evidence'),{recursive:true});
  const shot=await call('Page.captureScreenshot',{format:'png'});
  await writeFile(join(root,'tests','evidence','shipper-mobile.png'),Buffer.from(shot.data,'base64'));
  console.log(`Browser: ${results.length} checks passed`);
} catch(error) {results.push({name:'browser run',status:'FAIL',error:String(error)});throw error;}
finally {
  await mkdir(join(root,'tests','evidence'),{recursive:true});
  await writeFile(join(root,'tests','evidence','browser-results.json'),JSON.stringify({at:new Date().toISOString(),results,errors},null,2));
  socket?.close();browser.kill();await new Promise(r=>server.close(r));
}
