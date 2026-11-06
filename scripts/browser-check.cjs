const { chromium } = require('/workspace/browser-tools/node_modules/playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];page.on('pageerror', e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:3000',{waitUntil:'networkidle'});
 await page.locator('#ai-status').filter({hasText:'нужен ключ'}).waitFor();
 assert.equal(await page.locator('iframe').count(),0);
 await page.locator('#account-open').click();
 await page.locator('#auth-status').filter({hasText:'ещё не настроен'}).waitFor();
 assert.equal(await page.locator('#login-google').isDisabled(),true);
 assert.equal(await page.locator('#login-telegram').isDisabled(),true);
 await page.locator('#account-close').click();
 await page.screenshot({path:'artifacts/desktop.png',fullPage:true});
 await page.locator('#scan').setInputFiles('/workspace/dental-x/artifacts/test-scan.png');
 await page.locator('#consent').check();
 await page.locator('#analyze').click();
 await page.locator('#scan-status').filter({hasText:'Анализ завершён'}).waitFor({timeout:120000});
 assert.equal(await page.locator('#preview').evaluate(e=>e.width),640);
 await page.locator('#question').fill('Как подготовиться?');await page.locator('#send').click();
 await page.locator('.message.error').filter({hasText:'Gemini не подключён'}).waitFor();
 const downloadPromise=page.waitForEvent('download');await page.locator('#export').click();
 const download=await downloadPromise;await download.saveAs('artifacts/visit.txt');
 assert.match(fs.readFileSync('artifacts/visit.txt','utf8'),/Это не диагноз/);
 for(const width of [360,390,768]) {
  await page.setViewportSize({width,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow at ${width}`);
 }
 await page.setViewportSize({width:390,height:844});await page.reload({waitUntil:'networkidle'});await page.screenshot({path:'artifacts/mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: desktop/mobile widths, no iframe, real YOLO upload, explicit missing-key chat, report export, no JS errors');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
