const nav=require('./browser-navigation.cjs');
const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),KEY='dentalx_demo_v1';
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});const errors=[];
 const context=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Asia/Qyzylorda',serviceWorkers:'block'});const page=await context.newPage();const requests=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 await page.route('**/*',route=>route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(root,'client/public/downloads/Dental-X-Demo.html'),'utf8')}));
 await page.goto('http://127.0.0.1:3998/demo.html',{waitUntil:'networkidle'});await page.locator('#profile-patient').tap();await page.locator('[data-check="1"]').tap();await page.locator('#language').selectOption('kk');
 assert.equal(await page.locator('html').getAttribute('lang'),'kk');assert.equal(requests.length,1);assert.equal(await page.locator('script[src],link[rel="stylesheet"]').count(),0);assert.equal(await page.locator('iframe').count(),0);
 await page.screenshot({path:path.join(root,'artifacts/demo-single-file-mobile-kk.png'),fullPage:true});console.log('PASS single HTML: mobile touch, Kazakh, local workflow, zero subresource/API requests');
 const tabs=await b.newContext({serviceWorkers:'block'});const a=await tabs.newPage();await a.goto('http://127.0.0.1:4175/',{waitUntil:'networkidle'});await a.locator('#profile-doctor').click();const other=await tabs.newPage();await other.goto('http://127.0.0.1:4175/',{waitUntil:'networkidle'});
 await a.locator('#doctor-note').fill('Latest note from first tab');await a.locator('#mark-reviewed').click();await other.locator('#storage-notice').waitFor({state:'visible'});await other.locator('#doctor-note').fill('Stale note from second tab');await other.locator('#mark-reviewed').click();
 assert.equal(await a.evaluate(key=>JSON.parse(localStorage.getItem(key)).cases[0].notes,KEY),'Latest note from first tab');await other.reload({waitUntil:'networkidle'});assert.equal(await other.locator('#doctor-note').inputValue(),'Latest note from first tab');console.log('PASS multiple tabs: stale edit cannot overwrite newer stored plan');
 const offline=await b.newContext({serviceWorkers:'allow'});const p=await offline.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:4175/',{waitUntil:'networkidle'});await p.locator('#profile-patient').click();await p.locator('[data-check="2"]').click();await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await offline.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});await p.locator('#main').waitFor();assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).cases[0].checklist[2],KEY),true);await nav(p,'help');await p.locator('[data-topic="1"]').click();assert.match(await p.locator('#chat-log').innerText(),/подготов|Подготов/);console.log('PASS installed web shell: reload and guide work offline; saved plan retained');
 assert.deepEqual(errors,[]);await b.close();
})().catch(error=>{console.error(error);process.exit(1)});
