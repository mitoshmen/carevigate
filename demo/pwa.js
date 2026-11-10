(() => {
 'use strict';
 if (window.DENTALX_DEMO_SINGLE_FILE || window.Capacitor?.isNativePlatform?.()) return;
 const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if ('serviceWorker' in navigator && (location.protocol === 'https:' || (location.protocol === 'http:' && local))) {
  const controlledAtLoad=Boolean(navigator.serviceWorker.controller);
  let offered=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
   if(!controlledAtLoad||offered)return;
   offered=true;
   const notice=document.createElement('aside');
   notice.className='app-update-notice';notice.setAttribute('role','status');
   const text=document.createElement('p');text.textContent='Доступна новая версия. Сохраните изменения перед обновлением страницы.';
   const button=document.createElement('button');button.type='button';button.className='button';button.textContent='Обновить интерфейс';button.onclick=()=>location.reload();
   notice.append(text,button);document.body.append(notice);
  });
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(registration=>registration.update()).catch(() => {});
 }
})();
