(() => {
 'use strict';
 if (window.DENTALX_DEMO_SINGLE_FILE || window.Capacitor?.isNativePlatform?.()) return;
 const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if ('serviceWorker' in navigator && (location.protocol === 'https:' || (location.protocol === 'http:' && local))) {
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(() => {});
 }
})();
