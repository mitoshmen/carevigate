const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const p=await c.newPage(),errors=[],writes=[];p.on('pageerror',e=>errors.push(e.message));
 const clinic='123e4567-e89b-42d3-a456-426614174001',active='123e4567-e89b-42d3-a456-426614174002',complete='123e4567-e89b-42d3-a456-426614174003';
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Almaty',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let notes=[];
 const appointments=[{id:active,clinicId:clinic,clinicName:'Проверочная больница',clinicAddress:'Тестовый адрес',clinicPhone:'+77770000000',status:'confirmed',confirmedDate:day,confirmedTime:'15:00',requestedDate:day,requestedTime:'15:00'}, {id:complete,clinicId:clinic,clinicName:'Завершённый визит',status:'completed',confirmedDate:day,confirmedTime:'09:00',requestedDate:day,requestedTime:'09:00'}];
 await p.route('**/api/**',async r=>{const url=new URL(r.request().url()),method=r.request().method();let d={};
  if(url.pathname==='/api/auth/me')d={user:{id:'test-patient',profile:{name:'Тестовый пациент',role:'patient',language:'ru'}}};
  if(url.pathname==='/api/booking/appointments')d={appointments};
  if(url.pathname==='/api/hospitals')d={hospitals:[{id:clinic,name:'Проверочная больница',queueEnabled:true,mapPublished:false}]};
  if(url.pathname==='/api/hospitals/visits/notes')d={notes};
  if(url.pathname.endsWith('/preparation')&&method==='PUT'){const body=r.request().postDataJSON();writes.push({path:url.pathname,body});notes=[{appointmentId:active,checklist:body.checklist}];d={saved:true};}
  if(url.pathname.endsWith('/feedback')&&method==='PUT'){const body=r.request().postDataJSON();writes.push({path:url.pathname,body});notes.push({appointmentId:complete,...body});d={saved:true};}
  if(url.pathname.endsWith('/feedback')&&method==='DELETE'){notes=notes.filter(n=>n.appointmentId!==complete);d={deleted:true};}
  if(url.pathname==='/api/hospitals/my/queue')d={tickets:[]};
  await r.fulfill({json:d});
 });
 await p.goto('http://127.0.0.1:4175/');await p.waitForTimeout(150);await p.evaluate(()=>window.EmQadam.open('visit'));
 await p.getByRole('heading',{name:'Проверочная больница',exact:true}).waitFor();
 const prep=p.locator('[data-eq-preparation]');await prep.locator('[name=documents]').check();await prep.locator('[name=questions]').check();await prep.locator('[name=consent]').check();await prep.getByRole('button',{name:'Сохранить подготовку',exact:true}).click();await p.getByText('Подготовка сохранена в аккаунте.',{exact:true}).waitFor();assert.deepEqual(writes[0].body,{checklist:['documents','questions'],consent:true});
 await p.locator('[data-eq-select-visit]').selectOption(complete);const feedback=p.locator('[data-eq-feedback]');await feedback.locator('[name=rating]').selectOption('4');await feedback.locator('[name=feedback]').fill('Удобно записаться.\nДобавить указатели у входа.');await feedback.locator('[name=consent]').check();await feedback.getByRole('button',{name:'Отправить отзыв',exact:true}).click();await p.getByText('Спасибо! Оценка организации визита сохранена.',{exact:true}).waitFor();assert.equal(writes[1].body.rating,4);
 await feedback.locator('[name=feedback]').focus();await p.waitForTimeout(30);assert.equal(await p.locator('.mobile-quick-nav').getAttribute('aria-hidden'),'true');
 await p.getByRole('button',{name:'Удалить отзыв',exact:true}).click();await p.getByText('Отзыв удалён.',{exact:true}).waitFor();await p.locator('[data-eq-select-visit]').selectOption(active);assert(await p.locator('[data-eq-preparation] [name=documents]').isChecked());
 // Unsaved checkbox drafts survive a tab change without being stored in browser storage.
 await p.locator('[data-eq-preparation] [name=arrival]').check();await p.getByRole('tab',{name:'До и после приёма',exact:true}).click();await p.getByRole('tab',{name:'Запись',exact:true}).click();await p.getByRole('heading',{name:'Проверочная больница',exact:true}).waitFor();assert(await p.locator('[data-eq-preparation] [name=arrival]').isChecked());
 await p.evaluate(()=>window.EmQadamComfort.open());const comfort=p.getByRole('dialog',{name:'Удобство чтения'});await comfort.locator('[name=largeText]').check();await comfort.locator('[name=reducedMotion]').check();await comfort.locator('[name=stepFree]').check();assert.equal(await p.locator('html').getAttribute('data-eq-text'),'large');await comfort.getByRole('button',{name:'Закрыть',exact:true}).click();
 for(const width of [320,375,390,430,768,1024,1366,1920]){await p.setViewportSize({width,height:900});await p.waitForTimeout(20);const size=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth}));assert(size.doc<=size.view+1,'visit overflow: '+width+' '+JSON.stringify(size));}
 await p.setViewportSize({width:390,height:844});await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await p.screenshot({path:'/tmp/emqadam-companion-mobile.png',fullPage:true,animations:'disabled'});
 await p.getByRole('tab',{name:'Маршрут внутри',exact:true}).click();await p.getByRole('button',{name:'Посмотреть пример маршрута',exact:true}).click();assert(await p.locator('[data-eq-map-form] [name=stepFree]').isChecked());assert(!(await p.locator('.eq-steps').innerText()).includes('Лестница'));
 await p.locator('[name=from]').selectOption('stairs1');await p.getByRole('button',{name:'Построить маршрут',exact:true}).click();await p.getByText(/Подходящий путь не найден/).waitFor();await p.locator('[name=from]').selectOption('entry');await p.getByRole('button',{name:'Построить маршрут',exact:true}).click();await p.locator('[data-eq-map-dest=desk] .eq-map-hit').click();assert.equal(await p.locator('[name=to]').inputValue(),'desk');
 for(const width of [320,390,768,1024,1366,1920]){await p.setViewportSize({width,height:900});const size=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth}));assert(size.doc<=size.view+1,'map overflow: '+width+' '+JSON.stringify(size));}
 await p.setViewportSize({width:1366,height:900});await p.screenshot({path:'/tmp/emqadam-route-desktop-v2.png',fullPage:true,animations:'disabled'});
 const activeTab=p.locator('.eq-tabs [aria-selected=true]');assert.equal(await activeTab.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(23, 107, 214)');assert.equal(await activeTab.evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
 await p.reload();assert.equal(await p.locator('html').getAttribute('data-eq-text'),'large');assert.equal(await p.locator('html').getAttribute('data-eq-motion'),'reduced');
 assert.deepEqual(errors,[]);console.log('PASS: nearest visit, private preparation, draft retention, feedback create/delete, keyboard panel hiding, large text, reduced motion, step-free preference, clickable map and 8 viewport sizes; no page errors.');await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
