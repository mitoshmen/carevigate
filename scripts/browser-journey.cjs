const {chromium}=require('/workspace/browser-tools/node_modules/playwright');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const nav=require('./browser-navigation.cjs');
const KEY='dentalx_demo_v1',base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',serviceWorkers:'block'});
 if(process.env.DEMO_SINGLE_HTML)await context.route('**/*',r=>r.request().url()===base?r.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8')}):r.abort());
 const page=await context.newPage(),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(base).origin)external.push(r.url());});
 const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
 async function top(){await page.evaluate(()=>{document.activeElement?.blur();scrollTo(0,0)});await page.locator('#menu-toggle').waitFor({state:'visible'});}
 async function role(name){await top();await page.locator('#logout').click();await page.locator('#profile-'+name).click();}
 async function book(time){await page.locator('[data-visit-time="'+time+'"]').click();await page.locator('#visit-consent').check();await page.locator('#visit-submit').click();await page.locator('#prepare-open').waitFor();}
 await page.goto(base);await page.locator('#profile-patient').click();await nav(page,'dentists');
 await page.locator('.directory-doctor-card [data-book-doctor="almaty-1"]').click();assert.equal(await page.locator('#visit-form').count(),1);
 const date=await page.locator('#visit-date').inputValue();assert.equal((await read()).journey.appointments.length,0);await book('09:00');
 let visit=(await read()).journey.appointments[0];assert.equal(visit.status,'requested');assert.equal((await read()).cases[0].appointment,date);
 await page.locator('[data-reschedule="'+visit.id+'"]').click();await book('10:00');assert.equal((await read()).journey.appointments[0].time,'10:00');
 await page.locator('#reminder-consent').check();await page.locator('#reminder-preview').click();assert.match(await page.locator('#reminder-example').innerText(),/Dental X AI/);assert.equal((await read()).journey.reminders[0].enabled,true);
 await page.locator('#prepare-open').click();for(let i=0;i<4;i++)assert.equal((await page.locator('[data-prepare-check="'+i+'"]').locator('..').innerText()).trim(),await page.evaluate(i=>window.DentalDemo.getText('check'+i),i));await page.locator('#prepare-goal').fill('Discuss next visit');await page.locator('#prepare-question').fill('What should I bring?');await page.locator('[data-prepare-check="0"]').check();await page.locator('#prepare-form').evaluate(f=>f.requestSubmit());
 assert.equal((await read()).userProfiles.patient.goal,'Discuss next visit');assert.equal((await read()).cases[0].checklist[0],true);assert.deepEqual((await read()).cases[0].questions,['What should I bring?']);
 await top();await page.waitForFunction(()=>getComputedStyle(document.querySelector('#toast')).opacity==='0');await page.waitForFunction(()=>Math.abs(document.querySelector('.app-header').getBoundingClientRect().top)<1);await page.screenshot({path:path.resolve('artifacts/journey-patient-mobile.png'),fullPage:false});
 await role('doctor');await nav(page,'clinic');await page.locator('#clinic-date').fill(date);
 await page.locator('[data-confirm-visit="'+visit.id+'"]').click();assert.equal((await read()).journey.appointments[0].status,'confirmed');
 const note='Illustrative after-visit note <img src=x onerror="window.__xss=1">';await page.locator('#aftercare-'+visit.id).fill(note);await page.locator('[data-aftercare="'+visit.id+'"]').evaluate(f=>f.requestSubmit());
 await page.locator('[data-complete-visit="'+visit.id+'"]').click();assert.equal((await read()).journey.appointments[0].status,'completed');
 await page.locator('[data-clinic-slot="11:00"]').click();assert.equal((await read()).journey.closedSlots.length,1);
 await page.setViewportSize({width:1440,height:1000});await top();await page.screenshot({path:path.resolve('artifacts/journey-clinic-desktop.png'),fullPage:false});
 // A different case is visible to the clinic, but must not enter the patient's export.
 await nav(page,'cases');await page.locator('[data-case="DX-002"]').click();await nav(page,'booking');await book('14:00');assert.equal((await read()).journey.appointments[1].caseId,'DX-002');
 await role('patient');await nav(page,'visits');assert.equal(await page.locator('.visit-record').count(),1);assert.ok((await page.locator('.journey-note').innerText()).includes(note));assert.equal(await page.evaluate(()=>window.__xss),undefined);
 await nav(page,'booking');assert.equal(await page.locator('[data-visit-time="11:00"]').isDisabled(),true);assert.equal(await page.locator('[data-visit-time="14:00"]').isDisabled(),true);await book('15:00');
 const pending=(await read()).journey.appointments.find(a=>a.caseId==='DX-001'&&a.status==='requested');await page.locator('[data-cancel-visit="'+pending.id+'"]').click();await page.locator('#confirm-accept').click();await page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).journey.appointments.find(a=>a.id===id).status==='cancelled',{key:KEY,id:pending.id});
 await nav(page,'settings');const download=page.waitForEvent('download');await page.locator('#export-data').click();const data=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));assert.ok(data.journey.appointments.every(a=>a.caseId==='DX-001'));assert.equal(data.journey.closedSlots.length,0);assert.ok(data.journey.reminders.every(a=>a.caseId==='DX-001'));
 await nav(page,'visits');await page.reload();assert.equal(await page.locator('.visit-record').count(),2);assert.equal((await read()).userProfiles.patient.goal,'Discuss next visit');
 for(const route of ['visits','booking']){
  await nav(page,route);
  for(const lang of ['ru','en','kk']){await top();await page.locator('#language').selectOption(lang);for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow ${route}/${lang}/${width}`);}}
 }
 await top();await page.locator('#language').selectOption('ru');await role('doctor');await nav(page,'clinic');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'clinic overflow '+width);}
 await page.locator('#aftercare-'+visit.id).fill('Unsaved draft must be discarded on reload');await top();await page.locator('#language').selectOption('en');
 await page.evaluate(key=>window.dispatchEvent(new StorageEvent('storage',{key,newValue:null})),KEY);await page.locator('#storage-notice [data-action="reload-data"]').click();assert.equal(await page.locator('#aftercare-'+visit.id).inputValue(),note);
 await top();await page.locator('#language').selectOption('ru');
 await top();await page.locator('#theme-toggle').click();await nav(page,'visits');await top();await page.locator('#menu-toggle').click();assert.equal(await page.locator('#section-menu [data-menu-route="clinic"]').count(),1);await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS journey: directory→booking, reschedule/cancel, collision/closures, doctor confirmation/completion/notes, patient dashboard and preparation, consent-only reminder preview, per-case export, reload, XSS escaping, languages/themes and 320–1440px, no JS errors/external traffic');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
