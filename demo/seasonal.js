(() => {
 'use strict';
 // New Year mood from 1 December to 14 January (Old New Year included): light snowfall,
 // a garland under the header and a greeting on the home page. Off for people who ask
 // for reduced motion (snow only), and anyone can switch the snow off; the choice is kept.
 const OFF_KEY = 'cv-snow-off';
 const now = () => new Date();
 function inSeason(d = now()) {
  const m = d.getMonth(), day = d.getDate();
  return m === 11 || (m === 0 && day <= 14);
 }
 if (!inSeason()) return;
 const root = document.documentElement;
 root.classList.add('cv-winter');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const store = {get: () => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } },
  set: v => { try { v ? localStorage.setItem(OFF_KEY, '1') : localStorage.removeItem(OFF_KEY); } catch {} }};

 // ---- Snow ----
 let canvas = null, ctx = null, flakes = [], frame = 0, last = 0, w = 0, h = 0, checked = -1e9, busy = false;
 function size() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  w = innerWidth; h = innerHeight;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const want = Math.min(70, Math.round(w / 22));
  while (flakes.length < want) flakes.push(flake(true));
  flakes.length = want;
 }
 function flake(anywhere) {
  const r = 1 + Math.random() * 2.6;
  return {x: Math.random() * w, y: anywhere ? Math.random() * h : -8, r, vy: 14 + r * 11 + Math.random() * 10,
   sway: 8 + Math.random() * 18, phase: Math.random() * 6.3, a: .35 + Math.random() * .5};
 }
 function draw(t) {
  frame = requestAnimationFrame(draw);
  const dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
  // The 3D building view is heavy on phones: rest the snow while any other canvas is on screen.
  if (t - checked > 1000) { checked = t; busy = Boolean(document.querySelector('canvas:not(.cv-snow)')); canvas.style.visibility = busy ? 'hidden' : ''; }
  if (busy) return;
  ctx.clearRect(0, 0, w, h);
  const dark = root.dataset.theme === 'dark';
  for (const f of flakes) {
   f.y += f.vy * dt; f.phase += dt * .9;
   const x = f.x + Math.sin(f.phase) * f.sway;
   if (f.y > h + 8) Object.assign(f, flake(false), {x: Math.random() * w});
   ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.2832);
   ctx.fillStyle = dark ? `rgba(255,255,255,${f.a})` : `rgba(120,160,215,${f.a * .9})`;
   ctx.fill();
  }
 }
 function start() {
  if (canvas || store.get() || reduced.matches) return;
  canvas = document.createElement('canvas');
  canvas.className = 'cv-snow'; canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  ctx = canvas.getContext('2d'); size();
  addEventListener('resize', size);
  last = 0; checked = -1e9; frame = requestAnimationFrame(draw);
 }
 function stop() {
  cancelAnimationFrame(frame); frame = 0;
  removeEventListener('resize', size);
  canvas?.remove(); canvas = null; ctx = null; flakes = [];
 }
 document.addEventListener('visibilitychange', () => {
  if (!canvas) return;
  if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
  else if (!frame) { last = 0; frame = requestAnimationFrame(draw); }
 });
 reduced.addEventListener?.('change', () => (reduced.matches ? stop() : start()));

 // ---- Greeting on the home page ----
 const copy = {
  ru: {before: n => `До Нового года ${n} ${plural(n, 'день', 'дня', 'дней')}`, after: 'С Новым годом!', eve: 'Сегодня Новый год!',
   cta: 'Начните год со здоровья — запишитесь на профосмотр', on: 'Включить снег', off: 'Выключить снег'},
  kk: {before: n => `Жаңа жылға ${n} күн қалды`, after: 'Жаңа жылыңызбен!', eve: 'Бүгін — Жаңа жыл!',
   cta: 'Жаңа жылды денсаулықтан бастаңыз — профилактикалық тексеруге жазылыңыз', on: 'Қарды қосу', off: 'Қарды өшіру'},
  en: {before: n => `${n} ${n === 1 ? 'day' : 'days'} to the New Year`, after: 'Happy New Year!', eve: 'It’s New Year’s Eve!',
   cta: 'Start the year healthy — book a check-up', on: 'Turn snow on', off: 'Turn snow off'}
 };
 function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
 }
 function headline(t) {
  const d = now();
  if (d.getMonth() === 0) return t.after;
  const left = Math.ceil((new Date(d.getFullYear() + 1, 0, 1) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return left <= 1 ? t.eve : t.before(left);
 }
 function snowLabel(t) { return canvas ? t.off : t.on; }
 function greet() {
  const host = document.querySelector('.legacy-onboarding-copy');
  if (!host) return;
  const lang = ['kk', 'en'].includes(root.lang) ? root.lang : 'ru', t = copy[lang];
  let box = host.querySelector('.cv-ny');
  if (box && box.dataset.lang === lang) { syncButton(box, t); return; }
  box?.remove();
  box = document.createElement('div');
  box.className = 'cv-ny'; box.dataset.lang = lang; box.setAttribute('data-no-translate', '');
  const href = window.CarevigatePages?.href?.('hospitals', 'visit') || '#';
  box.innerHTML = '<span class="cv-ny-tree" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2l2.2 4.2H13l3.3 4.6h-1.8l4 5.2H5.5l4-5.2H7.7L11 6.2H9.8z" fill="currentColor"/><rect x="10.6" y="16" width="2.8" height="4" rx=".6" fill="#b5713a"/><circle cx="12" cy="2.6" r="1.4" fill="#ffd257"/></svg></span>' +
   '<span class="cv-ny-text"><strong></strong><a class="cv-ny-cta" data-page-link="booking"></a></span>' +
   '<button type="button" class="cv-ny-snow" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M4.2 6.5l15.6 11M19.8 6.5l-15.6 11M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span></span></button>';
  box.querySelector('strong').textContent = headline(t);
  const cta = box.querySelector('.cv-ny-cta'); cta.href = href; cta.textContent = t.cta;
  cta.addEventListener('click', e => {
   if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !window.DentalDemo?.navigate) return;
   e.preventDefault(); window.DentalDemo.navigate('booking');
  });
  box.querySelector('.cv-ny-snow').onclick = () => {
   if (canvas) { stop(); store.set(true); } else { store.set(false); start(); }
   syncButton(box, t);
  };
  syncButton(box, t);
  host.prepend(box);
 }
 function syncButton(box, t) {
  const b = box.querySelector('.cv-ny-snow');
  const label = snowLabel(t), span = b.querySelector('span'), pressed = String(Boolean(canvas));
  // Only touch what changed: the page observer below would otherwise wake on our own writes.
  if (b.hidden !== reduced.matches) b.hidden = reduced.matches;
  if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed);
  if (span.textContent !== label) span.textContent = label;
  if (b.title !== label) b.title = label;
 }
 function boot() {
  start(); greet();
  const app = document.getElementById('app');
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; greet(); }); } };
  if (app) new MutationObserver(later).observe(app, {childList: true, subtree: true});
  new MutationObserver(greet).observe(root, {attributes: true, attributeFilter: ['lang']});
 }
 if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
