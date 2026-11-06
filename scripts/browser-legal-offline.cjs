const {chromium}=require('/workspace/browser-tools/node_modules/playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const context=await browser.newContext({serviceWorkers:'allow'});const page=await context.newPage();
 await page.goto('http://localhost:4175/',{waitUntil:'networkidle'});await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await context.setOffline(true);
 for(const [file,title] of [['privacy.html','Политика конфиденциальности'],['terms-en.html','Terms of use'],['copyright-kk.html','Авторлық құқық']]){
  await page.goto('http://localhost:4175/'+file,{waitUntil:'domcontentloaded'});assert.equal(await page.locator('#legal-title').innerText(),title);assert.equal(await page.locator('.legal-document').count(),1);
 }
 console.log('PASS legal offline: service worker serves the requested static legal document in RU/EN/KK');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
