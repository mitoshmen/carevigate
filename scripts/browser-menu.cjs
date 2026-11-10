const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');const path=require('node:path');const fs=require('node:fs');
const nav=require('./browser-navigation.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const errors=[];
 const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',serviceWorkers:'block'});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 if(!process.env.DEMO_URL)await context.route('**/api/auth/**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({user:null,google:true,telegram:true})}));
 const base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
 if(process.env.DEMO_SINGLE_HTML)await context.route('**/*',r=>r.request().url()===base?r.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8')}):r.abort());
 await page.goto(base);
 if(process.env.DEMO_SINGLE_HTML)assert.equal(await page.locator('script[src],link[rel="stylesheet"]').count(),0);
 await page.locator('#menu-toggle').click();assert.equal(await page.locator('#section-menu').evaluate(e=>e.open),true);
 for(let i=0;i<12;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.querySelector('#section-menu').contains(document.activeElement)),true);}
 await page.keyboard.press('Escape');assert.equal(await page.locator('#section-menu').evaluate(e=>e.open),false);await page.waitForFunction(()=>document.querySelector('#menu-toggle')===document.activeElement);
 await nav(page,'dentists');assert.equal(await page.locator('#dentist-directory').count(),1);assert.equal(await page.locator('.mobile-quick-nav').isVisible(),true);
 for(const lang of ['ru','kk','en']){
  await page.locator('#language').selectOption(lang);
  for(const width of [320,360,390,768,900,1024,1440,1920]){
   await page.setViewportSize({width,height:900});await page.locator('#menu-toggle').click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow ${lang} ${width}`);
   const bounds=await page.locator('#section-menu').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
   await page.locator('#menu-close').click();
  }
 }
 await page.setViewportSize({width:390,height:844});await page.locator('#language').selectOption('ru');
 await nav(page,'profile');await page.locator('#profile-name').fill('Draft stays');await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.waitForFunction(()=>!document.querySelector('.app-header').inert);await page.locator('#menu-toggle').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#profile-name').inputValue(),'Draft stays');
 for(const route of ['dentists','plan','profile','billing','help','product','settings']){await nav(page,route);assert.equal(await page.evaluate(()=>window.DentalDemo.getState().route),route);}
 await nav(page,'plan');await page.locator('.mobile-quick-nav [data-menu-route="profile"]').click();assert.equal(await page.locator('.mobile-quick-nav [aria-current="page"]').getAttribute('data-menu-route'),'profile');
 await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.waitForFunction(()=>!document.querySelector('.app-header').inert);await page.locator('#theme-toggle').click();await page.locator('#quick-menu').click();await page.evaluate(()=>document.activeElement.blur());await page.screenshot({path:path.resolve('artifacts/menu-mobile-light.png'),fullPage:false});await page.locator('#menu-close').click();
 await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.waitForFunction(()=>!document.querySelector('.app-header').inert);await page.locator('#theme-toggle').click();await page.locator('#quick-menu').click();await page.screenshot({path:path.resolve('artifacts/menu-mobile-dark.png'),fullPage:false});await page.locator('#menu-close').click();
 await page.setViewportSize({width:1440,height:1000});assert.equal(await page.locator('.sidebar').isVisible(),true);assert.equal(await page.locator('.mobile-quick-nav').isVisible(),false);
 await nav(page,'dentists');await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await page.screenshot({path:path.resolve('artifacts/menu-desktop.png'),fullPage:true});
 await page.locator('#logout').click();await page.locator('#profile-doctor').click();await page.setViewportSize({width:320,height:844});await nav(page,'cases');assert.equal(await page.locator('#doctor-note').count(),1);
 assert.deepEqual(errors,[]);console.log('PASS menu: landing and role routes, focus trap/Escape/restore, draft retention, mobile shortcuts and active state, desktop sidebar, RU/KK/EN, themes, 320–1920px, no JS errors');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
