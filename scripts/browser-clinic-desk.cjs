const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const out='/workspace/deliverables/Carevigate-Clinic-Desk-2026-11-30';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']}),ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));
 const uid='123e4567-e89b-42d3-a456-426614174002',cid='123e4567-e89b-42d3-a456-426614174001',aid='123e4567-e89b-42d3-a456-426614174003';
 let assigned=true,confirmed=false;
 await ctx.route('**/api/**',async route=>{
  const r=route.request(),u=new URL(r.url());let d={};
  if(u.pathname==='/api/auth/me')d={user:{id:uid,ownerPanelVisible:true,profile:{name:'Тестовый менеджер',role:'patient',language:'ru'}}};
  if(u.pathname==='/api/auth/providers')d={google:true,telegram:true};
  if(u.pathname==='/api/clinic-desk')d={clinics:assigned?[{id:cid,name:'Тестовая клиника'}]:[]};
  if(u.pathname===`/api/clinic-desk/${cid}/appointments`)d={appointments:[{id:aid,name:'Тестовый пациент',phone:'+77000000000',status:confirmed?'confirmed':'requested',requestedDate:'2026-12-01',requestedTime:'10:00',confirmedDate:confirmed?'2026-12-01':null,confirmedTime:confirmed?'10:00':null}],reschedules:[]};
  if(r.method()==='PATCH'&&u.pathname.includes('/api/clinic-desk/')){writes.push(r.postDataJSON());confirmed=true;d={ok:true};}
  if(u.pathname==='/api/owner/clinic-desk'){
   if(r.method()==='PUT'){writes.push(r.postDataJSON());d={ok:true};}
   else d={clinics:[{id:cid,name:'Тестовая клиника'}],managers:[{id:uid,userId:uid,clinicId:cid,active:true,name:'Тестовый менеджер',clinicName:'Тестовая клиника'}],audit:[]};
  }
  if(u.pathname==='/api/owner/users')d={users:[{id:uid,name:'Тестовый менеджер'}],audit:[]};
  if(u.pathname==='/api/booking/clinics')d={clinics:[]};
  if(u.pathname==='/api/booking/appointments')d={appointments:[]};
  if(u.pathname==='/api/notifications')d={configured:{email:false,telegram:false},preferences:{},events:[]};
  await route.fulfill({json:d});
 });
 await page.goto('http://127.0.0.1:4177/demo/profile');
 await page.locator('[data-desk-open]').waitFor();
 await page.locator('[data-desk-open]').click();
 await page.getByRole('heading',{name:'Тестовый пациент',exact:true}).waitFor();
 await page.locator('#clinic-desk-dialog').screenshot({path:out+'/manager-phone.png'});
 await page.locator('[data-desk-confirm] input[type=checkbox]').check();
 await page.getByRole('button',{name:'Подтвердить запись',exact:true}).click();
 await page.locator('[data-desk-status]').filter({hasText:'Запись подтверждена'}).waitFor();
 assert.equal(writes[0].status,'confirmed');
 await page.locator('[data-desk-filter]').selectOption('confirmed');
 await page.getByRole('heading',{name:'Тестовый пациент',exact:true}).waitFor();
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  const overflow=await page.locator('#clinic-desk-dialog').evaluate(e=>e.scrollWidth>e.clientWidth+1);assert.equal(overflow,false);
 }
 await page.locator('#clinic-desk-dialog').screenshot({path:out+'/manager-desktop.png'});
 await page.locator('#clinic-desk-dialog .account-close').click();
 await page.evaluate(()=>CarevigateClinicDesk.open(true));
 await page.locator('[data-desk-search]').waitFor();
 await page.locator('[data-desk-search] input').fill('Тестовый');
 await page.locator('[data-desk-search] button').click();
 await page.locator('[data-desk-users] option').nth(1).waitFor({state:'attached'});
 await page.locator('[data-desk-users]').selectOption(uid);
 await page.locator('[data-desk-grant] [name=clinicId]').selectOption(cid);
 await page.locator('[data-desk-grant] [name=reason]').fill('Проверены полномочия — тест');
 await page.locator('[data-desk-grant] [name=authorityChecked]').check();
 await page.locator('[data-desk-grant] button').click();
 await page.locator('[data-desk-status]').filter({hasText:'Доступ выдан'}).waitFor();
 assert.equal(writes[1].authorityChecked,true);
 await page.setViewportSize({width:390,height:844});
 await page.locator('#clinic-desk-dialog').screenshot({path:out+'/owner-phone.png'});
 await page.locator('#clinic-desk-dialog .account-close').click();
 assigned=false;await page.evaluate(()=>CarevigateClinicDesk.refreshAccess());assert.equal(await page.locator('[data-desk-open]').count(),0);
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'/browser-check.json',JSON.stringify({passed:true,fixturesOnly:true,checks:['manager access appears for owner-assigned patient account','confirm booking','filter confirmed bookings','owner searches and assigns manager','revocation removes entry','320/390/768/1440 widths'],pageErrors:errors},null,2));
 await browser.close();console.log('PASS: clinic manager, owner assignment, revocation, mobile and desktop.');
})().catch(e=>{console.error(e);process.exit(1)});
