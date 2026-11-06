const nav=require('./browser-navigation.cjs');
const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..'),base='http://127.0.0.1:4175/',KEY='dentalx_demo_v1';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],external=[];
 async function open(options={},init){
  const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'dark',serviceWorkers:'block',...options});
  if(init)await context.addInitScript(init);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1'))external.push(r.url());});
  await page.goto(base,{waitUntil:'networkidle'});await page.locator('#find-dentist').click();return page;
 }
 const page=await open();
 assert.equal(await page.locator('.directory-doctor-card').count(),3);
 assert.match(await page.locator('.directory-disclosure').innerText(),/вымышлены/);
 await page.locator('[data-directory-city="astana"]').click();
 assert.equal(await page.locator('#directory-city').inputValue(),'astana');
 assert.equal(await page.locator('.directory-doctor-pin').count(),3);
 await page.locator('.directory-doctor-card [data-directory-card="astana-2"]').click();
 assert.equal(await page.locator('#directory-card-astana-2').getAttribute('class').then(x=>x.includes('is-selected')),true);
 assert.equal(await page.locator('.directory-doctor-pin[data-directory-card="astana-2"]').getAttribute('aria-pressed'),'true');
 await page.locator('#directory-specialty').selectOption('orthodontics');
 assert.equal(await page.locator('.directory-doctor-card').count(),1);
 await page.locator('#directory-search').fill('no match <img src=x onerror="window.__xss=1">');
 assert.equal(await page.locator('.directory-doctor-card').count(),0);assert.equal(await page.evaluate(()=>window.__xss),undefined);
 await page.locator('#directory-reset').click();assert.equal(await page.locator('.directory-doctor-card').count(),3);
 await page.locator('#directory-search').fill('Тимур');assert.equal(await page.locator('.directory-doctor-card').count(),1);
 await page.locator('#directory-search').fill('');
 for(const city of ['almaty','shymkent','karaganda','aktobe','astana']){
  await page.locator('#directory-city').selectOption(city);assert.equal(await page.locator('.directory-doctor-card').count(),3);
  assert.equal(new URL(await page.locator('#directory-real-map').getAttribute('href')).pathname.split('/')[1],city);
 }
 await page.locator('#directory-specialty').selectOption('children');
 for(const lang of ['kk','en','ru']){
  await page.locator('#language').selectOption(lang);assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.locator('#directory-city').inputValue(),'astana');assert.equal(await page.locator('#directory-specialty').inputValue(),'children');
  assert.equal(await page.locator('.directory-doctor-card').count(),1);
  for(const width of [320,360,390,768,1440,1920]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`directory overflow ${lang}/${width}`);}
 }
 await page.locator('#directory-specialty').selectOption('all');await page.locator('#directory-map-country').click();
 await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0)});
 await page.screenshot({path:path.join(root,'artifacts/map-directory-desktop.png'),fullPage:true});
 await page.locator('#theme-toggle').click();await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0)});
 await page.screenshot({path:path.join(root,'artifacts/map-directory-mobile.png'),fullPage:true});
 const location=await open({permissions:['geolocation'],geolocation:{latitude:51.1694,longitude:71.4491}});
 await location.locator('#directory-locate').click();await location.waitForFunction(()=>document.querySelector('#directory-city').value==='astana');
 assert.match(await location.locator('#directory-location-status').innerText(),/ближайший/);
 assert.equal(await location.locator('.directory-distance').count(),3);
 const saved=await location.evaluate(key=>localStorage.getItem(key),KEY);assert.doesNotMatch(saved,/latitude|longitude|51\.1694|71\.4491/);
 const mapUrl=await location.locator('#directory-real-map').getAttribute('href');assert.doesNotMatch(mapUrl,/latitude|longitude|51\.1694|71\.4491/);
 await location.locator('#logout').click();await location.locator('#find-dentist').click();assert.equal(await location.locator('.directory-distance').count(),0);
 const denied=await open({},()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok,fail)=>fail({code:1})},configurable:true}));
 await denied.locator('#directory-locate').click();assert.match(await denied.locator('#directory-location-status').innerText(),/не разрешён/);
 await denied.locator('#directory-city').selectOption('shymkent');assert.equal(await denied.locator('.directory-doctor-card').count(),3);
 const timeout=await open({},()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok,fail)=>fail({code:3})},configurable:true}));
 await timeout.locator('#directory-locate').click();assert.match(await timeout.locator('#directory-location-status').innerText(),/слишком много времени/);
 const delayed=await open({},()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:ok=>window.__locationCallback=ok},configurable:true}));
 await delayed.locator('#directory-locate').click();await delayed.locator('#logout').click();
 await delayed.evaluate(()=>window.__locationCallback({coords:{latitude:51.1694,longitude:71.4491}}));await delayed.locator('#find-dentist').click();
 assert.equal(await delayed.locator('#directory-city').inputValue(),'almaty');assert.equal(await delayed.locator('.directory-distance').count(),0);
 const manual=await open({},()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:ok=>window.__locationCallback=ok},configurable:true}));
 await manual.locator('#directory-locate').click();await manual.locator('#directory-city').selectOption('aktobe');
 await manual.evaluate(()=>window.__locationCallback({coords:{latitude:51.1694,longitude:71.4491}}));
 assert.equal(await manual.locator('#directory-city').inputValue(),'aktobe');assert.equal(await manual.locator('.directory-distance').count(),0);
 const native=await open({},()=>{window.Capacitor={isNativePlatform:()=>true};});
 await native.locator('#directory-locate').click();assert.match(await native.locator('#directory-location-status').innerText(),/вручную/);
 // The downloadable HTML must include the same map without requesting subresources.
 const singleContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const single=await singleContext.newPage();let requests=0;
 single.on('pageerror',e=>errors.push(e.message));single.on('request',()=>requests++);
 await single.route('**/*',route=>route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(root,'client/public/downloads/Dental-X-Demo.html'),'utf8')}));
 await single.goto('http://127.0.0.1:3998/map-demo.html');await single.locator('#find-dentist').click();await single.locator('#directory-city').selectOption('karaganda');
 assert.equal(await single.locator('.directory-doctor-card').count(),3);assert.equal(requests,1);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS directory: entry CTA, five cities, three demo cards, search/specialty/empty/XSS, list↔map, RU/KK/EN, theme, 320–1920px, geo success/denied/timeout/stale callback/native fallback, coordinates not saved or sent, standalone no external requests');
 await browser.close();
})().catch(error=>{console.error(error);process.exit(1)});
