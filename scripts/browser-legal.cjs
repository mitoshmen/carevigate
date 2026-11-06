const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
 if(process.env.DEMO_SINGLE_HTML)await context.route('**/*',r=>r.request().url()===base?r.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8')}):r.abort());
 await page.goto(base);
 for(const route of ['terms','privacy','copyright']){
  await page.locator('.footer-legal [data-legal="'+route+'"]').click();assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),null);assert.equal(await page.locator('.legal-document').count(),1);assert.ok((await page.locator('#legal-title').innerText()).length>5);
  for(const lang of ['ru','en','kk']){
   await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.locator('#language').selectOption(lang);assert.equal(await page.locator('html').getAttribute('lang'),lang);
   for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${route}/${lang}/${width}`);}
  }
  await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.locator('#language').selectOption('ru');await page.locator('#theme-toggle').click();assert.equal(await page.locator('.legal-related a').count(),3);
  await page.locator('[data-home]').first().click();assert.equal(await page.locator('#legacy-hero-title').count(),1);
 }
 await page.locator('#profile-patient').click();await page.locator('.footer-legal [data-legal="privacy"]').click();assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),'patient');
 assert.match(await page.locator('.legal-document').innerText(),/dentalx_demo_v1/);assert.match(await page.locator('.legal-document').innerText(),/localStorage/);assert.match(await page.locator('.legal-document').innerText(),/2ГИС/);
 await page.reload();assert.equal(await page.locator('#legal-title').innerText(),'Политика конфиденциальности');
 await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.locator('#menu-toggle').click();await page.locator('.legal-menu-links [data-legal="copyright"]').click();assert.equal(await page.locator('#section-menu').evaluate(e=>e.open),false);assert.match(await page.locator('.legal-document').innerText(),/MIT/);
 if(!process.env.DEMO_SINGLE_HTML){
  const noJs=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});const staticPage=await noJs.newPage();
  for(const lang of ['ru','en','kk'])for(const route of ['terms','privacy','copyright']){
   const response=await staticPage.goto(base+route+(lang==='ru'?'':'-'+lang)+'.html');assert.equal(response.status(),200);assert.equal(await staticPage.locator('html').getAttribute('lang'),lang);assert.equal(await staticPage.locator('.legal-document').count(),1);assert.equal(await staticPage.locator('script').count(),0);assert.equal(await staticPage.locator('.legal-language-links a').count(),3);
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS legal: anonymous and signed-in access, 3 documents, footer/menu/related links, role retained, reload, home, RU/EN/KK, themes and 320–1440px; standalone pages readable without JavaScript');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
