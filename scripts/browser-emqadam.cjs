const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[];const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));
 const clinic='123e4567-e89b-42d3-a456-426614174001';
 await page.route('**/api/**',async route=>{const u=new URL(route.request().url());let d={};
 if(u.pathname==='/api/auth/me')d={user:null};
 if(u.pathname==='/api/auth/providers')d={google:false,telegram:false};
 if(u.pathname==='/api/hospitals')d={hospitals:[]};
 await route.fulfill({json:d});});
 await page.goto('http://127.0.0.1:4175/');await page.waitForTimeout(500);
 await page.getByRole('heading',{name:'Забота начинается с понятного шага'}).waitFor();
 await page.screenshot({path:'/tmp/emqadam-home-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Запись и маршрут',exact:true}).click();
 await page.getByRole('heading',{name:'Ваш путь к приёму'}).waitFor();
 await page.getByRole('tab',{name:'Маршрут внутри'}).click();
 await page.getByRole('button',{name:'Посмотреть пример маршрута'}).click();
 assert.equal(await page.locator('.eq-map').count(),2);
 assert.match(await page.locator('[data-eq-route-result]').innerText(),/Лестница/);
 await page.locator('[name=stepFree]').check();await page.getByRole('button',{name:'Построить маршрут'}).click();
 const steps=await page.locator('.eq-steps').innerText();assert(!steps.includes('Лестница'));assert(steps.includes('Лифт'));
 await page.screenshot({path:'/tmp/emqadam-route-mobile.png',fullPage:true});
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert(!overflow,'overflow at '+width);}
 await page.setViewportSize({width:390,height:844});await page.locator('#theme-toggle').click();await page.waitForTimeout(150);await page.getByRole('tab',{name:'Маршрут внутри'}).click();await page.getByRole('button',{name:'Посмотреть пример маршрута'}).click();await page.screenshot({path:'/tmp/emqadam-route-light.png',fullPage:true});
 await page.getByRole('tab',{name:'Мой талон'}).click();await page.getByRole('heading',{name:'Ваши талоны'}).waitFor();
 // Fresh QR link opens the public route page without selecting a role.
 const guest=await c.newPage();guest.on('pageerror',e=>errors.push(e.message));await guest.route('**/api/**',r=>r.fulfill({json:{hospitals:[],user:null}}));await guest.goto('http://127.0.0.1:4175/?hospital='+clinic+'&from=entry#hospitals');await guest.getByRole('heading',{name:'От входа до кабинета'}).waitFor();
 assert.deepEqual(errors,[]);console.log('PASS: homepage, route, step-free route, empty queue, public QR link, widths 320/390/768/1440, theme switch; no page errors.');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
