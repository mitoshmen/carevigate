const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');const nav=require('./browser-navigation.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:390,height:600},serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
 if(process.env.DEMO_SINGLE_HTML)await page.route('**/*',r=>r.request().url()===base?r.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8')}):r.abort());
 await page.goto(base);await page.locator('#profile-doctor').click();await page.locator('#doctor-note').fill('Preserve home navigation');await page.locator('#mark-reviewed').click();
 await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.waitForTimeout(80);await page.evaluate(()=>scrollTo(0,450));await page.waitForFunction(()=>document.querySelector('.app-header').getAttribute('aria-hidden')==='true');
 await page.evaluate(()=>scrollTo(0,250));await page.waitForFunction(()=>document.querySelector('.app-header').getAttribute('aria-hidden')==='false');
 await page.locator('#menu-toggle').click();await page.locator('#section-menu').evaluate(el=>el.scrollTop=280);
 const positions=await page.evaluate(()=>({title:document.querySelector('.section-menu-head').getBoundingClientRect().bottom,dialog:document.querySelector('#section-menu').getBoundingClientRect().top}));assert.ok(positions.title<positions.dialog,'menu heading must scroll away');
 await page.screenshot({path:'artifacts/menu-header-scrolled.png'});await page.keyboard.press('Escape');
 for(const route of ['cases','dentists','plan','profile','billing','help','product','settings']){
  await nav(page,route);await page.locator('.back-home').click();
  assert.equal(await page.evaluate(()=>window.DentalDemo.getState().route),'home');assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),'doctor');assert.equal(await page.locator('#legacy-hero-title').count(),1);
 }
 await nav(page,'cases');assert.equal(await page.locator('#doctor-note').inputValue(),'Preserve home navigation');
 await page.locator('.brand').click();assert.equal(await page.evaluate(()=>window.DentalDemo.getState().route),'home');
 await nav(page,'settings');await page.locator('#logout').click();await page.locator('#create-demo-account').click();await page.locator('#billing-close').click();assert.equal(await page.locator('#legacy-hero-title').count(),1);
 await page.locator('#profile-patient').click();await nav(page,'profile');await page.locator('.back-home').click();assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),'patient');
 await page.setViewportSize({width:1440,height:900});await nav(page,'plan');await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,450)});await page.waitForTimeout(100);assert.equal(await page.locator('.app-header').getAttribute('aria-hidden'),'false');
 assert.deepEqual(errors,[]);console.log('PASS header/home: down hides/up restores, menu title scrolls without overlap, all sections return home, role/notes preserved, brand and registration home, desktop header retained');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
