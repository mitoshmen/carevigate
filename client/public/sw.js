const CACHE='dental-x-offline-v1';
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.add('/offline.html')).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dental-x-offline-') && key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 // Never intercept APIs, reports, images or chat. No health data is stored here.
 if(event.request.mode==='navigate' && new URL(event.request.url).origin===self.location.origin){
  event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')));
 }
});
