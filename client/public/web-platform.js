// No account, image or chat requests are cached. Install only on a real secure origin.
if (!window.DENTALX_STANDALONE && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
