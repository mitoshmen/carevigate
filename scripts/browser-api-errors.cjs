const { chromium }=require('/workspace/browser-tools/node_modules/playwright');
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');const publicRoot=path.join(root,'client/public');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 for(const standalone of [true,false]){
  const page=await browser.newPage();const errors=[],apiRequests=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('dxIntro','1'));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());const pathname=url.pathname;
   if(pathname.startsWith('/api/')){apiRequests.push(pathname);await route.fulfill({status:200,contentType:'application/xml',body:'<?xml version="1.0"?><Error><Code>NoSuchKey</Code></Error>'});return;}
   if(pathname==='/preview.html'){
    await route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(standalone?path.join(publicRoot,'downloads/Dental-X.html'):path.join(publicRoot,'dental-x-original.html'),'utf8')});return;
   }
   if(['api-client.js','auth-bridge.js','web-platform.js'].includes(pathname.slice(1))){await route.fulfill({status:200,contentType:'application/javascript',body:fs.readFileSync(path.join(publicRoot,pathname.slice(1)),'utf8')});return;}
   external.push(url.origin+pathname);await route.fulfill({status:404,contentType:'text/plain',body:''});
  });
  await page.goto('http://127.0.0.1:3999/preview.html',{waitUntil:'networkidle'});
  await page.locator('#fileInput').setInputFiles(path.join(root,'artifacts/test-scan.png'));
  await page.locator('#scanConsent').check();await page.locator('#btnGo').click();
  await page.waitForTimeout(150);
  const scan=await page.locator('#errBox').textContent();
  assert.doesNotMatch(scan,/Unexpected token|<\?xml|NoSuchKey/);
  assert.match(scan,standalone?/копия интерфейса|опубликованн|сервере Dental-X/:/не вернул данные|маршрут API/);
  assert.equal(await page.locator('#statsCard').isVisible(),false);
  await page.evaluate(()=>openAiPanel());await page.locator('#aiConsent').check();await page.locator('#aiInput').fill('Как подготовиться?');await page.locator('#aiSend').click();
  await page.waitForFunction(()=>/опубликованн|не вернул данные|маршрут API/.test(document.getElementById('aiMsgs').textContent));
  const chat=await page.locator('#aiMsgs').textContent();assert.doesNotMatch(chat,/Unexpected token|<\?xml|NoSuchKey/);
  assert.match(chat,standalone?/копия интерфейса|опубликованн|сервере Dental-X/:/не вернул данные|маршрут API/);
  await page.locator('#dentalx-auth-widget .toggle').click();await page.waitForTimeout(150);
  const auth=await page.locator('#dentalx-auth-widget .message').textContent();
  assert.match(auth,standalone?/файл|копия|опубликованн/:/не вернул данные|маршрут API/);
  assert.doesNotMatch(auth,/OAuth-реквизитов|Unexpected token/);
  if(standalone){assert.deepEqual(apiRequests,[]);assert.deepEqual(external,[]);}
  assert.deepEqual(errors,[]);console.log('PASS',standalone?'downloaded HTML on HTTP preview: no API/external requests':'hosted interface with XML API: clear errors, no fake results');await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
