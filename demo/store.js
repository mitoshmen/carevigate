(() => {
 'use strict';
 // Keep the existing key so upgrading the demo does not discard saved plans.
 const KEY='dentalx_demo_v1';
 let accountScope=null;
 const online=()=>typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!window.DENTALX_DEMO_SINGLE_FILE;
 const storageKey=()=>!online()?KEY:KEY+(accountScope?':account:'+accountScope:':guest');
 function scope(id){if(typeof id==='number'&&Number.isSafeInteger(id))id=String(id);if(id!==null&&(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id)))throw Error('invalid_account_scope');if(id===accountScope)return false;accountScope=id;mode='persistent';issue=null;return true;}
 const LANGS=['ru','en','kk'],THEMES=['dark','light'],ROUTES=['care','about','hospitals','terms','privacy','copyright','home','services','life','family','cases','plan','help','product','settings','profile','dentists','billing','booking','visits','clinic'];
 const AVATARS=Object.freeze(['blue','mint','violet','amber']);
 const MAX_PHOTO_LENGTH=120000;
 let mode='persistent',issue=null;
 const record=x=>Boolean(x&&typeof x==='object'&&!Array.isArray(x));
 const validText=(s,n)=>typeof s==='string'&&s.length<=n;
 const shortText=(s,n)=>validText(s,n)&&!/[\u0000-\u001f\u007f]/.test(s);
 const validId=s=>typeof s==='string'&&/^DX-\d{3,6}$/.test(s);
 const date=s=>s===''||(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s);
 function validPhoto(photo){return typeof photo==='string'&&(photo===''||(photo.length<=MAX_PHOTO_LENGTH&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*(?:={1,2})?$/.test(photo)&&photo.slice(23).length%4===0));}
 function profileDefaults(){return{name:'',city:'',organization:'',specialty:'',goal:'',avatar:'blue',photo:''};}
 function validProfile(p){return record(p)&&shortText(p.name,40)&&shortText(p.city,60)&&shortText(p.organization,80)&&shortText(p.specialty,60)&&validText(p.goal,180)&&AVATARS.includes(p.avatar)&&validPhoto(p.photo);}
 // Only a demo plan choice is persisted. Payment fields never belong to this schema.
 function billingDefaults(){return{doctor:{plan:null},patient:{plan:'patient'}};}
 function validBilling(b){const choice=(p,allowed)=>record(p)&&Object.keys(p).length===1&&Object.prototype.hasOwnProperty.call(p,'plan')&&allowed.includes(p.plan);return record(b)&&Object.keys(b).length===2&&choice(b.doctor,[null,'doctor','clinic'])&&choice(b.patient,['patient']);}
 const VISIT_TIMES=Object.freeze(['09:00','10:00','11:00','14:00','15:00','16:00']);
 const validDoctor=id=>typeof id==='string'&&/^(almaty|astana|shymkent|karaganda|aktobe)-[123]$/.test(id);
 function journeyDefaults(){return{appointments:[],closedSlots:[],reminders:[]};}
 function validJourney(j,cases){const ids=new Set(cases.map(c=>c.id)),keys=(x,n)=>record(x)&&Object.keys(x).length===n;return keys(j,3)&&Array.isArray(j.appointments)&&j.appointments.length<=100&&j.appointments.every(a=>keys(a,8)&&/^AP-\d{6}$/.test(a.id)&&validDoctor(a.doctorId)&&ids.has(a.caseId)&&a.date!==''&&date(a.date)&&VISIT_TIMES.includes(a.time)&&['requested','confirmed','cancelled','completed'].includes(a.status)&&validText(a.aftercare,1000)&&a.created!==''&&date(a.created))&&new Set(j.appointments.map(a=>a.id)).size===j.appointments.length&&Array.isArray(j.closedSlots)&&j.closedSlots.length<=2000&&j.closedSlots.every(a=>keys(a,3)&&validDoctor(a.doctorId)&&a.date!==''&&date(a.date)&&VISIT_TIMES.includes(a.time))&&new Set(j.closedSlots.map(a=>a.doctorId+'|'+a.date+'|'+a.time)).size===j.closedSlots.length&&Array.isArray(j.reminders)&&j.reminders.length<=100&&j.reminders.every(a=>keys(a,2)&&ids.has(a.caseId)&&typeof a.enabled==='boolean')&&new Set(j.reminders.map(a=>a.caseId)).size===j.reminders.length&&new Set(j.appointments.filter(a=>['requested','confirmed'].includes(a.status)).map(a=>a.doctorId+'|'+a.date+'|'+a.time)).size===j.appointments.filter(a=>['requested','confirmed'].includes(a.status)).length&&new Set(j.appointments.filter(a=>['requested','confirmed'].includes(a.status)).map(a=>a.caseId+'|'+a.date+'|'+a.time)).size===j.appointments.filter(a=>['requested','confirmed'].includes(a.status)).length&&!j.appointments.some(a=>['requested','confirmed'].includes(a.status)&&j.closedSlots.some(s=>s.doctorId===a.doctorId&&s.date===a.date&&s.time===a.time));}
 function fresh(){let theme='dark';try{theme=window.matchMedia('(prefers-color-scheme:light)').matches?'light':'dark';}catch{}return{version:5,lang:'kk',theme,profile:null,route:'cases',activeCaseId:null,patientCaseId:null,cases:[],userProfiles:{doctor:profileDefaults(),patient:profileDefaults()},billing:billingDefaults(),journey:journeyDefaults()};}
 function validCase(c){return record(c)&&validId(c.id)&&[0,1,2,3].includes(c.scenario)&&typeof c.reviewed==='boolean'&&typeof c.custom==='boolean'&&validText(c.notes,2000)&&validText(c.patientNotes,1000)&&Array.isArray(c.questions)&&c.questions.length<=20&&c.questions.every(q=>validText(q,200)&&q.trim())&&Array.isArray(c.checklist)&&c.checklist.length===4&&c.checklist.every(x=>typeof x==='boolean')&&Array.isArray(c.answers)&&c.answers.length===3&&c.answers.every(x=>x===null||x==='yes'||x==='no')&&date(c.appointment)&&Array.isArray(c.annotations)&&c.annotations.length<=12&&c.annotations.every(a=>record(a)&&typeof a.x==='number'&&a.x>=0&&a.x<=1&&typeof a.y==='number'&&a.y>=0&&a.y<=1&&validText(a.label,120));}
 function valid(s){return record(s)&&s.version===5&&LANGS.includes(s.lang)&&THEMES.includes(s.theme)&&[null,'doctor','patient'].includes(s.profile)&&ROUTES.includes(s.route)&&(s.activeCaseId===null||validId(s.activeCaseId))&&(s.patientCaseId===null||validId(s.patientCaseId))&&record(s.userProfiles)&&validProfile(s.userProfiles.doctor)&&validProfile(s.userProfiles.patient)&&validBilling(s.billing)&&Array.isArray(s.cases)&&s.cases.length<=100&&s.cases.every(validCase)&&validJourney(s.journey,s.cases)&&new Set(s.cases.map(c=>c.id)).size===s.cases.length&&(s.activeCaseId===null||s.cases.some(c=>c.id===s.activeCaseId))&&(s.patientCaseId===null||s.cases.some(c=>c.id===s.patientCaseId));}
 const clone=s=>JSON.parse(JSON.stringify(s));
 function migrate(s){
  if(record(s)&&s.version===1)s={...s,version:2,userProfiles:{doctor:profileDefaults(),patient:profileDefaults()}};
  if(record(s)&&s.version===2){
   const profiles=s.userProfiles;
   const addPhoto=p=>record(p)?{...p,photo:p.photo===undefined?'':p.photo}:p;
   s={...s,version:3,userProfiles:record(profiles)?{...profiles,doctor:addPhoto(profiles.doctor),patient:addPhoto(profiles.patient)}:profiles};
  }
  if(record(s)&&s.version===3)s={...s,version:4,billing:billingDefaults()};
  if(record(s)&&s.version===4)s={...s,version:5,journey:journeyDefaults()};
  return s;
 }
 function load(){try{const raw=localStorage.getItem(storageKey());if(raw===null)return fresh();const s=migrate(JSON.parse(raw));if(!valid(s)){mode='corrupt';issue='corrupt';return fresh();}return clone(s);}catch(e){if(e instanceof SyntaxError){mode='corrupt';issue='corrupt';}else{mode='memory';issue='storage';}return fresh();}}
 function save(s){if(!valid(s))throw new Error('Invalid demo state');if(mode!=='persistent')return false;try{localStorage.setItem(storageKey(),JSON.stringify(s));return true;}catch{mode='memory';issue='storage';return false;}}
 function clear(){try{localStorage.removeItem(storageKey());mode='persistent';issue=null;return true;}catch{mode='memory';issue='delete';return false;}}
 function memory(){mode='memory';issue='storage';}
 function makeCase(id,scenario=0){return{id,scenario,reviewed:false,custom:false,notes:'',patientNotes:'',questions:[],checklist:[false,false,false,false],answers:[null,null,null],appointment:'',annotations:[]};}
 function seed(){return[makeCase('DX-001',0),makeCase('DX-002',1),makeCase('DX-003',2)];}
 window.DentalDemoStore=Object.freeze({KEY,scope,storageKey,fresh,load,save,clear,useMemory:memory,valid,validCase,validDate:date,profileDefaults,validProfile,validPhoto,MAX_PHOTO_LENGTH,AVATARS,billingDefaults,validBilling,journeyDefaults,validJourney,validDoctor,VISIT_TIMES,seed,makeCase,status:()=>({mode,issue})});
})();
