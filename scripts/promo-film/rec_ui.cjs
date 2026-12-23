// Records live phone screens of Carevigate (local copy, demo data) for the 3D trailer.
// usage: node rec_ui.cjs <ru|kk|en> <outdir> [scene,scene]   (static server with the repo root on 127.0.0.1:4175)
// Date is fixed to 9 Feb 2027 so no holiday theme is on screen. Dark theme: the trailer is dark and a glowing screen looks natural.
const {chromium}=require('playwright');const fs=require('fs');
const [L,OUT,ONLY]=process.argv.slice(2);const only=ONLY?ONLY.split(','):null;fs.mkdirSync(OUT,{recursive:true});
const T={
 ru:{me:'Айгерим',kid:'Айша',clinic:'Demo Clinic',clinic2:'City Demo',addr:'Алматы, пр. Абая, 10',addr2:'Алматы, ул. Сатпаева, 30',city:'Алматы',
  docs:['Д-р Ахметова А.','Д-р Сериков Б.','Д-р Омарова Д.'],svc:['Приём терапевта','Приём педиатра','Приём кардиолога'],
  symptom:'Третий день болит горло, температура 38',sick:'Мне очень плохо, трудно дышать',pharm:'Где ближайшая аптека?',
  reason:'Боль в горле и температура уже несколько дней — начните с терапевта: он осмотрит и решит, что делать дальше.',
  sosReply:'Это может быть опасно. Если трудно дышать, сразу звоните 103. Сядьте, расстегните тесную одежду и не оставайтесь одни.',
  push:['сейчас','Запись подтверждена','Demo Clinic, сегодня в 10:30. Напомним за час.'],
  meds:[['Витамин D','1 капсула после еды'],['Омега-3','1 капсула в день']],
  papers:[['vaccination','Прививка от гриппа'],['test','Общий анализ крови'],['certificate','Справка 086']],pn:['Аптека 24','Аптека «Здоровье»','Аптека №7'],pa:['пр. Абая, 14','ул. Байтурсынова, 61','ул. Жарокова, 12'],note:'Спала хорошо'},
 kk:{me:'Әйгерім',kid:'Айша',clinic:'Demo Clinic',clinic2:'City Demo',addr:'Алматы, Абай даңғ., 10',addr2:'Алматы, Сәтбаев к-сі, 30',city:'Алматы',
  docs:['Дәрігер Ахметова А.','Дәрігер Серіков Б.','Дәрігер Омарова Д.'],svc:['Терапевт қабылдауы','Педиатр қабылдауы','Кардиолог қабылдауы'],
  symptom:'Үш күннен бері тамағым ауырады, дене қызуым 38',sick:'Өте нашармын, тыныс алу қиын',pharm:'Жақын дәріхана қайда?',
  reason:'Тамақ ауруы мен дене қызуы бірнеше күннен бері болса, терапевттен бастаңыз: ол қарап, әрі қарай не істеу керегін шешеді.',
  sosReply:'Бұл қауіпті болуы мүмкін. Тыныс алу қиын болса, бірден 103 нөміріне қоңырау шалыңыз. Отырыңыз, тар киімді ағытыңыз, жалғыз қалмаңыз.',
  push:['қазір','Жазылу расталды','Demo Clinic, бүгін 10:30. Бір сағат бұрын еске саламыз.'],
  meds:[['D дәрумені','Тамақтан кейін 1 капсула'],['Омега-3','Күніне 1 капсула']],
  papers:[['vaccination','Тұмауға қарсы екпе'],['test','Жалпы қан талдауы'],['certificate','086 анықтама']],pn:['24 дәріханасы','«Денсаулық» дәріханасы','№7 дәріхана'],pa:['Абай даңғ., 14','Байтұрсынов к-сі, 61','Жароков к-сі, 12'],note:'Жақсы ұйықтадым'},
 en:{me:'Aigerim',kid:'Aisha',clinic:'Demo Clinic',clinic2:'City Demo',addr:'Almaty, Abay Ave 10',addr2:'Almaty, Satpayev St 30',city:'Almaty',
  docs:['Dr A. Akhmetova','Dr B. Serikov','Dr D. Omarova'],svc:['GP visit','Paediatrician visit','Cardiologist visit'],
  symptom:'Sore throat for three days, temperature 38',sick:'I feel very bad, hard to breathe',pharm:'Where is the nearest pharmacy?',
  reason:'A sore throat and a fever for several days — start with a GP, who will examine you and decide what to do next.',
  sosReply:'This may be dangerous. If it is hard to breathe, call 103 right away. Sit down, loosen tight clothes and do not stay alone.',
  push:['now','Visit confirmed','Demo Clinic, today at 10:30. We will remind you an hour before.'],
  meds:[['Vitamin D','1 capsule after food'],['Omega-3','1 capsule a day']],
  papers:[['vaccination','Flu vaccine'],['test','Blood test'],['certificate','Medical certificate']],pn:['Pharmacy 24','Health Pharmacy','Pharmacy No. 7'],pa:['Abay Ave 14','Baitursynov St 61','Zharokov St 12'],note:'Slept well'},
}[L];
const C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',C2='cccccccc-cccc-4ccc-8ccc-cccccccccccc',D=['11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444','66666666-6666-4666-8666-666666666666'],S=['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555'],A='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',K='f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const DAY='2027-02-09';
const services=T.svc.map((name,i)=>({id:S[i],name,durationMinutes:[20,20,30][i],price:[6000,6000,9000][i],priceTo:null}));
const doctors=T.docs.map((name,i)=>({id:D[i],name}));
const clinics=[{id:C,name:T.clinic,address:T.addr,phone:'+77270000000',city:T.city,point:[43.2421,76.9466],hours:{known:true,openNow:true,closesAt:'20:00'},services,doctors,rating:4.8,ratingCount:23},
 {id:C2,name:T.clinic2,address:T.addr2,phone:'+77270000001',city:T.city,point:[43.2335,76.9312],hours:{known:true,openNow:true,closesAt:'21:00'},services,doctors:doctors.slice(0,1),rating:4.6,ratingCount:11}];
let booked=false,attended=false,late=null,dose=false;
const visit=()=>({id:A,clinicId:C,clinicName:T.clinic,clinicAddress:T.addr,clinicPhone:'+77270000000',name:T.me,phone:'+77001234567',status:'confirmed',requestedDate:DAY,requestedTime:'10:30',confirmedDate:DAY,confirmedTime:'10:30',providerKey:D[0],serviceKey:S[0],durationMinutes:20,documents:[],reschedule:null,attendanceToken:'a'.repeat(64),attendanceConfirmed:attended,lateWindow:true,lateMinutes:late});
const entries=[[132,84,71,37.1],[130,85,74,36.9],[134,86,73,36.8],[129,82,70,36.9],[131,83,72,36.7],[127,81,69,36.8],[128,82,71,36.6],[126,80,68,36.7]].map(([s,di,p],i)=>({id:'e'+i,familyId:null,kind:'therapy',date:`2027-02-0${8-i}`.replace('2027-02-00','2027-01-31'),values:{systolic:s,diastolic:di,pulse:p,sugar:[5.4,5.2,5.6,5.3,5.1,5.4,5.2,5.3][i]},note:i===0?T.note:''})).filter(e=>e.date>='2027-02-01');
(async()=>{const b=await chromium.launch({args:['--lang='+{ru:'ru',kk:'ru',en:'en-GB'}[L],'--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],env:{...process.env,...(l=>({LANGUAGE:l,LANG:l+'.UTF-8',LC_ALL:l+'.UTF-8'}))({ru:'ru_RU',kk:'ru_RU',en:'en_GB'}[L])}});
const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',geolocation:{latitude:43.2389,longitude:76.9458},permissions:['geolocation'],locale:{ru:'ru-RU',kk:'kk-KZ',en:'en-GB'}[L],timezoneId:'Asia/Almaty',colorScheme:'dark'});
await c.route('https://carevigate.com/**',async r=>{const u=new URL(r.request().url());const res=await fetch('http://127.0.0.1:4175'+(u.pathname.startsWith('/demo/')?u.pathname:'/demo'+u.pathname)+u.search);await r.fulfill({status:res.status,headers:{'content-type':res.headers.get('content-type')||'application/octet-stream'},body:Buffer.from(await res.arrayBuffer())});});
await c.route('**/api/**',async r=>{const u=new URL(r.request().url()),p=u.pathname,m=r.request().method();let body={},st=200;const text=r.request().postData()||'';
 if(p==='/api/auth/me')body={user:{id:'u1',name:T.me,profile:{role:'patient',name:T.me,language:L}}};
 else if(p==='/api/auth/providers')body={google:true,telegram:true,email:false};
 else if(p==='/api/booking/clinics')body={clinics};
 else if(p.endsWith('/slots'))body={configured:true,duration:20,doctors:[{...doctors[0],times:['09:30','10:30','11:10','12:00','15:20','16:40']},{...doctors[1],times:['12:00','14:20','17:00']}]};
 else if(p==='/api/booking/appointments'&&m==='POST'){booked=true;st=201;body={id:A};}
 else if(p==='/api/booking/appointments')body={appointments:booked?[visit()]:[]};
 else if(p==='/api/dental/chat')body={reply:T.sosReply,source:'gemini'};
 else if(p==='/api/dental/triage')body={specialty:'therapist',urgency:'today',reason:T.reason,clinics:[{id:C,name:T.clinic,address:T.addr},{id:C2,name:T.clinic2,address:T.addr2}],source:'gemini'};
 else if(p==='/api/places/pharmacies')body={pharmacies:T.pn.map((name,i)=>({name,address:T.pa[i],point:[[76.947,43.2392],[76.94,43.236],[76.93,43.232]][i],km:[0.15,0.6,1.4][i],allDay:i===0,hours:i===0?'24/7':'08:00-22:00',phone:'+7727000000'+(2+i)}))};
 else if(/\/attendance$/.test(p)){attended=true;body={ok:true};}
 else if(/\/late$/.test(p)){late=(r.request().postDataJSON()||{}).minutes||10;body={ok:true,minutes:late};}
 else if(/^\/api\/meds\/.+\/taken$/.test(p)){dose=true;body={ok:true};}
 else if(p==='/api/meds')body={day:DAY,reminders:T.meds.map(([name,dose],i)=>({id:'m'+i,name,dose,times:i?['09:00']:['08:00','20:00'],startDate:'2027-02-01',endDate:null,showName:true,who:null})),today:[{id:'m0',time:'08:00',name:T.meds[0][0],dose:T.meds[0][1],who:null,taken:true,due:true},{id:'m1',time:'09:00',name:T.meds[1][0],dose:T.meds[1][1],who:null,taken:true,due:true},{id:'m0',time:'20:00',name:T.meds[0][0],dose:T.meds[0][1],who:null,taken:dose,due:true}]};
 else if(p==='/api/care/family')body={members:[{id:K,name:T.kid,relationship:'child'}]};
 else if(p==='/api/family-docs')body={members:[{id:K,name:T.kid,relationship:'child'}],documents:T.papers.map(([kind,title],i)=>({id:'d'+i,familyId:i===0?K:null,kind,title,docDate:['2026-11-01','2027-01-20','2026-09-01'][i],nextDate:i===0?'2027-11-01':null,note:null,hasImage:i<2})),visitDocuments:[]};
 else if(p==='/api/diary')body={members:[{id:K,name:T.kid,relationship:'child'}],entries,visits:[{id:A,clinicName:T.clinic,name:T.me,familyId:null,date:DAY,shared:true}]};
 else if(p==='/api/notifications')body={configured:{telegram:true,email:false,push:true},preferences:{}};
 else if(p==='/api/hospitals')body={hospitals:[]};
 await r.fulfill({status:st,contentType:'application/json',body:JSON.stringify(body)});});
const pg=await c.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
const cdp=await c.newCDPSession(pg);await pg.clock.install({time:new Date('2027-02-09T09:40:00+05:00')});
await pg.goto('https://carevigate.com/index.html');await pg.waitForTimeout(1500);
await pg.evaluate(l=>{const s=document.querySelector('#language');if(s){s.value=l;s.dispatchEvent(new Event('change',{bubbles:true}));}document.querySelectorAll('dialog[open]').forEach(d=>d.close());},L);await pg.waitForTimeout(700);
if(await pg.evaluate(()=>document.documentElement.dataset.theme!=='dark'))await pg.evaluate(()=>document.querySelector('#theme-toggle')?.click());await pg.waitForTimeout(600);
await pg.addStyleTag({content:`.demo-tap{position:fixed;inset:auto;margin:0;padding:0;border:0;width:46px;height:46px;border-radius:50%;background:rgba(96,165,250,.35);box-shadow:0 0 0 3px rgba(147,197,253,.8);pointer-events:none;transform:translate(-50%,-50%) scale(.4);opacity:0;animation:demoTap .6s ease-out forwards;overflow:visible}@keyframes demoTap{30%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.5)}}
.demo-push{position:fixed;inset:auto;top:10px;left:10px;right:10px;margin:0;width:auto;border:0;padding:12px 14px;border-radius:18px;background:rgba(38,44,62,.97);box-shadow:0 10px 30px rgba(0,0,0,.5);font:14px/1.35 Inter,sans-serif;color:#f3f6ff;display:flex;gap:10px;align-items:flex-start;transform:translateY(-130%);transition:transform .45s cubic-bezier(.2,.9,.3,1.2)}.demo-push.in{transform:none}.demo-push img{width:38px;height:38px;border-radius:9px;object-fit:contain}.demo-push b{display:flex;justify-content:space-between;font-size:12px;color:#9fb0d0;font-weight:600}.demo-push b span{font-weight:400}.demo-push strong{display:block;margin:2px 0}`});
async function tap(loc){await loc.scrollIntoViewIfNeeded();const bb=await loc.boundingBox();if(bb)await pg.evaluate(([x,y])=>{const t=document.createElement('div');t.className='demo-tap';t.popover='manual';t.style.left=x+'px';t.style.top=y+'px';document.body.append(t);t.showPopover();setTimeout(()=>t.remove(),800);},[bb.x+bb.width/2,bb.y+bb.height/2]);await pg.waitForTimeout(200);await loc.click();}
const smooth=async(sel,block='center')=>{await pg.evaluate(([s,bl])=>document.querySelector(s)?.scrollIntoView({behavior:'smooth',block:bl}),[sel,block]);await pg.waitForTimeout(700);};
async function scene(name,fn,min=3){if(only&&!only.includes(name)){try{await fn();}catch(e){console.log('skip-run',name,e.message.slice(0,120));}return;}
 const dir=OUT+'/'+name;fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});const ts=[];let n=0;
 const h=({data,sessionId})=>{fs.writeFileSync(`${dir}/r${String(n++).padStart(4,'0')}.jpg`,Buffer.from(data,'base64'));ts.push(Date.now());cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});};
 cdp.on('Page.screencastFrame',h);const t0=Date.now();await cdp.send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:780,maxHeight:1688,everyNthFrame:1});
 try{await fn();}catch(e){console.log('ERR',name,e.message.slice(0,300));}
 const left=min*1000-(Date.now()-t0);if(left>0)await pg.waitForTimeout(left);await pg.waitForTimeout(200);await cdp.send('Page.stopScreencast');cdp.off('Page.screencastFrame',h);const t1=Date.now();
 fs.writeFileSync(dir+'/times.json',JSON.stringify({t:ts.map(x=>(x-t0)/1000),len:(t1-t0)/1000}));console.log(L,name,ts.length,'frames',((t1-t0)/1000).toFixed(1)+'s');}
const closeAll=()=>pg.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));
const openAi=async()=>{await tap(pg.locator('#carevigate-ai-launcher'));await pg.waitForTimeout(400);await pg.evaluate(()=>document.querySelector('.ai-clear')?.click());await pg.waitForTimeout(200);};
const type=async(q,delay=38)=>{const i=pg.locator('#patient-ai-question');await i.click();await i.pressSequentially(q,{delay});await tap(pg.locator('#patient-ai-dialog .ai-send'));};
const logTo=sel=>pg.evaluate(s=>{const l=document.querySelector('.patient-ai-log'),e=l?.querySelector(s);if(l)l.scrollTo({top:e?e.offsetTop-12:l.scrollHeight,behavior:'smooth'});},sel);
await scene('home',async()=>{await pg.waitForTimeout(700);await pg.evaluate(()=>window.scrollTo({top:460,behavior:'smooth'}));await pg.waitForTimeout(1300);await pg.evaluate(()=>window.scrollTo({top:0,behavior:'smooth'}));await pg.waitForTimeout(900);},3);
await openAi();
await scene('triage',async()=>{await tap(pg.locator('[data-ai-triage]'));await pg.waitForTimeout(250);await type(T.symptom,36);await pg.waitForTimeout(1300);await logTo('.ai-triage');await pg.waitForTimeout(1800);},5);
await closeAll();await openAi();
await scene('sos',async()=>{await type(T.sick,34);await pg.waitForTimeout(500);await pg.evaluate(()=>{const l=document.querySelector('.patient-ai-log');const e=l.querySelector('.ai-sos');l.scrollTo({top:e?e.offsetTop-12:0,behavior:'smooth'});});await pg.waitForTimeout(1800);},3.6);
await closeAll();
await pg.evaluate(()=>window.DentalDemo.navigate('dentists'));await pg.waitForTimeout(1000);
await scene('clinics',async()=>{const o=pg.locator('[data-filter-open]');if(await o.count()){await smooth('[data-filter-open]','center');await tap(o);await pg.waitForTimeout(450);await tap(pg.locator('[data-filter-near]'));await pg.waitForTimeout(500);}await smooth('.cv-facility-card','start');await pg.waitForTimeout(1000);},3);
await pg.evaluate(c=>window.DentalLiveServices?.selectClinic?.(c),C);await pg.evaluate(()=>window.DentalDemo.navigate('booking'));await pg.waitForTimeout(1100);
const f=pg.locator('[data-request-form]');
await scene('book',async()=>{await f.locator('select[name=serviceId]').scrollIntoViewIfNeeded();await pg.waitForTimeout(250);await f.locator('select[name=serviceId]').selectOption(S[0]);await pg.waitForTimeout(350);
 await f.locator('input[name=date]').fill(DAY);await f.locator('input[name=date]').dispatchEvent('change');await pg.waitForTimeout(450);await smooth('[data-slot-picker]');await tap(f.locator('[data-slot]',{hasText:'10:30'}).first());await pg.waitForTimeout(700);
 await f.locator('input[name=name]').scrollIntoViewIfNeeded();await f.locator('input[name=name]').fill(T.me);await f.locator('input[name=phone]').fill('+77001234567');await tap(f.locator('input[name=consent]'));await tap(f.locator('button[type=submit]'));await pg.waitForTimeout(900);},4);
await pg.evaluate(()=>window.DentalDemo.navigate('visits'));await pg.waitForTimeout(1000);
await scene('visit',async()=>{await smooth('[data-visit-attendance]','center');
 await pg.evaluate(p=>{const n=document.createElement('div');n.className='demo-push';n.popover='manual';n.innerHTML=`<img src="/demo/carevigate-logo.png" alt="" style="background:#0b1f4d;padding:3px"><div style="flex:1"><b>CAREVIGATE <span>${p[0]}</span></b><strong>${p[1]}</strong>${p[2]}</div>`;document.body.append(n);n.showPopover();requestAnimationFrame(()=>requestAnimationFrame(()=>n.classList.add('in')));setTimeout(()=>{n.classList.remove('in');setTimeout(()=>n.remove(),600);},2400);},T.push);
 await pg.waitForTimeout(3000);await tap(pg.locator('[data-visit-attendance]').first());await pg.waitForTimeout(700);},4.5);
await scene('late',async()=>{const lb=pg.locator('.visit-late-btn').first();if(await lb.count()){await smooth('.visit-late-btn','center');await tap(lb);await pg.waitForTimeout(400);const ch=pg.locator('.visit-late-chip[data-minutes="10"]').first();if(await ch.count()){await tap(ch);await pg.waitForTimeout(900);}}},2.4);
await scene('move',async()=>{const mv=pg.locator('.visit-move-wrap summary').first();if(await mv.count()){await tap(mv);await pg.waitForTimeout(400);await smooth('.visit-move-wrap','center');}await pg.waitForTimeout(800);},2.2);
await pg.evaluate(()=>{window.EmQadam.setTab('route');window.DentalDemo.navigate('hospitals');window.scrollTo(0,0);});await pg.waitForTimeout(1200);
await scene('route',async()=>{const to=pg.locator('main select').nth(2);await to.scrollIntoViewIfNeeded();const opts=await to.locator('option').allTextContents();const want=opts.find(o=>/201/.test(o))||opts.at(-1);await to.selectOption({label:want});await pg.waitForTimeout(250);
 const go=pg.locator('main button',{hasText:{ru:'Показать путь',kk:'Жолды көрсету',en:'Show'}[L]}).first();if(await go.count())await tap(go);await pg.waitForTimeout(700);const v3=pg.locator('[data-cv-view="3d"]').first();await smooth('[data-cv-view="3d"]','start');await pg.evaluate(()=>window.scrollBy({top:-60,behavior:'smooth'}));await tap(v3);await pg.waitForTimeout(1100);const w=pg.locator('[data-cv-walk]').first();if(await w.count())await w.click();await pg.waitForTimeout(3500);},6);
await pg.evaluate(()=>{window.DentalDemo.navigate('home');window.scrollTo(0,0);});await pg.waitForTimeout(700);
await scene('meds',async()=>{await pg.evaluate(()=>window.CarevigateMeds.open());await pg.waitForTimeout(700);await pg.evaluate(()=>document.querySelector('.meds-progress')?.scrollIntoView({block:'start'}));await pg.waitForTimeout(500);const o=pg.locator('.meds-today [data-med-take]').last();if(await o.count()){const lb=o.locator('xpath=ancestor::label');await tap((await lb.count())?lb:o).catch(e=>console.log('med tap',e.message.slice(0,80)));}await pg.waitForTimeout(900);},2.4);
await closeAll();
await scene('docs',async()=>{const d=pg.locator('[data-docs-open]').first();await d.scrollIntoViewIfNeeded();await tap(d);await pg.waitForTimeout(1500);},2.4);
await closeAll();
await scene('diary',async()=>{await pg.evaluate(()=>window.CarevigateDiary.open());await pg.waitForTimeout(700);await pg.evaluate(()=>document.querySelector('.diary-chart')?.scrollIntoView({behavior:'smooth',block:'start'}));await pg.waitForTimeout(1300);},2.6);
await closeAll();await openAi();
await scene('pharm',async()=>{await type(T.pharm,30);await pg.waitForTimeout(1200);await logTo('.ai-pharmacies');await pg.waitForTimeout(700);},3);
await closeAll();
console.log(L,'errors',errs.slice(0,5));await b.close();})();
