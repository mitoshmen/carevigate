const {chromium}=require('/workspace/browser-tools/node_modules/playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const out='/workspace/deliverables/Carevigate-CRM-2026-12-02';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Almaty',reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[],writes=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const cid='123e4567-e89b-42d3-a456-426614174001',uid='123e4567-e89b-42d3-a456-426614174002',aid='123e4567-e89b-42d3-a456-426614174003';
 let record={stage:'new',contactStage:'new',version:0,assigneeId:null,note:''},tasks=[];
 const appointment={id:aid,name:'Тестовый клиент',phone:'+77000000000',status:'requested',requestedDate:'2026-12-10',requestedTime:'10:00',createdAt:'2026-12-02T00:00:00Z'};
 await ctx.route('**/api/**',async route=>{
  const r=route.request(),u=new URL(r.url());let d={};
  if(r.method()!=='GET')writes.push({path:u.pathname,method:r.method(),body:r.postDataJSON()});
  if(u.pathname==='/api/auth/me')d={user:{id:uid,ownerPanelVisible:true,profile:{name:'Тестовый менеджер',role:'patient',language:'ru'}}};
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
 await p.goto('http://127.0.0.1:4177/demo/profile');await p.locator('[data-desk-open]').click();await p.locator('[data-clinic-crm]').click();await p.locator('.crm-cases').waitFor();
 await p.locator('#clinic-crm-dialog').screenshot({path:out+'/crm-board-phone.png'});
 await p.locator('[data-crm-search] [name=q]').fill('Тестовый');await p.locator('[data-crm-search] button').click();await p.locator('[data-crm-case]').first().click();
 await p.locator('[data-crm-card] [name=stage]').selectOption('contacted');await p.locator('[data-crm-card] [name=assigneeId]').selectOption(uid);await p.locator('[data-crm-card] [name=note]').fill('Перезвонить после 18:00.\n<img src=x onerror=window.crmUnsafe=true>');await p.locator('[data-crm-card] button').click();await p.locator('[data-crm-status]').filter({hasText:'Карточка сохранена'}).waitFor();assert.equal(record.stage,'contacted');assert.equal(record.assigneeId,uid);assert.equal(await p.evaluate(()=>!!window.crmUnsafe),false);assert.equal(await p.locator('[data-crm-body] img').count(),0);await p.locator('[data-crm-card] [name=note]').fill('Перезвонить после 18:00.\nУточнить удобное время.');await p.locator('[data-crm-card] button').click();await p.locator('[data-crm-status]').filter({hasText:'Карточка сохранена'}).waitFor();
 await p.locator('#clinic-crm-dialog summary').click();await p.locator('[data-crm-task-form] [name=title]').fill('Перезвонить клиенту');await p.locator('[data-crm-task-form] [name=dueLocal]').fill('2026-12-10T10:00');await p.locator('[data-crm-task-form] button').click();await p.locator('[data-crm-task]').waitFor();assert.equal(tasks.length,1);
 await p.locator('[data-crm-task]').click();await p.locator('[data-crm-task]').filter({hasText:'Вернуть в работу'}).waitFor();assert.equal(tasks[0].state,'done');
 await p.locator('[data-crm-task]').click();await p.locator('[data-crm-task]').filter({hasText:'Готово'}).waitFor();assert.equal(tasks[0].state,'open');
 for(const width of [320,390,768,1440]){await p.setViewportSize({width,height:900});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(await p.locator('#clinic-crm-dialog').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);}
 await p.locator('#clinic-crm-dialog').screenshot({path:out+'/crm-card-desktop.png'});await p.setViewportSize({width:390,height:844});await p.locator('#clinic-crm-dialog').screenshot({path:out+'/crm-card-phone.png'});
 await p.locator('[data-crm-delete]').click();await p.locator('[data-crm-status]').filter({hasText:'Задача удалена'}).waitFor();assert.equal(tasks.length,0);
 await p.locator('#clinic-crm-dialog .account-close').click();assert(await p.locator('#clinic-desk-dialog').evaluate(e=>e.open));
 await p.evaluate(()=>CarevigateCrm.open(null,true));await p.locator('[data-crm-preview]').click();await p.getByText('Вымышленные данные для знакомства с интерфейсом.',{exact:false}).waitFor();const count=writes.length;
 await p.locator('[data-crm-case]').first().click();assert.equal(await p.locator('[data-crm-card] button').count(),0);assert.equal(await p.locator('[data-crm-task-form]').count(),0);assert.equal(writes.length,count);
 await p.locator('[data-crm-back]').click();await p.locator('#clinic-crm-dialog').screenshot({path:out+'/crm-owner-example.png'});
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/browser-check.json',JSON.stringify({passed:true,syntheticOnly:true,checks:['manager opens CRM from clinic desk','search and contact stage','responsible manager and multiline note','task creation/completion/reopen/deletion','320/390/768/1440 widths','owner example without a clinic is read-only','booking dialog remains after closing CRM'],pageErrors:errors},null,2));
 await browser.close();console.log('PASS CRM browser: cards, assignment, tasks, owner read-only example, mobile and desktop.');
})().catch(e=>{console.error(e);process.exit(1)});
