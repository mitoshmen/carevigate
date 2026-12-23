// Real screens of the site with made-up answers, for the three reels. usage: FEAT=<workdir> node rec.cjs ru|kk|en
// Every state is one tall picture of the open window plus the places of its buttons, so the scene can scroll it and tap in it.
// The date is fixed to 9 Feb 2027: no holiday theme. Phone numbers are impossible ones (+7 000 …).
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const L=process.argv[2],ROOT=path.resolve(__dirname,'../..'),OUT=process.env.FEAT+'/ui/'+L;fs.mkdirSync(OUT,{recursive:true});
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const DAY='2027-02-09',C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',A='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',shift=(d,n)=>new Date(+new Date(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const boxes={};let api=()=>({});
async function start(b,theme='light'){
 const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',colorScheme:theme,locale:{ru:'ru-RU',kk:'kk-KZ',en:'en-GB'}[L],timezoneId:'Asia/Almaty'});
 await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.host!=='carevigate.com')return r.abort();
  if(u.pathname.startsWith('/api/')){let q={};try{q=r.request().postDataJSON()||{};}catch{}const x=u.pathname==='/api/auth/me'?{user:{id:'u1',name:'Demo',profile:{role:'patient',name:'Demo',language:L}}}:api(u,r.request().method(),q)||{};return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});}
  let f=u.pathname==='/'?'/index.html':u.pathname;f=path.join(ROOT,f.startsWith('/demo/')?f:'/demo'+f);if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,contentType:MIME[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await c.newPage();p.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,200)));await p.clock.setFixedTime(new Date(DAY+'T05:10:00Z'));
 await p.addInitScript(l=>{localStorage.setItem('carevigate-language',l);localStorage.setItem('dentalx-language',l);},L);await p.goto('https://carevigate.com/');await p.waitForTimeout(1200);
 const s=p.locator('select').filter({has:p.locator('option[value="kk"]')}).first();if(await s.count()){await s.selectOption(L);await p.waitForTimeout(500);}
 // The whole window is shown at once, whatever its length.
 await p.addStyleTag({content:'dialog{max-height:none!important;height:auto!important;overflow:visible!important;margin:0!important;top:0!important;left:0!important;width:390px!important;max-width:none!important;border-radius:0!important;border:0!important;box-shadow:none!important}*{caret-color:transparent!important;animation:none!important;transition:none!important}'});
 return p;}
async function shot(p,sel,name,marks={}){await p.evaluate(()=>document.activeElement?.blur());await p.setViewportSize({width:390,height:844});await p.waitForTimeout(120);const h=await p.$eval(sel,e=>Math.ceil(e.scrollHeight));await p.setViewportSize({width:390,height:Math.max(844,h)});await p.waitForTimeout(250);
 await p.locator(sel).screenshot({path:`${OUT}/${name}.jpg`,type:'jpeg',quality:92});const o=await p.$eval(sel,e=>{const r=e.getBoundingClientRect();return[r.left,r.top,r.width,r.height];});boxes[name]={w:o[2],h:o[3]};
 for(const[k,s]of Object.entries(marks)){const q=p.locator(s).first();if(!await q.count()){console.log('no mark',name,k,s);continue;}const r=await q.boundingBox();boxes[name][k]=[r.x-o[0],r.y-o[1],r.width,r.height].map(Math.round);}
 const wide=await p.$eval(sel,e=>e.scrollWidth-e.clientWidth);console.log(name,Math.round(o[3]),wide?'WIDE '+wide:'');}
(async()=>{const b=await chromium.launch({args:['--lang='+{ru:'ru',kk:'ru',en:'en-GB'}[L]],env:{...process.env,LANGUAGE:{ru:'ru_RU',kk:'ru_RU',en:'en_GB'}[L]}});
 if(L==='ru'){
  const N=[['Алия С.',1],['Тимур К.',2],['Дана М.',3],['Ерлан Ж.',4],['Мария П.',5],['Арман Т.',6]],ph=i=>'+7 000 000 00 0'+i,clinic={id:C,name:'Demo Clinic',active:true};
  let inv=null,miss=false,v=0;const row=(i,st,status,d,t,m={})=>({id:'p'+i,name:N[i-1][0],phone:ph(i),status,stage:st,requestedDate:d,requestedTime:t,confirmedDate:status==='requested'?null:d,confirmedTime:status==='requested'?null:t,source:'site',assigneeName:'Сауле',...m});
  const mg=[{id:'m1',name:'Сауле'}],hist=(d,t,stage,source,i)=>({id:'h'+i,status:stage==='missed'?'confirmed':stage,stage,confirmedDate:d,confirmedTime:t,source});
  api=(u,m,q)=>{const p=u.pathname;if(p.endsWith('/mark')){if(q.mark==='missed')miss=q.on;else inv=q.on?DAY+'T05:10:00Z':null;v++;return{ok:true};}
   if(p.endsWith('/crm/recall'))return{clinic,months:6,more:false,items:[[1,-189],[3,-204],[4,-231],[5,-246],[6,-280]].map(([i,d])=>({id:'p'+i,name:N[i-1][0],phone:ph(i),lastVisit:shift(DAY,d),invitedAt:i===1?inv:null})).sort((a,b)=>!!a.invitedAt-!!b.invitedAt)};
   if(p.endsWith('/crm'))return{clinic,counts:{new:4,contacted:3,waiting:2,booked:9,missed:miss?2:1,completed:26,cancelled:2},items:[row(6,'new','requested',shift(DAY,3),'10:00'),row(2,'booked','confirmed',shift(DAY,1),'11:30'),row(3,'contacted','requested',shift(DAY,4),'16:00')],tasks:[{id:'t1',appointmentId:'p6',title:'Перезвонить и согласовать время',dueAt:DAY+'T10:00:00Z',state:'open',name:N[5][0],version:0,assigneeId:'m1',assigneeName:'Сауле'}],nextCursor:null};
   if(p.includes('/crm/p1'))return{clinic,appointment:row(1,'completed','completed',shift(DAY,-189),'10:00'),canMarkMissed:false,invitedAt:inv,patient:{total:4,completed:3,missed:1,cancelled:0,since:'2025-09-02T06:00:00Z',recallConsent:true},case:{stage:'completed',contactStage:'contacted',version:v,note:'Удобно после 18:00',assigneeId:'m1'},managers:mg,tasks:[{id:'t2',appointmentId:'p1',title:'Пригласить на осмотр',dueAt:DAY+'T12:00:00Z',state:'open',version:0,assigneeId:'m1',assigneeName:'Сауле'}],history:[hist('2026-05-14','12:30','completed','rebook',1),hist('2026-01-20','09:00','missed','site',2),hist('2025-09-04','15:00','completed','qr',3)]};
   if(p.includes('/crm/p2'))return{clinic,appointment:row(2,'booked','confirmed',shift(DAY,-1),'11:30'),canMarkMissed:true,invitedAt:null,patient:{total:2,completed:miss?1:1,missed:miss?1:0,cancelled:0,since:'2026-08-11T06:00:00Z',recallConsent:false},case:{stage:miss?'missed':'booked',contactStage:'contacted',version:v,note:'',assigneeId:'m1'},managers:mg,tasks:[],history:[hist('2026-08-13','10:00','completed','site',4)]};
   return{};};
  const p=await start(b),D='#clinic-crm-dialog',tap=async s=>{await p.evaluate(s=>document.querySelector(s).click(),s);await p.waitForTimeout(500);};
  await p.evaluate(c=>window.CarevigateCrm.open(c),C);await p.waitForSelector('.crm-funnel');await shot(p,D,'board',{excel:'[data-crm-export]',recall:'[data-crm-view=recall]',funnel:'.crm-funnel'});
  await tap('[data-crm-view=recall]');await shot(p,D,'recall',{first:'.crm-cases .desk-card',open:'.crm-cases [data-crm-case]',months:'[data-crm-months]'});
  await tap('.crm-cases [data-crm-case]');await shot(p,D,'card',{facts:'.crm-patient',invite:'[data-crm-mark=invited]',visits:'.crm-visit',task:'.crm-task',note:'textarea'});
  await tap('[data-crm-mark=invited]');await shot(p,D,'card2',{invite:'[data-crm-mark=invited]'});
  await tap('[data-crm-back]');await tap('[data-crm-view=board]');await p.evaluate(()=>document.querySelector('[data-crm-case=p2]').click());await p.waitForTimeout(500);await shot(p,D,'miss',{mark:'[data-crm-mark=missed]',state:'.desk-state'});
  await tap('[data-crm-mark=missed]');await shot(p,D,'miss2',{mark:'[data-crm-mark=missed]',state:'.desk-state',facts:'.crm-patient'});
 }
 if(L==='kk'){
  // Uneven numbers on purpose: the diary keeps records and promises no result.
  const seq=(k,rows)=>rows.map((values,i)=>({id:k+i,familyId:null,kind:k,date:shift(DAY,-i*2-1),values,note:''}));
  let entries=[...seq('pregnancy',[[24,64.2,112,72,82,4.8],[24,64.0,116,74,79,5.1],[23,63.9,110,70,84,4.7],[23,63.4,115,73,80,5.0],[23,63.1,113,71,83,4.9]].map(([week,weight,systolic,diastolic,pulse,sugar])=>({week,weight,systolic,diastolic,pulse,sugar}))),
   ...seq('endocrinology',[[6.1,7.9,71.5,84],[6.6,7.4,71.2,84],[5.9,8.2,71.6,85],[6.4,7.6,71.3,84],[6.0,8.0,71.4,85]].map(([sugar,sugarAfter,weight,waist])=>({sugar,sugarAfter,weight,waist}))),
   ...seq('pulmonology',[[98,410,2,3],[97,395,3,2],[98,420,1,3],[97,400,2,2],[98,405,2,3]].map(([saturation,peakFlow,breathless,cough])=>({saturation,peakFlow,breathless,cough}))),
   ...seq('wellbeing',[[6,4,5,7],[7,3,6,6.5],[5,5,5,7.5],[6,3,7,6],[7,4,6,7]].map(([mood,anxiety,energy,sleep])=>({mood,anxiety,energy,sleep})))];
  const kinds=[];api=(u,m,q)=>{const p=u.pathname;if(p==='/api/diary/entries'&&m==='POST'){entries=[{id:'n',...q},...entries];return{ok:true};}if(p.startsWith('/api/diary/share/')){q.allow?kinds.push(q.kind):kinds.splice(0);return{ok:true};}
   if(p==='/api/diary')return{entries,members:[],visits:[{id:A,clinicName:'Demo Clinic',name:'Әйгерім',familyId:null,date:'2027-02-12',shared:!!kinds.length,kinds}]};return{};};
  const p=await start(b),D='#diary-dialog',M={kind:'[data-diary-kind]',grid:'.diary-grid',save:'[data-diary-form] [type=submit]',chart:'.diary-chart',chart2:'.diary-chart >> nth=2',share:'.diary-share',msg:'[data-diary-msg]'};
  await p.evaluate(()=>window.CarevigateDiary.open());await p.waitForSelector(D+' [data-diary-form]');
  for(const k of['pregnancy','pulmonology','wellbeing','endocrinology']){await p.selectOption('[data-diary-kind]',k);await p.waitForTimeout(200);await shot(p,D,k,M);}
  for(const[k,v]of[['sugar','6,3'],['sugarAfter','7,8'],['weight','71,4'],['waist','84']])await p.fill(`[data-diary-form] [name=${k}]`,v);await shot(p,D,'typed',M);
  await p.evaluate(()=>document.querySelector('[data-diary-form] [type=submit]').click());await p.waitForTimeout(600);await shot(p,D,'saved',M);
  await p.evaluate(()=>document.querySelector('[data-diary-share]').click());await p.waitForTimeout(600);await shot(p,D,'shared',M);
 }
 if(L==='en'){
  const R='Занятие по восстановлению',base={appointmentId:A,kind:'step',source:'doctor',authorName:'Dr A. Akhmetova',tooth:null,priceKzt:null,body:'',version:0,createdAt:'2027-01-20T06:00:00Z'};
  const first=[{...base,id:'s0',label:'Обследование',state:'done',dueDate:'2027-01-25'}];
  const all=[...first,...[0,1,2,3,4,5].map(i=>({...base,id:'r'+i,label:`${R} ${i+1}/6`,state:i<2?'done':'planned',dueDate:shift('2027-02-01',i*4)})),{...base,id:'c1',label:'Контрольный осмотр',state:'planned',dueDate:'2027-02-15',body:'Bring your exercise notes'},{...base,id:'c2',label:'Контрольный осмотр',state:'planned',dueDate:'2027-03-15'}];
  let items=first;api=(u,m,q)=>{const p=u.pathname;if(p.startsWith('/api/smile/')&&m==='POST'){items=all.map(i=>i.id==='s0'?i:{...i,state:'planned'}).filter(i=>i.id!=='c1'&&i.id!=='c2');return{ok:true};}
   if(p.startsWith('/api/smile/appointments/'))return{items,checks:[],today:DAY};if(p==='/api/smile')return{items,checks:[],today:DAY,appointments:[{id:A,clinicName:'Demo Clinic',confirmedDate:'2027-02-13',confirmedTime:'10:30',name:'Aigerim'}]};return{};};
  const p=await start(b),D='#smile-dialog';const press=async(a,v)=>{await p.evaluate(([a,v])=>{const x=document.createElement('button');x.setAttribute(a,v);document.body.append(x);x.click();x.remove();},[a,v]);await p.waitForSelector(D+' h2#smile-title');await p.waitForTimeout(300);};
  await press('data-smile-staff',A);await p.locator('#smile-dialog details:has(> form) > summary').last().evaluate(e=>e.parentElement.open=true);const F='[data-smile-form=add] ',M={pick:F+'[data-smile-pick]',label:F+'[name=label]',date:F+'[name=dueDate]',count:F+'[name=count]',every:F+'[name=everyDays]',add:F+'[type=submit]'};await shot(p,D,'form0',{pick:M.pick,label:M.label,date:M.date});
  await p.selectOption(M.pick,{index:6});await shot(p,D,'form1',{pick:M.pick,label:M.label,date:M.date});await p.fill(M.date,'2027-02-01');await p.locator(F+'details').evaluate(e=>e.open=true);await shot(p,D,'form2',M);await p.fill(M.count,'6');await shot(p,D,'form3',M);await p.fill(M.every,'4');await shot(p,D,'form4',M);
  await p.evaluate(s=>document.querySelector(s).click(),F.trim()+' [type=submit]');await p.waitForTimeout(700);await shot(p,D,'course',{first:'.smile-item >> nth=1'});
  items=all;await p.evaluate(()=>document.querySelector('#smile-dialog').close());await p.waitForTimeout(300);await press('data-smile-open','plan');await shot(p,D,'plan',{total:'.smile-total',next:'.smile-item:has(.plan-next)',list:'.smile-item'});
 }
 fs.writeFileSync(OUT+'/boxes.json',JSON.stringify(boxes,null,1));await b.close();})().catch(e=>{console.log(e);process.exit(1);});
