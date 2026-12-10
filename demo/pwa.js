(() => {
 'use strict';
 if (window.DENTALX_DEMO_SINGLE_FILE || window.Capacitor?.isNativePlatform?.()) return;
 const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if ('serviceWorker' in navigator && (location.protocol === 'https:' || (location.protocol === 'http:' && local))) {
  const controlledAtLoad=Boolean(navigator.serviceWorker.controller);
  let offered=false;
  const words={ru:['Доступна новая версия Carevigate.','Обновить'],kk:['Carevigate жаңа нұсқасы қолжетімді.','Жаңарту'],en:['A new version of Carevigate is available.','Update']};
  const typing=()=>{const a=document.activeElement;return Boolean(a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))};
  const dirty=()=>[...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea')].some(f=>f.value&&f.value!==f.defaultValue);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
   if(!controlledAtLoad||offered)return;
   offered=true;
   if(!typing()&&!dirty()){location.reload();return;}
   const [msg,label]=words[(document.documentElement.lang||'ru').slice(0,2)]||words.ru;
   const notice=document.createElement('aside');
   notice.className='app-update-notice';notice.setAttribute('role','status');
   const text=document.createElement('p');text.textContent=msg;
   const button=document.createElement('button');button.type='button';button.className='button';button.textContent=label;button.onclick=()=>location.reload();
   notice.append(text,button);document.body.append(notice);
  });
  navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(registration=>{registration.update();document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')registration.update().catch(()=>{});});}).catch(() => {});
 }
 // Old phones on weak networks: say plainly when the connection drops, so a button that
 // "does nothing" is not mistaken for a broken site.
 const offlineWords={ru:'Нет интернета — данные обновятся, когда связь вернётся',kk:'Интернет жоқ — байланыс қалпына келгенде деректер жаңарады',en:'No internet — data will refresh when the connection is back'};
 const offlineBar=()=>{let bar=document.querySelector('.cv-offline');if(navigator.onLine){bar?.remove();return;}if(!bar){bar=document.createElement('div');bar.className='cv-offline';bar.setAttribute('role','status');document.body.append(bar);}const l=document.documentElement.lang;bar.textContent=offlineWords[l]||offlineWords.ru;};
 addEventListener('offline',offlineBar);addEventListener('online',offlineBar);offlineBar();
})();
