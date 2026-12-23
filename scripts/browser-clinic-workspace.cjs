const {chromium}=require('/workspace/browser-tools/node_modules/playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const out='/workspace/deliverables/Carevigate-Clinic-Workspace-2026-12-02';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Almaty',reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[],writes=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const cid='123e4567-e89b-42d3-a456-426614174001',uid='123e4567-e89b-42d3-a456-426614174002',aid='123e4567-e89b-42d3-a456-426614174003';
 let record={stage:'new',contactStage:'new',version:0,assigneeId:null,note:''},tasks=[];
 const appointment={id:aid,name:'Тестовый клиент',phone:'+77000000000',status:'requested',requestedDate:'2026-12-10',requestedTime:'10:00',createdAt:'2026-12-02T00:00:00Z'};
 await ctx.route('**/api/**',async route=>{
  const r=route.request(),u=new URL(r.url());let d={};
  if(r.method()!=='GET')writes.push({path:u.pathname,method:r.method(),body:r.postDataJSON()});
  if(u.pathname==='/api/auth/me')d={user:{id:uid,ownerPanelVisible:true,profile:{name:'Тестовый менеджер',role:'patient',language:'ru'}}};
  if(u.pathname==='/api/notifications')d={configured:{email:false,telegram:true}};
  if(u.pathname==='/api/owner/clinic-desk')d={clinics:[],managers:[],audit:[]};
  if(u.pathname==='/api/auth/providers')d={google:true,telegram:true};
  if(u.pathname==='/api/clinic-desk')d={clinics:[{id:cid,name:'Тестовая клиника'}]};
  if(u.pathname===`/api/clinic-desk/${cid}/appointments`)d={appointments:[appointment],reschedules:[]};
  if(u.pathname.endsWith('/schedule'))d={configuration:null};
  const base=`/api/clinic-desk/${cid}/crm`;
  if(u.pathname===base)d={clinic:{id:cid,name:'Тестовая клиника',active:true},counts:{new:record.stage==='new'?1:0,contacted:record.stage==='contacted'?1:0,waiting:0,booked:0,completed:0,cancelled:0},items:[{...appointment,stage:record.stage,assigneeName:record.assigneeId?'Тестовый менеджер':null}],tasks:tasks.filter(t=>t.state==='open').map(t=>({...t,name:appointment.name})),nextCursor:null};
  if(u.pathname===base+'/'+aid){
   if(r.method()==='PUT'){const b=r.postDataJSON();record={...record,...b,contactStage:b.stage,version:record.version+1};d={ok:true};}
   else d={clinic:{id:cid,name:'Тестовая клиника',active:true},appointment,case:record,managers:[{id:uid,name:'Тестовый менеджер'}],tasks,history:[]};
  }
  if(u.pathname===base+'/'+aid+'/tasks'&&r.method()==='POST'){const b=r.postDataJSON();tasks.push({id:b.requestId,appointmentId:aid,title:b.title,dueAt:'2026-12-10T05:00:00Z',assigneeId:b.assigneeId,state:'open',version:0});d={ok:true};}
  if(u.pathname.startsWith(base+'/'+aid+'/tasks/')){const id=u.pathname.split('/').at(-1);if(r.method()==='DELETE')tasks=tasks.filter(t=>t.id!==id);else{const t=tasks.find(t=>t.id===id);t.state=r.postDataJSON().state;t.version++;}d={ok:true};}
  if(u.pathname==='/api/owner/clinic-desk/crm')d={clinics:[]};
  await route.fulfill({json:d});
 });

 await p.setViewportSize({width:1440,height:1000});
 await p.goto('http://127.0.0.1:4177/demo/profile');
 await p.locator('[data-desk-crm]').click();await p.locator('.crm-cases').waitFor();await p.locator('#clinic-crm-dialog .account-close').click();
 await p.locator('[data-desk-open]').click();await p.locator('.clinic-workspace').waitFor();
 await p.locator('#clinic-desk-dialog').screenshot({path:out+'/clinic-desktop.png'});
 for(const width of [320,390,768,1440]){
  await p.setViewportSize({width,height:1000});
  assert.equal(await p.locator('#clinic-desk-dialog').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
 }
 await p.locator('[data-desk-view=delivery]').click();await p.getByText('Параметры заданы — нужна проверка доставки').waitFor();assert(await p.getByText('Не настроен',{exact:true}).isVisible());
 await p.locator('#clinic-desk-dialog').screenshot({path:out+'/notification-readiness.png'});
 await p.locator('[data-desk-view=pilot]').click();await p.getByText('Подготовка клиники к пилоту').waitFor();assert.equal(await p.getByText(/рентген/i).filter({visible:true}).count(),0);
 await p.locator('[data-desk-view=requests]').click();await p.locator('[data-desk-filter]').selectOption('all');assert(await p.locator('[data-desk-confirm]').isVisible());
 await p.setViewportSize({width:390,height:1000});await p.locator('#clinic-desk-dialog').screenshot({path:out+'/clinic-phone.png'});
 await p.locator('[data-desk-schedule]').click();await p.locator('#clinic-schedule-dialog [data-schedule-add=provider]').waitFor();await p.locator('#clinic-schedule-dialog .account-close').click();
 assert(await p.locator('#clinic-desk-dialog').evaluate(e=>e.open));assert(await p.locator('body').evaluate(e=>e.classList.contains('section-menu-open')));
 await p.locator('#clinic-desk-dialog .account-close').click();
 await p.evaluate(()=>CarevigateClinicDesk.open(true));await p.locator('.clinic-owner-group').first().waitFor();assert.equal(await p.locator('.clinic-owner-group').count(),4);await p.locator('[data-desk-grant]').waitFor();
 await p.setViewportSize({width:1440,height:1000});await p.locator('#clinic-desk-dialog').screenshot({path:out+'/owner-access.png'});
 assert.equal(writes.length,0);assert.deepEqual(errors,[]);
 await p.evaluate(()=>document.dispatchEvent(new Event('dental-account-logout')));assert.equal(await p.locator('[data-desk-crm]').count(),0);assert.equal(await p.locator('#clinic-desk-dialog').evaluate(e=>e.open),false);
 fs.writeFileSync(out+'/checks.json',JSON.stringify({passed:true,syntheticOnly:true,checks:['direct profile CRM','desktop sidebar','320/390/768/1440 layouts','notification configured is not delivery guarantee','pilot section without X-ray','requests filters and confirm form','schedule dialog retains parent scroll lock','owner access sections','logout removes clinic shortcuts'],pageErrors:errors,writes:writes.length},null,2));
 await browser.close();console.log('PASS clinic workspace browser');
})().catch(e=>{console.error(e);process.exit(1)});
