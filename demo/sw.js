const CACHE='dental-x-demo-__DEMO_VERSION__';
const VERSION='__DEMO_VERSION__';
const ASSETS=['./diary.js','./carevigate-logo.webp','./pages.js','./i18n-dict.js','./i18n-fallback.js','./clinic-route.js','./indoor-3d.js','./route-experience.js','./comfort.js','./visit-companion.js','./vendor/qrcode.js','./emqadam-logo.svg','./hospital-routing.js','./hospitals.js','./hospital-admin.js','./hospitals.css','./owner-detector.js','./owner-detector.css','./family-schedule-model.js','./family-schedule.js','./family-schedule.css','./life-plan.js','./life-plan.css','./smile.js','./smile.css','./owner-users.js','./visit-planner.js','./care-services.js','./clinic-crm.js','./clinic-crm.css','./clinic-schedule.js','./clinic-desk.js','./clinic-desk.css','./clinical-workflow.js','./notifications.js','./owner-dashboard.js','./clinic-finder.js','./minimal.css','./symptom-diary.js','./symptom-diary.css','./image-review.js','./image-review.css','./live-services.js','./live-services.css','./voice-input.js','./patient-ai.js','./medications.js','./family-docs.js','./account.js','./brand-logo-transparent.png','./brand-logo.png','./legacy-hero.jpg','./index.html','./app.css','./profile.css','./directory.css','./billing.css','./navigation.css','./navigation.js','./legal.js','./legal-config.js','./legal.css','./journey.js','./journey.css','./store.js','./avatar.js','./directory.js','./billing.js','./app.js','./pwa.js','./seasonal.js','./seasonal.css','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
for(const lang of ['ru','en','kk'])for(const page of ['terms','privacy','copyright'])ASSETS.push('./'+page+(lang==='ru'?'':'-'+lang)+'.html');
for(let i=0;i<ASSETS.length;i++)if(/\.(js|css)$/.test(ASSETS[i]))ASSETS[i]+='?v='+VERSION;
// Assets stay under /demo/; public document addresses no longer expose that directory.
for(let i=0;i<ASSETS.length;i++)ASSETS[i]=ASSETS[i]==='./index.html'?self.location.origin+'/':new URL(ASSETS[i],self.location.origin+'/demo/').href;
const APP_PAGES=new Set(['','home','care','hospitals','services','life','family','cases','plan','help','product','settings','profile','dentists','facilities','billing','booking','visits','clinic','terms','privacy','copyright','appointments','navigation','queue','preparation','owner','notifications','clinical']);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dental-x-demo-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(self.registration.scope.replace(url.origin,'')))return;
 if(request.mode==='navigate'){
  const slug=url.pathname.replace(/^\/(?:demo\/)?/,'').replace(/\/$/,'');
  if(!APP_PAGES.has(slug)&&url.pathname!=='/demo/index.html')return;
  const documentAsset=ASSETS.find(item=>item.endsWith('.html')&&new URL(item,self.registration.scope).pathname===url.pathname)||self.location.origin+'/';
  event.respondWith(fetch(request).then(response=>{
   if(!response.ok)throw Error('navigation_unavailable');
   return response;
  }).catch(()=>caches.open(CACHE).then(cache=>cache.match(documentAsset))));
  return;
 }
 const allowed=ASSETS.some(item=>new URL(item,self.registration.scope).href===url.href);
 if(allowed)event.respondWith(caches.open(CACHE).then(cache=>cache.match(request)).then(cached=>cached||fetch(request)));
});
// Web Push: show the reminder on the lock screen; a tap opens (or focuses) Carevigate at the right page.
self.addEventListener('push',event=>{
 let data={};try{data=event.data?event.data.json():{};}catch{data={body:event.data?.text()||''};}
 const title=String(data.title||'Carevigate').slice(0,80),body=String(data.body||'').slice(0,300);
 const url=typeof data.url==='string'&&data.url.startsWith('/')&&!data.url.startsWith('//')?data.url:'/';
 event.waitUntil(self.registration.showNotification(title,{body,tag:String(data.tag||'carevigate').slice(0,60),renotify:true,icon:'/demo/icons/icon-192.png',badge:'/demo/icons/icon-192.png',data:{url},lang:'',dir:'auto'}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL(event.notification.data?.url||'/',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
  const same=list.find(c=>new URL(c.url).origin===self.location.origin);
  if(same){return same.navigate?same.navigate(target).then(c=>(c||same).focus()).catch(()=>same.focus()):same.focus();}
  return self.clients.openWindow(target);
 }));
});
