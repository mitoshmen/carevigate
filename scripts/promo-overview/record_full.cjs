// Records the Carevigate demo scene by scene from the local build with demo data.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const KIND=process.argv[2]||'phone';const PC=KIND==='pc';const OUT=process.env.REC_OUT+'/scenes-'+KIND;fs.rmSync(OUT,{recursive:true,force:true});fs.mkdirSync(OUT,{recursive:true});
const dur=(()=>{try{return JSON.parse(fs.readFileSync(process.env.REC_OUT+'/'+KIND+'/voice-'+KIND+'.json','utf8'));}catch{return {};}})();const DETECTOR=JSON.parse(fs.readFileSync(process.env.REC_OUT+'/detector.json','utf8'));
const C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',C2='cccccccc-cccc-4ccc-8ccc-cccccccccccc',D='11111111-1111-4111-8111-111111111111',D2='44444444-4444-4444-8444-444444444444',S='22222222-2222-4222-8222-222222222222',S2='33333333-3333-4333-8333-333333333333',S3='55555555-5555-4555-8555-555555555555';
const A='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const services=[{id:S2,name:'Консультация стоматолога',durationMinutes:15,price:5000,priceTo:null},{id:S,name:'Лечение кариеса',durationMinutes:30,price:15000,priceTo:25000},{id:S3,name:'Профессиональная чистка',durationMinutes:60,price:18000,priceTo:null}];
const clinics=[{id:C,name:'Demo Dental',address:'Алматы, пр. Абая, 10',phone:'+77270000000',city:'Алматы',hours:'09:00–20:00',point:[43.2421,76.9466],hours:{known:true,openNow:true,closesAt:'20:00'},services,doctors:[{id:D,name:'Д-р Ахметова А.'},{id:D2,name:'Д-р Сериков Б.'}],rating:4.8,ratingCount:23},
 {id:C2,name:'Smile Demo',address:'Алматы, ул. Сатпаева, 30',phone:'+77270000001',city:'Алматы',hours:'10:00–21:00',point:[43.2335,76.9312],hours:{known:true,openNow:false,opensAt:'10:00',opensInDays:0},rating:4.6,ratingCount:11,services,doctors:[{id:D,name:'Д-р Ахметова А.'}]}];
let ownerVis=false;let booked=false;
let attended=false,late=null;
const visit=()=>({id:A,clinicId:C,clinicName:'Demo Dental',clinicAddress:'Алматы, пр. Абая, 10',clinicPhone:'+77270000000',name:'Айгерим',phone:'+77001234567',status:'confirmed',requestedDate:'2026-12-20',requestedTime:'10:30',confirmedDate:'2026-12-20',confirmedTime:'10:30',providerKey:D,serviceKey:S,durationMinutes:30,documents:[],reschedule:null,attendanceToken:'a'.repeat(64),attendanceConfirmed:attended,lateWindow:true,lateMinutes:late});
const heat=Array.from({length:7},(_,d)=>Array.from({length:12},(_,h)=>d>5?0:Math.round(Math.max(0,4-Math.abs(h-3)+((d*7+h*3)%3)+(h>8?2:0)))));
(async()=>{const b=await chromium.launch({args:['--lang=ru','--force-device-scale-factor='+(PC?'1.6667':'2'),'--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],env:{...process.env,LANG:'ru_RU.UTF-8',LANGUAGE:'ru',LC_ALL:'ru_RU.UTF-8'}});
const c=await b.newContext(PC?{viewport:{width:1152,height:648},deviceScaleFactor:1.6667,serviceWorkers:'block',geolocation:{latitude:43.2389,longitude:76.9458},permissions:['geolocation'],locale:'ru-RU',timezoneId:'Asia/Almaty',colorScheme:'light'}:{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',serviceWorkers:'block',geolocation:{latitude:43.2389,longitude:76.9458},permissions:['geolocation'],locale:'ru-RU',timezoneId:'Asia/Almaty',colorScheme:'light'});
await c.route('https://carevigate.com/**',async r=>{const u=new URL(r.request().url());const res=await fetch('http://127.0.0.1:4175'+u.pathname+u.search);await r.fulfill({status:res.status,headers:{'content-type':res.headers.get('content-type')||'application/octet-stream'},body:Buffer.from(await res.arrayBuffer())});});
await c.route('**/api/**',async r=>{const u=new URL(r.request().url()),p=u.pathname,m=r.request().method();let body={},st=200;
 if(p==='/api/auth/me')body={user:{id:'u1',name:'Айгерим',ownerPanelVisible:ownerVis,profile:{role:'patient',name:'Айгерим',language:'ru'}}};
 else if(p==='/api/booking/clinics')body={clinics};
 else if(p.endsWith('/slots'))body={configured:true,duration:30,doctors:[{id:D,name:'Д-р Ахметова А.',times:['09:00','09:30','10:30','11:30','14:00','16:30']},{id:D2,name:'Д-р Сериков Б.',times:['12:00','15:00','17:30']}]};
 else if(p==='/api/booking/appointments'&&m==='POST'){booked=true;st=201;body={id:A};}
 else if(p==='/api/booking/appointments')body={appointments:booked?[visit()]:[]};
 else if(p==='/api/dental/chat')body=/плохо|задыха/.test(r.request().postData()||'')?{reply:'Это может быть опасно. Если трудно дышать, сразу звоните 103 — скорая помощь. Сядьте, расстегните тесную одежду и не оставайтесь одни.',source:'gemini'}:{reply:'Ближе всего к вам **Demo Dental** на проспекте Абая — около 400 метров. Там сегодня есть свободное время. Ниже — клиники рядом: можно построить маршрут или сразу записаться.',source:'gemini'};
 else if(p==='/api/places/pharmacies')body={pharmacies:[{name:'Аптека 24',address:'пр. Абая, 14',point:[76.947,43.2392],km:0.15,allDay:true,hours:'24/7',phone:'+77270000002'},{name:'Аптека «Здоровье»',address:'ул. Байтурсынова, 61',point:[76.94,43.236],km:0.6,allDay:false,hours:'Mo-Su 08:00-22:00',phone:'+77270000003'},{name:'Аптека №7',address:'ул. Жарокова, 12',point:[76.93,43.232],km:1.4,allDay:false,hours:'',phone:''}]};
 else if(/^\/api\/booking\/appointments\/[^/]+\/attendance/.test(p)){attended=true;body={ok:true};}
 else if(/^\/api\/booking\/appointments\/[^/]+\/late/.test(p)){late=(r.request().postDataJSON()||{}).minutes||10;body={ok:true,minutes:late};}
 else if(/^\/api\/booking\/appointments\/[^/]+\/reschedule/.test(p)){st=201;body={id:'x'};}
 else if(p==='/api/dental/triage')body={specialty:'dentist',urgency:'today',reason:'Ноющая боль в зубе от холодного — повод показаться стоматологу сегодня.',clinics:[{id:C,name:'Demo Dental',address:'Алматы, пр. Абая, 10'},{id:C2,name:'Smile Demo',address:'Алматы, ул. Сатпаева, 30'}],source:'gemini'};
 else if(p==='/api/meds')body={day:'2026-12-20',reminders:[{id:'m1',name:'Амоксициллин',dose:'1 таблетка после еды',times:['08:00','14:00','20:00'],startDate:'2026-12-18',endDate:'2026-12-25',showName:true,who:null},{id:'m2',name:'Витамин D',dose:null,times:['09:00'],startDate:'2026-11-01',endDate:null,showName:true,who:'Айша'}],today:[{id:'m1',time:'08:00',name:'Амоксициллин',dose:'1 таблетка после еды',who:null,taken:true,due:true},{id:'m2',time:'09:00',name:'Витамин D',dose:null,who:'Айша',taken:true,due:true},{id:'m1',time:'14:00',name:'Амоксициллин',dose:'1 таблетка после еды',who:null,taken:false,due:false},{id:'m1',time:'20:00',name:'Амоксициллин',dose:'1 таблетка после еды',who:null,taken:false,due:false}]};
 else if(p==='/api/care/family')body={members:[{id:'f1',name:'Айша'}]};
 else if(p==='/api/family-docs')body={members:[{id:'f1',name:'Айша',relationship:'child'}],documents:[{id:'d1',familyId:'f1',kind:'vaccination',title:'АКДС, 2-я доза',docDate:'2026-11-01',nextDate:'2027-01-20',note:'Следующая в поликлинике',hasImage:true},{id:'d2',familyId:null,kind:'test',title:'Общий анализ крови',docDate:'2026-11-20',nextDate:null,note:null,hasImage:true},{id:'d3',familyId:null,kind:'certificate',title:'Справка 086',docDate:'2026-09-01',nextDate:null,note:null,hasImage:false}],visitDocuments:[]};
 else if(p==='/api/clinic-desk')body={clinics:[{id:C,name:'Demo Dental'}]};
 else if(p.endsWith('/appointments')&&p.includes('clinic-desk'))body={appointments:[
   {id:'d1',name:'Айгерим С.',phone:'+7700…',status:'requested',requestedDate:'2026-12-21',requestedTime:'10:30',providerKey:D,serviceKey:S,durationMinutes:30},
   {id:'d2',name:'Нурлан К.',phone:'+7701…',status:'requested',requestedDate:'2026-12-22',requestedTime:'15:00',providerKey:D2,serviceKey:S3,durationMinutes:60},
   {id:'d3',name:'Мария П.',phone:'+7702…',status:'confirmed',confirmedDate:'2026-12-19',confirmedTime:'11:30',requestedDate:'2026-12-19',requestedTime:'11:30',providerKey:D,serviceKey:S2,durationMinutes:15,attendanceConfirmed:true}],
   reschedules:[{id:'r1',name:'Данияр М.',previousDate:'2026-12-18',previousTime:'09:30',date:'2026-12-20',time:'14:00'}]};
 else if(p.endsWith('/schedule'))body={configuration:{providers:[{id:D,name:'Д-р Ахметова А.',active:true,days:[1,2,3,4,5],start:'09:00',end:'18:00',breakStart:'13:00',breakEnd:'14:00'},{id:D2,name:'Д-р Сериков Б.',active:true,days:[2,4,6],start:'12:00',end:'20:00',breakStart:'',breakEnd:''}],services:services.map(s=>({...s,active:true}))}};
 else if(p.endsWith('/analytics'))body={days:30,total:84,status:{requested:9,confirmed:21,cancelled:8,completed:46},source:{site:41,qr:27,rebook:11,waitlist:5},confirmRate:89,cancelRate:10,past:52,unclosed:6,noShowRate:7,attendanceConfirmed:38,upcoming:15,heat,hourFrom:8,peak:{hour:11,count:9},perDay:Array.from({length:30},(_,i)=>({day:new Date(Date.UTC(2026,10,10+i)).toISOString().slice(0,10),count:1+((i*7)%5)+(i>20?2:0)})),rating:4.8,ratingCount:23};
 else if(p==='/api/notifications')body={configured:{telegram:true,email:true,push:true},preferences:{}};
 else if(p==='/api/hospitals')body={hospitals:[]};
 else if(p==='/api/owner/session')body={authenticated:true,configured:true};
 else if(p==='/api/owner/status')body={databaseConfigured:true,geminiConfigured:true,publicOriginConfigured:true,telegram:{configured:true},mail:{configured:true},qaida:{configured:true}};
 else if(p==='/api/owner/detector')body=DETECTOR;
 else if(p==='/api/owner/dashboard')body={metrics:{users:0,newUsers7d:0,clinics:0,appointments:0,planInterests:0},appointmentStatuses:[],recentUsers:[],connections:{}};
 await r.fulfill({status:st,contentType:'application/json',body:JSON.stringify(body)});});
const pg=await c.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
const cdp=await c.newCDPSession(pg);await pg.clock.install({time:new Date('2026-12-20T09:40:00+05:00')});
await pg.goto('https://carevigate.com/demo/index.html');await pg.waitForTimeout(1200);
await pg.evaluate(()=>{const s=document.querySelector('#language');if(s){s.value='ru';s.dispatchEvent(new Event('change',{bubbles:true}));}document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
await pg.waitForTimeout(900);
await pg.addStyleTag({content:`.demo-tap{position:fixed;inset:auto;margin:0;padding:0;border:0;width:46px;height:46px;border-radius:50%;background:rgba(37,99,235,.28);box-shadow:0 0 0 3px rgba(37,99,235,.55);pointer-events:none;transform:translate(-50%,-50%) scale(.4);opacity:0;animation:demoTap .65s ease-out forwards;overflow:visible}@keyframes demoTap{30%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.5)}}
.demo-push{position:fixed;inset:auto;top:10px;left:10px;right:10px;margin:0;width:auto;border:0;padding:12px 14px;border-radius:18px;background:rgba(245,245,247,.96);box-shadow:0 10px 30px rgba(0,0,0,.18);font:14px/1.35 -apple-system,Inter,sans-serif;color:#111;display:flex;gap:10px;align-items:flex-start;transform:translateY(-130%);transition:transform .45s cubic-bezier(.2,.9,.3,1.2)}.demo-push.in{transform:none}.demo-push img{width:38px;height:38px;border-radius:9px}.demo-push b{display:flex;justify-content:space-between;font-size:13px;color:#555;font-weight:600}.demo-push b span{font-weight:400}.demo-push strong{display:block;margin-top:2px}`});
async function tap(loc){await loc.scrollIntoViewIfNeeded();const bb=await loc.boundingBox();if(bb)await pg.evaluate(([x,y])=>{const t=document.createElement('div');t.className='demo-tap';t.popover='manual';t.style.left=x+'px';t.style.top=y+'px';document.body.append(t);t.showPopover();setTimeout(()=>t.remove(),800);},[bb.x+bb.width/2,bb.y+bb.height/2]);await pg.waitForTimeout(260);await loc.click();}
async function smooth(target,block='center'){await pg.evaluate(([s,bl])=>{const e=typeof s==='string'?document.querySelector(s):null;if(e)e.scrollIntoView({behavior:'smooth',block:bl});},[target,block]);await pg.waitForTimeout(900);}
async function scene(name,fn){if(process.env.ONLY&&!process.env.ONLY.split(',').includes(name))return;const dir=OUT+'/'+name;fs.mkdirSync(dir);const frames=[];let n=0;
 const h=({data,sessionId})=>{fs.writeFileSync(`${dir}/f${String(n++).padStart(5,'0')}.jpg`,Buffer.from(data,'base64'));frames.push(Date.now());cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});};
 cdp.on('Page.screencastFrame',h);const t0=Date.now();await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:PC?1920:780,maxHeight:PC?1080:1688});
 await fn();const min=(dur[name]||3)*1000+900;const left=min-(Date.now()-t0);if(left>0)await pg.waitForTimeout(left);
 await pg.waitForTimeout(150);await cdp.send('Page.stopScreencast');cdp.off('Page.screencastFrame',h);const t1=Date.now();
 let list='ffconcat version 1.0\n';frames.forEach((t,i)=>{list+=`file f${String(i).padStart(5,'0')}.jpg\nduration ${(((frames[i+1]||t1)-t)/1000).toFixed(3)}\n`;});list+=`file f${String(frames.length-1).padStart(5,'0')}.jpg\n`;
 fs.writeFileSync(dir+'/list.txt',list);fs.writeFileSync(dir+'/length.txt',String((t1-frames[0])/1000));console.log(name,frames.length,'frames',((t1-t0)/1000).toFixed(1)+'s');}
const closeAll=()=>pg.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));
const ask=async(q,wait=2200)=>{await tap(pg.locator('#carevigate-ai-launcher'));await pg.waitForTimeout(500);await pg.evaluate(()=>document.querySelector('.ai-clear')?.click());await pg.waitForTimeout(250);const i=pg.locator('#patient-ai-question');await i.click();await i.pressSequentially(q,{delay:50});await tap(pg.locator('#patient-ai-dialog .ai-send'));await pg.waitForTimeout(wait);};
const logTo=sel=>pg.evaluate(s=>{const l=document.querySelector('.patient-ai-log'),e=l?.querySelector(s);if(l)l.scrollTo({top:e?e.offsetTop-12:l.scrollHeight,behavior:'smooth'});},sel);
// ===== phone cut (390x844): scene ids are the narration beats =====
if(!PC){
await scene('p01',async()=>{await pg.waitForTimeout(1400);await pg.evaluate(()=>window.scrollTo({top:520,behavior:'smooth'}));await pg.waitForTimeout(1500);await pg.evaluate(()=>window.scrollTo({top:0,behavior:'smooth'}));await pg.waitForTimeout(700);
 for(const l of ['kk','en','ru']){await pg.evaluate(v=>{const s=document.querySelector('#language');if(s){s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));}},l);await pg.waitForTimeout(1100);}
 await tap(pg.locator('#theme-toggle'));await pg.waitForTimeout(1500);await tap(pg.locator('#theme-toggle'));await pg.waitForTimeout(900);});
await scene('p02',async()=>{await ask('Где ближайший стоматолог?',2400);await logTo('.ai-clinics');await pg.waitForTimeout(1500);});
await closeAll();
await scene('p03',async()=>{await tap(pg.locator('#carevigate-ai-launcher'));await pg.waitForTimeout(500);await pg.evaluate(()=>document.querySelector('.ai-clear')?.click());await pg.waitForTimeout(200);await tap(pg.locator('[data-ai-triage]'));await pg.waitForTimeout(400);const i=pg.locator('#patient-ai-question');await i.pressSequentially('Третий день ноет зуб, больно от холодного',{delay:42});await tap(pg.locator('#patient-ai-dialog .ai-send'));await pg.waitForTimeout(1800);await logTo('.ai-triage');await pg.waitForTimeout(1200);});
await closeAll();
await scene('p04',async()=>{await ask('Мне очень плохо, задыхаюсь',2000);await pg.evaluate(()=>{const l=document.querySelector('.patient-ai-log');const e=[...l.children].find(x=>/103|112/.test(x.textContent)&&x.querySelector('a,button'));l.scrollTo({top:e?e.offsetTop-12:0,behavior:'smooth'});});await pg.waitForTimeout(1500);});
await closeAll();
await scene('p05',async()=>{await ask('Где ближайшая аптека?',1800);await logTo('.ai-pharmacies');await pg.waitForTimeout(1000);});
await closeAll();
await pg.evaluate(()=>window.DentalDemo.navigate('dentists'));await pg.waitForTimeout(1400);
await scene('p06',async()=>{await smooth('[data-filter-open]','center');await tap(pg.locator('[data-filter-open]'));await pg.waitForTimeout(700);await tap(pg.locator('[data-filter-near]'));await pg.waitForTimeout(700);await smooth('.cv-facility-card','start');await pg.waitForTimeout(800);});
await pg.evaluate(()=>window.DentalLiveServices?.selectClinic?.('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));await pg.evaluate(()=>window.DentalDemo.navigate('booking'));await pg.waitForTimeout(1400);
const f=pg.locator('[data-request-form]');
await scene('p07',async()=>{await f.locator('select[name=serviceId]').scrollIntoViewIfNeeded();await pg.evaluate(()=>window.scrollBy({top:-120}));await pg.waitForTimeout(500);
 await tap(f.locator('select[name=serviceId]'));await f.locator('select[name=serviceId]').selectOption(S);await pg.waitForTimeout(500);
 await f.locator('input[name=date]').fill('2026-12-20');await f.locator('input[name=date]').dispatchEvent('change');await pg.waitForTimeout(600);
 await smooth('[data-slot-picker]');await tap(f.locator('[data-slot]',{hasText:'10:30'}).first());await pg.waitForTimeout(400);
 await f.locator('input[name=name]').scrollIntoViewIfNeeded();await f.locator('input[name=name]').pressSequentially('Айгерим',{delay:40});await f.locator('input[name=phone]').pressSequentially('+77001234567',{delay:25});
 await tap(f.locator('input[name=consent]'));await tap(f.locator('button[type=submit]'));await pg.waitForTimeout(900);});
await pg.evaluate(()=>window.DentalDemo.navigate('visits'));await pg.waitForTimeout(1300);
await scene('p08',async()=>{await smooth('[data-visit-attendance]','center');
 await pg.evaluate(()=>{const n=document.createElement('div');n.className='demo-push';n.popover='manual';n.innerHTML='<img src="/demo/carevigate-logo.png" alt="" style="background:#0b1f4d;object-fit:contain;padding:3px"><div style="flex:1"><b>CAREVIGATE <span>сейчас</span></b><strong>Запись подтверждена</strong>Demo Dental, сегодня в 10:30. Мы напомним за час.</div>';document.body.append(n);n.showPopover();requestAnimationFrame(()=>requestAnimationFrame(()=>n.classList.add('in')));setTimeout(()=>{n.classList.remove('in');setTimeout(()=>n.remove(),600);},4300);});
 await pg.waitForTimeout(5000);await tap(pg.locator('[data-visit-attendance]').first());await pg.waitForTimeout(1500);});
await scene('p09',async()=>{const lb=pg.locator('.visit-late-btn').first();await smooth('.visit-late-btn','center');await tap(lb);await pg.waitForTimeout(600);const ch=pg.locator('.visit-late-chip[data-minutes="10"]').first();if(await ch.count()){await tap(ch);await pg.waitForTimeout(1200);}
 const mv=pg.locator('.visit-move-wrap summary').first();if(await mv.count()){await tap(mv);await pg.waitForTimeout(400);await smooth('.visit-move-wrap','center');}await pg.waitForTimeout(600);});
await pg.evaluate(()=>{window.EmQadam.setTab('route');window.DentalDemo.navigate('hospitals');window.scrollTo(0,0);});await pg.waitForTimeout(1500);
await scene('p10',async()=>{const to=pg.locator('main select').nth(2);await smooth('main select:nth-of-type(1)','center');await to.scrollIntoViewIfNeeded();await tap(to);await to.selectOption({label:'Кабинет 201 · этаж 2'});await pg.waitForTimeout(400);
 await tap(pg.locator('main button',{hasText:'Показать путь'}).first());await pg.waitForTimeout(900);const v3=pg.locator('[data-cv-view="3d"]').first();await smooth('[data-cv-view="3d"]','start');await pg.evaluate(()=>window.scrollBy({top:-60,behavior:'smooth'}));await tap(v3);await pg.waitForTimeout(1300);const w=pg.locator('[data-cv-walk]').first();if(await w.count()){await w.click();}await pg.waitForTimeout(2500);});
await pg.evaluate(()=>{window.DentalDemo.navigate('home');window.scrollTo(0,0);});await pg.waitForTimeout(900);
await scene('p11',async()=>{await pg.evaluate(()=>window.CarevigateMeds.open());await pg.waitForTimeout(3600);await closeAll();await pg.evaluate(()=>window.scrollTo(0,0));const d=pg.locator('[data-docs-open]').first();await d.scrollIntoViewIfNeeded();await tap(d);await pg.waitForTimeout(2600);});
await closeAll();
await pg.evaluate(()=>window.DentalDemo.navigate('visits'));await pg.waitForTimeout(1200);
await scene('p12',async()=>{await pg.evaluate(()=>window.scrollTo({top:0}));await pg.waitForTimeout(800);for(let y=380;y<=2200;y+=380){await pg.evaluate(v=>window.scrollTo({top:v,behavior:'smooth'}),y);await pg.waitForTimeout(950);}});
}
// ===== pc cut (1280x720) =====
if(PC){
await pg.addStyleTag({content:'.demo-push{max-width:380px;left:auto;right:20px;top:20px}'});
await scene('c01',async()=>{await pg.waitForTimeout(1500);await pg.evaluate(()=>window.scrollTo({top:520,behavior:'smooth'}));await pg.waitForTimeout(1500);await pg.evaluate(()=>window.scrollTo({top:0,behavior:'smooth'}));await pg.waitForTimeout(700);
 for(const l of ['kk','en','ru']){await pg.evaluate(v=>{const s=document.querySelector('#language');if(s){s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));}},l);await pg.waitForTimeout(1100);}
 await tap(pg.locator('#theme-toggle'));await pg.waitForTimeout(1500);await tap(pg.locator('#theme-toggle'));await pg.waitForTimeout(900);});
await scene('c02',async()=>{await ask('Где ближайший стоматолог?',2400);await logTo('.ai-clinics');await pg.waitForTimeout(1500);});
await closeAll();
await scene('c03',async()=>{await tap(pg.locator('#carevigate-ai-launcher'));await pg.waitForTimeout(500);await pg.evaluate(()=>document.querySelector('.ai-clear')?.click());await pg.waitForTimeout(200);await tap(pg.locator('[data-ai-triage]'));await pg.waitForTimeout(400);const i=pg.locator('#patient-ai-question');await i.pressSequentially('Третий день ноет зуб, больно от холодного',{delay:42});await tap(pg.locator('#patient-ai-dialog .ai-send'));await pg.waitForTimeout(1800);await logTo('.ai-triage');await pg.waitForTimeout(1500);
 await pg.evaluate(()=>document.querySelector('.ai-clear')?.click());await pg.waitForTimeout(300);const q=pg.locator('#patient-ai-question');await q.click();await q.pressSequentially('Мне очень плохо, задыхаюсь',{delay:42});await tap(pg.locator('#patient-ai-dialog .ai-send'));await pg.waitForTimeout(2000);await pg.evaluate(()=>{const l=document.querySelector('.patient-ai-log');const e=[...l.children].find(x=>/103|112/.test(x.textContent)&&x.querySelector('a,button'));l.scrollTo({top:e?e.offsetTop-12:0,behavior:'smooth'});});await pg.waitForTimeout(1800);});
await closeAll();
await pg.evaluate(()=>window.DentalDemo.navigate('dentists'));await pg.waitForTimeout(1400);
await scene('c04',async()=>{await smooth('[data-filter-open]','center');await tap(pg.locator('[data-filter-open]'));await pg.waitForTimeout(700);await tap(pg.locator('[data-filter-near]'));await pg.waitForTimeout(700);await smooth('.cv-facility-card','start');await pg.waitForTimeout(800);});
await pg.evaluate(()=>window.DentalLiveServices?.selectClinic?.('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));await pg.evaluate(()=>window.DentalDemo.navigate('booking'));await pg.waitForTimeout(1400);
const f=pg.locator('[data-request-form]');
await scene('c05',async()=>{await f.locator('select[name=serviceId]').scrollIntoViewIfNeeded();await pg.evaluate(()=>window.scrollBy({top:-120}));await pg.waitForTimeout(500);
 await tap(f.locator('select[name=serviceId]'));await f.locator('select[name=serviceId]').selectOption(S);await pg.waitForTimeout(500);
 await f.locator('input[name=date]').fill('2026-12-20');await f.locator('input[name=date]').dispatchEvent('change');await pg.waitForTimeout(600);
 await smooth('[data-slot-picker]');await tap(f.locator('[data-slot]',{hasText:'10:30'}).first());await pg.waitForTimeout(400);
 await f.locator('input[name=name]').scrollIntoViewIfNeeded();await f.locator('input[name=name]').pressSequentially('Айгерим',{delay:40});await f.locator('input[name=phone]').pressSequentially('+77001234567',{delay:25});
 await tap(f.locator('input[name=consent]'));await tap(f.locator('button[type=submit]'));await pg.waitForTimeout(900);});
await pg.evaluate(()=>window.DentalDemo.navigate('visits'));await pg.waitForTimeout(1300);
await scene('c06',async()=>{await smooth('[data-visit-attendance]','center');
 await pg.evaluate(()=>{const n=document.createElement('div');n.className='demo-push';n.popover='manual';n.innerHTML='<img src="/demo/carevigate-logo.png" alt="" style="background:#0b1f4d;object-fit:contain;padding:3px"><div style="flex:1"><b>CAREVIGATE <span>сейчас</span></b><strong>Запись подтверждена</strong>Demo Dental, сегодня в 10:30. Мы напомним за час.</div>';document.body.append(n);n.showPopover();requestAnimationFrame(()=>requestAnimationFrame(()=>n.classList.add('in')));setTimeout(()=>{n.classList.remove('in');setTimeout(()=>n.remove(),600);},4300);});
 await pg.waitForTimeout(4600);await tap(pg.locator('[data-visit-attendance]').first());await pg.waitForTimeout(1200);
 const lb=pg.locator('.visit-late-btn').first();await smooth('.visit-late-btn','center');await tap(lb);await pg.waitForTimeout(600);const ch=pg.locator('.visit-late-chip[data-minutes="10"]').first();if(await ch.count()){await tap(ch);await pg.waitForTimeout(1200);}
 const mv=pg.locator('.visit-move-wrap summary').first();if(await mv.count()){await tap(mv);await pg.waitForTimeout(400);await smooth('.visit-move-wrap','center');}await pg.waitForTimeout(600);});
await pg.evaluate(()=>{window.EmQadam.setTab('route');window.DentalDemo.navigate('hospitals');window.scrollTo(0,0);});await pg.waitForTimeout(1500);
await scene('c07',async()=>{const to=pg.locator('main select').nth(2);await smooth('main select:nth-of-type(1)','center');await to.scrollIntoViewIfNeeded();await tap(to);await to.selectOption({label:'Кабинет 201 · этаж 2'});await pg.waitForTimeout(400);
 await tap(pg.locator('main button',{hasText:'Показать путь'}).first());await pg.waitForTimeout(900);const v3=pg.locator('[data-cv-view="3d"]').first();await smooth('[data-cv-view="3d"]','start');await pg.evaluate(()=>window.scrollBy({top:-60,behavior:'smooth'}));await tap(v3);await pg.waitForTimeout(1300);const w=pg.locator('[data-cv-walk]').first();if(await w.count()){await w.click();}await pg.waitForTimeout(2500);});
await pg.evaluate(()=>{window.DentalDemo.navigate('home');window.scrollTo(0,0);});await pg.waitForTimeout(900);
await scene('c08',async()=>{await ask('Где ближайшая аптека?',1800);await logTo('.ai-pharmacies');await pg.waitForTimeout(1200);await closeAll();await pg.evaluate(()=>window.CarevigateMeds.open());await pg.waitForTimeout(3000);await closeAll();await pg.evaluate(()=>window.scrollTo(0,0));const d=pg.locator('[data-docs-open]').first();await d.scrollIntoViewIfNeeded();await tap(d);await pg.waitForTimeout(2600);});
await closeAll();await pg.evaluate(()=>{window.CarevigateClinicDesk.open();});await pg.waitForTimeout(1600);
await pg.evaluate(()=>{const d=document.querySelector('dialog[open]');[d,...d.querySelectorAll('*')].forEach(e=>{if(e.scrollTop)e.scrollTop=0;});});
await scene('c09',async()=>{await pg.waitForTimeout(1500);await pg.evaluate(()=>{const e=document.querySelector('[data-desk-move]')?.closest('section');e?.scrollIntoView({behavior:'smooth',block:'start'});});await pg.waitForTimeout(2000);await pg.evaluate(()=>{const e=document.querySelector('[data-desk-rows] .desk-card');e?.scrollIntoView({behavior:'smooth',block:'start'});});await pg.waitForTimeout(1200);});
await closeAll();
await scene('c10',async()=>{await pg.evaluate(()=>window.CarevigateSchedule.open('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));await pg.waitForTimeout(1800);await pg.evaluate(()=>{const e=document.querySelector('[data-schedule-service]');e?.scrollIntoView({behavior:'smooth',block:'center'});});await pg.waitForTimeout(2500);});
await closeAll();await pg.evaluate(()=>{window.CarevigateClinicDesk.open();});await pg.waitForTimeout(1500);
await scene('c11',async()=>{await tap(pg.locator('[data-desk-view="analytics"]'));await pg.waitForTimeout(1500);await pg.evaluate(()=>document.querySelector('.desk-heat')?.scrollIntoView({behavior:'smooth',block:'center'}));await pg.waitForTimeout(2000);});
await scene('c12',async()=>{await tap(pg.locator('[data-desk-view="qr"]'));await pg.waitForTimeout(600);await pg.evaluate(()=>document.querySelector('.desk-qr-code')?.scrollIntoView({behavior:'smooth',block:'center'}));await pg.waitForTimeout(1800);});
await closeAll();
// owner panel: real UI, session mocked as authenticated; detector summary is the real server output (research only, not clinically validated)
ownerVis=true;await pg.evaluate(()=>window.DentalAccount.refresh());await pg.waitForTimeout(600);
await scene('c13',async()=>{
 await pg.addStyleTag({content:'#account-content>.setting-row,.owner-telegram,.owner-mail,.owner-qaida,#account-content>section:not([data-owner-dashboard]){display:none!important}'});await pg.evaluate(()=>window.DentalAccount.open(true));await pg.waitForTimeout(2800);if(process.env.DEBUG)console.log('DBG',(await pg.evaluate(()=>document.querySelector('dialog[open]')?.innerText||'none')).slice(-900));
 await pg.evaluate(()=>{const d=document.querySelector('.owner-detector');if(d){d.scrollIntoView({behavior:'smooth',block:'start'});}});await pg.waitForTimeout(1500);
 await pg.evaluate(()=>{const d=document.querySelector('.owner-detector summary');d?.click();});await pg.waitForTimeout(2500);
 await pg.evaluate(()=>{const d=document.querySelector('.owner-detector');d?.scrollIntoView({behavior:'smooth',block:'start'});});await pg.waitForTimeout(1500);});
}
console.log('errors',errs);await b.close();})();
