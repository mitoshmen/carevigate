(() => {
 'use strict';
 // Holiday themes that switch on and off by date:
 //   New Year  1 Dec – 14 Jan  snow, a garland under the header
 //   8 March   1 – 9 Mar       falling petals, a flower garland
 //   Nauryz   14 – 25 Mar      falling blossoms, an ornament band under the header
 // Each adds a greeting with a countdown on the home page and a postcard to send to
 // someone close. With reduced motion the particles fall slower and fewer; a button switches them off.
 // Preview any theme with ?season=newyear|march8|nauryz (or ?season=none).
 const root = document.documentElement;
 const now = () => new Date();
 const day = (y, m, d) => new Date(y, m, d);
 const THEMES = {
  newyear: {
   ask: {ru: ['Здоровье в праздники', 'Как сохранить здоровье в новогодние праздники: питание, сон, зубы и что делать, если заболел в выходной?'],
    kk: ['Мерекедегі денсаулық', 'Жаңа жыл мерекесінде денсаулықты қалай сақтауға болады: тамақтану, ұйқы, тіс және демалыс күні ауырып қалсам не істеу керек?'],
    en: ['Health over the holidays', 'How can I stay healthy over the New Year holidays: food, sleep, teeth, and what to do if I get sick on a day off?']},
   active: d => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14),
   target: d => day(d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(), 0, 1),
   fx: 'snow', colors: {dark: ['#ffffff'], light: ['#78a0d7']},
   icon: '<svg viewBox="0 0 24 24"><path d="M12 2l2.2 4.2H13l3.3 4.6h-1.8l4 5.2H5.5l4-5.2H7.7L11 6.2H9.8z" fill="currentColor"/><rect x="10.6" y="16" width="2.8" height="4" rx=".6" fill="#b5713a"/><circle cx="12" cy="2.6" r="1.4" fill="#ffd257"/></svg>',
   card: ['#0d2a5c', '#1c5fb8', '#ffd257'], emoji: '🎄',
   text: {
    ru: {before: n => `До Нового года ${n} ${plural(n, 'день', 'дня', 'дней')}`, eve: 'Сегодня Новый год!', after: 'С Новым годом!',
     cta: 'Начните год со здоровья — запишитесь на профосмотр', fxOn: 'Включить снег', fxOff: 'Выключить снег'},
    kk: {before: n => `Жаңа жылға ${n} күн қалды`, eve: 'Бүгін — Жаңа жыл!', after: 'Жаңа жылыңызбен!',
     cta: 'Жаңа жылды денсаулықтан бастаңыз — профилактикалық тексеруге жазылыңыз', fxOn: 'Қарды қосу', fxOff: 'Қарды өшіру'},
    en: {before: n => `${n} ${n === 1 ? 'day' : 'days'} to the New Year`, eve: 'It’s New Year’s Eve!', after: 'Happy New Year!',
     cta: 'Start the year healthy — book a check-up', fxOn: 'Turn snow on', fxOff: 'Turn snow off'}
   }
  },
  march8: {
   ask: {ru: ['Здоровье женщины', 'Какие профилактические осмотры женщинам рекомендуют проходить регулярно и как к ним подготовиться?'],
    kk: ['Әйел денсаулығы', 'Әйелдерге қандай профилактикалық тексерулерден үнемі өту ұсынылады және оларға қалай дайындалу керек?'],
    en: ['Women’s health', 'Which regular check-ups are recommended for women and how should I prepare for them?']},
   active: d => d.getMonth() === 2 && d.getDate() <= 9,
   target: d => day(d.getFullYear(), 2, 8),
   fx: 'petals', colors: {dark: ['#ff9fc4', '#ffc7dc', '#f6e3ff'], light: ['#ff7aa9', '#ffadc9', '#d8a6ff']},
   icon: '<svg viewBox="0 0 24 24"><path d="M12 13c-3.6 0-5.5-2.6-5.5-6.2 1.6.4 2.7 1.3 3.3 2.3C10.3 6.6 11 4.4 12 3c1 1.4 1.7 3.6 2.2 6.1.6-1 1.7-1.9 3.3-2.3 0 3.6-1.9 6.2-5.5 6.2z" fill="currentColor"/><path d="M12 13v8M12 18c-1.6-2-3.6-2.6-5.6-2.3 1 2 3.1 3 5.6 2.3zM12 17c1.4-1.8 3.2-2.3 5-2-1 1.8-2.8 2.6-5 2z" fill="none" stroke="#3aa86b" stroke-width="1.6" stroke-linecap="round"/></svg>',
   card: ['#7a1f4b', '#e2588f', '#ffe1ec'], emoji: '🌷',
   text: {
    ru: {before: n => `До 8 Марта ${n} ${plural(n, 'день', 'дня', 'дней')}`, after: 'С 8 Марта!',
     cta: 'Подарите заботу — запишите маму на профосмотр', fxOn: 'Включить лепестки', fxOff: 'Выключить лепестки'},
    kk: {before: n => `8 Наурызға ${n} күн қалды`, after: '8 Наурыз мерекесімен!',
     cta: 'Анаңызға қамқорлық сыйлаңыз — профилактикалық тексеруге жазыңыз', fxOn: 'Гүл жапырақтарын қосу', fxOff: 'Гүл жапырақтарын өшіру'},
    en: {before: n => `${n} ${n === 1 ? 'day' : 'days'} to 8 March`, after: 'Happy Women’s Day!',
     cta: 'Give the gift of care — book a check-up for your mum', fxOn: 'Turn petals on', fxOff: 'Turn petals off'}
   }
  },
  nauryz: {
   ask: {ru: ['Наурыз и здоровье', 'Как встретить Наурыз без вреда для здоровья: наурыз-коже, мясо, сладкое — на что обратить внимание при диабете, давлении или проблемах с желудком?'],
    kk: ['Наурыз және денсаулық', 'Наурызды денсаулыққа зиянсыз қалай тойлауға болады: наурыз көже, ет, тәтті — қант диабеті, қан қысымы не асқазан ауруы болса неге назар аудару керек?'],
    en: ['Nauryz and health', 'How can I enjoy Nauryz food — nauryz kozhe, meat, sweets — safely if I have diabetes, high blood pressure or stomach problems?']},
   active: d => d.getMonth() === 2 && d.getDate() >= 14 && d.getDate() <= 25,
   target: d => day(d.getFullYear(), 2, 21),
   fx: 'petals', colors: {dark: ['#ffffff', '#ffe08a', '#7fe3d4'], light: ['#f2b705', '#1aa59a', '#ffffff']},
   icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.2" opacity=".55"/><circle cx="12" cy="12" r="3" fill="#f2b705"/></svg>',
   card: ['#0b5e63', '#1aa59a', '#ffd86b'], emoji: '☀️',
   text: {
    ru: {before: n => `До Наурыза ${n} ${plural(n, 'день', 'дня', 'дней')}`, after: 'С праздником Наурыз!',
     cta: 'Встречайте весну здоровыми — запишитесь на профосмотр', fxOn: 'Включить цветы', fxOff: 'Выключить цветы'},
    kk: {before: n => `Наурыз мейрамына ${n} күн қалды`, after: 'Наурыз мейрамы құтты болсын!',
     cta: 'Көктемді денсаулықпен қарсы алыңыз — профилактикалық тексеруге жазылыңыз', fxOn: 'Гүлдерді қосу', fxOff: 'Гүлдерді өшіру'},
    en: {before: n => `${n} ${n === 1 ? 'day' : 'days'} to Nauryz`, after: 'Happy Nauryz!',
     cta: 'Welcome spring in good health — book a check-up', fxOn: 'Turn blossoms on', fxOff: 'Turn blossoms off'}
   }
  }
 };
 const POSTCARD = {
  ru: {send: 'Открытка близким', body: 'Желаю крепкого здоровья! Давай вместе запишемся на профосмотр — это быстро:', ready: 'Открытка сохранена — отправьте её близким.', share: 'Открытка от Carevigate'},
  kk: {send: 'Жақындарға ашықхат', body: 'Мықты денсаулық тілеймін! Профилактикалық тексеруге бірге жазылайық — бұл оңай:', ready: 'Ашықхат сақталды — жақындарыңызға жіберіңіз.', share: 'Carevigate ашықхаты'},
  en: {send: 'Card for loved ones', body: 'Wishing you good health! Let’s book our check-ups together — it only takes a minute:', ready: 'Card saved — send it to someone close.', share: 'A card from Carevigate'}
 };
 function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
 }
 function pick() {
  const forced = new URLSearchParams(location.search).get('season');
  if (forced === 'none') return null;
  if (forced && THEMES[forced]) return forced;
  const d = now();
  return Object.keys(THEMES).find(k => THEMES[k].active(d)) || null;
 }
 const id = pick();
 window.CarevigateSeason = Object.freeze({id, theme: id && THEMES[id]});
 if (!id) return;
 const theme = THEMES[id];
 root.classList.add('cv-season', 'cv-season-' + id);
 if (id === 'newyear') root.classList.add('cv-winter');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const OFF_KEY = 'cv-fx-off-' + id;
 const store = {get: () => { try { return localStorage.getItem(OFF_KEY) === '1' || (id === 'newyear' && localStorage.getItem('cv-snow-off') === '1'); } catch { return false; } },
  set: v => { try { v ? localStorage.setItem(OFF_KEY, '1') : (localStorage.removeItem(OFF_KEY), localStorage.removeItem('cv-snow-off')); } catch {} }};
 const lang = () => (['kk', 'en'].includes(root.lang) ? root.lang : 'ru');

 // ---- Falling particles: snow or petals ----
 let canvas = null, ctx = null, bits = [], frame = 0, last = 0, w = 0, h = 0, dpr = 1, checked = -1e9, busy = false, calm = false, lag = 0;
 const petals = theme.fx === 'petals';
 // Weak phones (few cores or little memory) get fewer flakes from the start.
 const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2;
 // Snowflakes are drawn once into small images (three crystal shapes per colour), then each frame only
 // stamps those images: no path building per flake, so dozens of flakes cost about as much as dots did.
 const SPRITE = 64, sprites = new Map();
 function crystal(g, kind, R) {
  // One arm, drawn six times at 60° steps: a straight spine with side branches, like a real ice crystal.
  for (let i = 0; i < 6; i++) {
   g.save(); g.rotate(i * Math.PI / 3);
   g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R);
   if (kind === 0) { // dendrite: two pairs of feathery branches
    for (const [at, len] of [[.42, .3], [.68, .22]]) { g.moveTo(0, -R * at); g.lineTo(-R * len, -R * (at + len * .9)); g.moveTo(0, -R * at); g.lineTo(R * len, -R * (at + len * .9)); }
   } else if (kind === 1) { // stellar plate: a small hexagon in the middle and a leaf at each tip
    g.moveTo(0, -R * .3); g.lineTo(R * .26, -R * .15);
    g.moveTo(0, -R * .62); g.lineTo(-R * .14, -R * .78); g.lineTo(0, -R * .95); g.lineTo(R * .14, -R * .78); g.closePath();
   } else { // fern: short twigs all along the arm
    for (const at of [.3, .5, .7]) { g.moveTo(0, -R * at); g.lineTo(-R * .16, -R * (at + .14)); g.moveTo(0, -R * at); g.lineTo(R * .16, -R * (at + .14)); }
   }
   g.stroke(); g.restore();
  }
 }
 function sprite(color, kind) {
  const key = color + kind;
  if (sprites.has(key)) return sprites.get(key);
  const c = document.createElement('canvas'); c.width = c.height = SPRITE;
  const g = c.getContext('2d'), R = SPRITE * .42;
  g.translate(SPRITE / 2, SPRITE / 2);
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = SPRITE * .06;
  // A soft glow, baked into the image once, so it costs nothing while falling.
  g.shadowColor = color; g.shadowBlur = SPRITE * .08;
  crystal(g, kind, R);
  g.shadowBlur = 0; g.fillStyle = color;
  g.beginPath(); g.arc(0, 0, SPRITE * .045, 0, 6.2832); g.fill();
  sprites.set(key, c);
  return c;
 }
 function size() {
  // Small flakes need no retina resolution: a lighter canvas keeps phones smooth.
  dpr = Math.min(devicePixelRatio || 1, weak ? 1.5 : 2);
  w = innerWidth; h = innerHeight;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const want = Math.max(6, Math.round(Math.min(petals ? 34 : 60, Math.round(w / (petals ? 40 : 24))) * (calm ? .5 : 1) * (weak ? .6 : 1)));
  while (bits.length < want) bits.push(bit(true));
  bits.length = want;
 }
 function bit(anywhere) {
  // Flakes: 9–26 px across; bigger ones are "closer", so they fall faster and are brighter.
  const r = petals ? 3 + Math.random() * 3.5 : 4.5 + Math.random() * Math.random() * 8.5;
  // Reduced motion: half as many flakes, falling at half speed, barely swaying.
  const slow = calm ? .45 : 1, still = calm ? .3 : 1;
  return {x: Math.random() * w, y: anywhere ? Math.random() * h : -24, r, vy: (petals ? 16 + Math.random() * 18 : 10 + r * 6 + Math.random() * 10) * slow,
   sway: (petals ? 20 + Math.random() * 30 : 8 + Math.random() * 18) * still, phase: Math.random() * 6.3,
   spin: (Math.random() - .5) * (petals ? 2.4 : 1.2), rot: Math.random() * 6.3, tilt: Math.random() * 6.3,
   a: petals ? .55 + Math.random() * .35 : .6 + (r - 4.5) / 8.5 * .35, c: Math.floor(Math.random() * 3)};
 }
 function draw(t) {
  frame = requestAnimationFrame(draw);
  // Slow drift looks the same at 30 fps; drawing every other frame halves the work.
  if (last && t - last < 30) return;
  const gap = t - (last || t), dt = Math.min(.08, gap / 1000); last = t;
  // A phone that cannot keep up (frames come late again and again) sheds a third of the flakes.
  if (gap > 70) { if (++lag > 12 && bits.length > 6) { bits.length = Math.max(6, Math.round(bits.length * .67)); lag = 0; } } else lag = Math.max(0, lag - 1);
  // The 3D building view is heavy on phones: rest the effect while any other canvas is on screen.
  // Only a large canvas actually on screen counts: pages keep hidden ones after you leave them.
  if (t - checked > 1000) { checked = t; busy = [...document.querySelectorAll('canvas:not(.cv-snow)')].some(onScreen); canvas.style.visibility = busy ? 'hidden' : ''; }
  if (busy) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const palette = theme.colors[root.dataset.theme === 'dark' ? 'dark' : 'light'];
  for (const b of bits) {
   b.y += b.vy * dt; b.phase += dt * .9; b.rot += b.spin * dt;
   const x = b.x + Math.sin(b.phase) * b.sway;
   if (b.y > h + 24) Object.assign(b, bit(false), {x: Math.random() * w});
   ctx.globalAlpha = b.a;
   const color = palette[b.c % palette.length];
   if (petals) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, b.y, b.r, b.r * .55, b.rot, 0, 6.2832); ctx.fill();
   } else {
    // Turn the flake and tip it a little (narrower one way, as if it tumbles), then stamp its image.
    b.tilt += dt * .7;
    const cos = Math.cos(b.rot) * dpr, sin = Math.sin(b.rot) * dpr, k = .7 + .3 * Math.abs(Math.cos(b.tilt)), d = b.r * 1.2;
    ctx.setTransform(cos * k, sin * k, -sin, cos, x * dpr, b.y * dpr);
    ctx.drawImage(sprite(color, b.c), -d, -d, d * 2, d * 2); // the crystal fills 84% of its image: its arms reach about r
   }
  }
  ctx.globalAlpha = 1;
 }
 function onScreen(el) {
  if (el.checkVisibility && !el.checkVisibility({visibilityProperty: true, opacityProperty: true})) return false;
  const r = el.getBoundingClientRect();
  return r.width > 160 && r.height > 160 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
 }
 function start() {
  if (canvas || store.get()) return;
  calm = reduced.matches;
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
  canvas?.remove(); canvas = null; ctx = null; bits = [];
 }
 document.addEventListener('visibilitychange', () => {
  if (!canvas) return;
  if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
  else if (!frame) { last = 0; frame = requestAnimationFrame(draw); }
 });
 reduced.addEventListener?.('change', () => { if (canvas) { stop(); start(); } });

 // ---- Greeting on the home page ----
 function headline(t) {
  const d = now(), target = theme.target(d), today = day(d.getFullYear(), d.getMonth(), d.getDate());
  if (today >= target) return t.after;
  const left = Math.round((target - today) / 864e5);
  return left <= 1 && t.eve ? t.eve : t.before(left);
 }
 function greet() {
  const host = document.querySelector('.legacy-onboarding-copy');
  if (!host) return;
  const l = lang(), t = theme.text[l];
  let box = host.querySelector('.cv-ny');
  if (box && box.dataset.lang === l) { syncButton(box, t); return; }
  box?.remove();
  box = document.createElement('div');
  box.className = 'cv-ny'; box.dataset.lang = l; box.setAttribute('data-no-translate', '');
  const href = window.CarevigatePages?.href?.('hospitals', 'visit') || '#';
  box.innerHTML = `<span class="cv-ny-tree" aria-hidden="true">${theme.icon}</span>` +
   '<span class="cv-ny-text"><strong></strong><a class="cv-ny-cta" data-page-link="booking"></a></span>' +
   '<span class="cv-ny-actions"><button type="button" class="cv-ny-card"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span></span></button>' +
   '<button type="button" class="cv-ny-snow" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M4.2 6.5l15.6 11M19.8 6.5l-15.6 11M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span></span></button></span>' +
   '<p class="cv-ny-status" role="status" aria-live="polite"></p>';
  box.querySelector('strong').textContent = headline(t);
  const cta = box.querySelector('.cv-ny-cta'); cta.href = href; cta.textContent = t.cta;
  cta.addEventListener('click', e => {
   if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !window.DentalDemo?.navigate) return;
   e.preventDefault(); window.DentalDemo.navigate('booking');
  });
  const card = box.querySelector('.cv-ny-card');
  card.querySelector('span').textContent = POSTCARD[l].send; card.title = POSTCARD[l].send;
  card.onclick = () => sendCard(l, t, box.querySelector('.cv-ny-status'));
  box.querySelector('.cv-ny-snow').onclick = () => {
   if (canvas) { stop(); store.set(true); } else { store.set(false); start(); }
   syncButton(box, t);
  };
  syncButton(box, t);
  host.prepend(box);
 }
 function syncButton(box, t) {
  const b = box.querySelector('.cv-ny-snow');
  const label = canvas ? t.fxOff : t.fxOn, span = b.querySelector('span'), pressed = String(Boolean(canvas));
  // Only touch what changed: the page observer below would otherwise wake on our own writes.
  if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed);
  if (span.textContent !== label) span.textContent = label;
  if (b.title !== label) b.title = label;
 }

 // ---- Postcard: an image to send to someone close ----
 function wrap(c, text, x, y, max, lh, dry) {
  const words = text.split(' '); let line = '';
  for (const word of words) {
   const test = line ? line + ' ' + word : word;
   if (c.measureText(test).width > max && line) { if (!dry) c.fillText(line, x, y); line = word; y += lh; } else line = test;
  }
  if (line && !dry) c.fillText(line, x, y);
  return y + lh;
 }
 const cardLink = () => (/^https:$/.test(location.protocol) ? location.origin : 'https://carevigate.com') + '/booking';
 function drawQR(c, text, x, y, size) {
  try {
   const q = window.qrcode(0, 'M'); q.addData(text); q.make();
   const n = q.getModuleCount(), m = size / n;
   c.fillStyle = '#ffffff'; c.fillRect(x - 10, y - 10, size + 20, size + 20);
   c.fillStyle = '#13233d';
   for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) c.fillRect(Math.floor(x + col * m), Math.floor(y + r * m), Math.ceil(m), Math.ceil(m));
   return true;
  } catch { return false; }
 }
 function drawCard(l, title, body) {
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), [deep, mid, accent] = theme.card;
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, deep); g.addColorStop(1, mid);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // Scattered particles in the theme's colours.
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
   c.globalAlpha = .15 + rnd() * .35; c.fillStyle = i % 3 ? '#ffffff' : accent;
   c.beginPath();
   if (petals) c.ellipse(rnd() * W, rnd() * H, 8 + rnd() * 12, 5 + rnd() * 6, rnd() * 6, 0, 6.2832);
   else c.arc(rnd() * W, rnd() * H, 3 + rnd() * 7, 0, 6.2832);
   c.fill();
  }
  c.globalAlpha = 1;
  // White card in the middle.
  c.fillStyle = '#ffffff';
  c.beginPath(); c.roundRect(90, 300, W - 180, 760, 48); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = '170px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  c.fillText(theme.emoji, W / 2, 270);
  // Shrink the text until title, body and address all fit inside the white card.
  const F = '"Segoe UI", Roboto, system-ui, -apple-system, sans-serif';
  const layout = (k, dry) => {
   c.fillStyle = deep; c.font = `800 ${Math.round(76 * k)}px ${F}`;
   let y = wrap(c, title, W / 2, 380 + 60 * k, W - 300, 88 * k, dry);
   c.fillStyle = '#33415c'; c.font = `500 ${Math.round(44 * k)}px ${F}`;
   return wrap(c, body, W / 2, y + 30 * k, W - 320, 60 * k, dry);
  };
  // A QR code under the wish opens the booking page straight from the phone camera.
  const Q = window.qrcode ? 210 : 0, BOTTOM = 1035;
  let k = 1;
  while (k > .6 && layout(k, true) + (Q ? Q + 120 : 70 * k) > BOTTOM) k -= .05;
  const y = layout(k, false);
  let urlY = Math.min(1010, Math.max(y + 40, 960));
  if (Q) {
   const top = y + Math.max(28, (BOTTOM - y - Q - 92) / 2);
   if (drawQR(c, cardLink(), W / 2 - Q / 2, top, Q)) urlY = top + Q + 68;
  }
  c.fillStyle = mid; c.font = `700 ${Math.round(56 * Math.max(k, .8))}px ${F}`;
  c.fillText('carevigate.com', W / 2, urlY);
  c.fillStyle = 'rgba(255,255,255,.92)'; c.font = '600 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.fillText('Carevigate', W / 2, H - 120);
  c.globalAlpha = .75; c.font = '400 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.fillText(({ru: 'Запись к врачу и путь до кабинета', kk: 'Дәрігерге жазылу және кабинетке дейінгі жол', en: 'Book a doctor and find the room'})[l], W / 2, H - 70);
  c.globalAlpha = 1;
  return cv;
 }
 async function shareImage(cv, name, title, text, status, ready) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = new File([blob], name, {type: 'image/png'});
  if (navigator.canShare?.({files: [file]})) {
   try { await navigator.share({files: [file], title, text}); return; }
   catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  status.textContent = ready;
 }
 function sendCard(l, t, status) {
  const p = POSTCARD[l];
  return shareImage(drawCard(l, t.after, p.body), `carevigate-${id}.png`, p.share, `${t.after} ${p.body} ${location.origin}/`, status, p.ready);
 }

 // ---- Year in review on "My visits" (15 Dec – 14 Jan) ----
 const RECAP = {
  ru: {title: y => `Ваш ${y} год в Carevigate`, sent: plural0('заявка', 'заявки', 'заявок'), visits: plural0('визит', 'визита', 'визитов'), clinics: plural0('клиника', 'клиники', 'клиник'),
   wish: y => `Пусть ${y + 1} будет годом здоровья!`, share: 'Поделиться', note: 'Видно только вам. Считаются ваши заявки и записи за год.',
   body: (y, a, v, c) => `Мой ${y} в Carevigate: ${a} ${plural(a, 'запись', 'записи', 'записей')} к врачу, ${c} ${plural(c, 'клиника', 'клиники', 'клиник')}. А когда ваш последний профосмотр?`},
  kk: {title: y => `Сіздің Carevigate-тегі ${y} жылыңыз`, sent: 'өтінім', visits: 'қабылдау', clinics: () => 'клиника',
   wish: y => `${y + 1} жыл денсаулық жылы болсын!`, share: 'Бөлісу', note: 'Тек өзіңізге көрінеді. Жыл ішіндегі өтінімдеріңіз бен жазылуларыңыз есептеледі.',
   body: (y, a, v, c) => `Менің Carevigate-тегі ${y} жылым: дәрігерге ${a} жазылу, ${c} клиника. Сіз профилактикалық тексеруден соңғы рет қашан өттіңіз?`},
  en: {title: y => `Your ${y} with Carevigate`, sent: 'requests', visits: 'visits', clinics: n => (n === 1 ? 'clinic' : 'clinics'),
   wish: y => `Here’s to a healthy ${y + 1}!`, share: 'Share', note: 'Only you can see this. It counts your requests and visits this year.',
   body: (y, a, v, c) => `In ${y} I booked ${a} doctor ${a === 1 ? 'visit' : 'visits'} with Carevigate at ${c} ${c === 1 ? 'clinic' : 'clinics'}. When was your last check-up?`}
 };
 function plural0(one, few, many) { return n => plural(n, one, few, many); }
 function recapWindow(d = now()) {
  const m = d.getMonth(), dd = d.getDate();
  if (m === 11 && dd >= 15) return d.getFullYear();
  if (m === 0 && dd <= 14) return d.getFullYear() - 1;
  return new URLSearchParams(location.search).get('season') === 'newyear' ? (m === 11 ? d.getFullYear() : d.getFullYear() - 1) : 0;
 }
 function mountRecap(host, appointments) {
  const year = id === 'newyear' && recapWindow();
  if (!year || !host || !Array.isArray(appointments)) return;
  const mine = appointments.filter(a => String(a.confirmedDate || a.requestedDate || '').startsWith(year + '-'));
  if (!mine.length) return;
  const l = lang(), r = RECAP[l];
  const sent = mine.length;
  const visits = mine.filter(a => a.status === 'confirmed' || a.status === 'completed').length;
  const clinics = new Set(mine.map(a => a.clinicId || a.clinicName)).size;
  const box = document.createElement('section');
  box.className = 'cv-recap'; box.setAttribute('data-no-translate', ''); box.setAttribute('aria-label', r.title(year));
  box.innerHTML = `<div class="cv-recap-head"><span aria-hidden="true">🎄</span><h3></h3></div><div class="cv-recap-stats">${[sent, visits, clinics].map(() => '<div><b></b><small></small></div>').join('')}</div><p class="cv-recap-wish"></p><div class="cv-recap-foot"><button type="button" class="cv-ny-card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span></button><small></small></div><p class="cv-ny-status" role="status" aria-live="polite"></p>`;
  box.querySelector('h3').textContent = r.title(year);
  const cells = box.querySelectorAll('.cv-recap-stats div');
  [[sent, r.sent], [visits, r.visits], [clinics, r.clinics]].forEach(([n, word], i) => {
   const label = typeof word === 'function' ? word(n) : word;
   cells[i].querySelector('b').textContent = n; cells[i].querySelector('small').textContent = label;
  });
  box.querySelector('.cv-recap-wish').textContent = r.wish(year);
  box.querySelector('.cv-recap-foot small').textContent = r.note;
  const btn = box.querySelector('button'); btn.querySelector('span').textContent = r.share;
  btn.onclick = () => {
   const body = r.body(year, sent, visits, clinics);
   shareImage(drawCard(l, r.title(year), body), `carevigate-${year}.png`, r.title(year), `${body} ${location.origin}/`, box.querySelector('.cv-ny-status'), POSTCARD[l].ready);
  };
  host.prepend(box);
 }
 window.CarevigateRecap = Object.freeze({mount: mountRecap});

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
