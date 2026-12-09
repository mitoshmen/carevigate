// Directions to a clinic on a Qaida map, in a sheet that slides up on phones.
// With the visit time it also says when to leave, and offers the way inside the building.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const lang = () => (document.documentElement.lang || 'ru').slice(0, 2);
  const T = {
    title: ['Как добраться', 'Getting there', 'Қалай жетуге болады'],
    drive: ['На машине', 'By car', 'Көлікпен'],
    walk: ['Пешком', 'On foot', 'Жаяу'],
    build: ['Построить маршрут', 'Show the route', 'Бағыт салу'],
    rebuild: ['Обновить маршрут', 'Update the route', 'Бағытты жаңарту'],
    hint: ['Покажем путь от того места, где вы сейчас. Понадобится доступ к геопозиции.', 'We route from where you are now. Location access is needed.', 'Қазір тұрған жеріңізден бағыт саламыз. Геолокацияға рұқсат керек.'],
    locating: ['Определяем, где вы…', 'Finding your location…', 'Орныңызды анықтаймыз…'],
    routing: ['Строим маршрут…', 'Building the route…', 'Бағыт салынуда…'],
    noGeo: ['Не получилось узнать, где вы. Разрешите доступ к геопозиции в настройках браузера и попробуйте ещё раз.', 'We could not get your location. Allow location access in your browser settings and try again.', 'Орныңызды анықтау мүмкін болмады. Браузер баптауларында геолокацияға рұқсат беріп, қайталап көріңіз.'],
    mapFail: ['Карта сейчас недоступна. Адрес клиники указан выше — попробуйте позже.', 'The map is unavailable now. The clinic address is above — please try later.', 'Карта қазір қолжетімсіз. Клиника мекенжайы жоғарыда — кейінірек қайталаңыз.'],
    notFound: ['Не удалось найти здание по адресу клиники. Позвоните в клинику и уточните адрес.', 'We could not find the building at this address. Please call the clinic to check it.', 'Мекенжай бойынша ғимарат табылмады. Клиникаға қоңырау шалып нақтылаңыз.'],
    tooFar: ['Слишком далеко для такого маршрута. Попробуйте «На машине».', 'Too far for this kind of route. Try “By car”.', 'Бұл бағыт үшін тым алыс. «Көлікпен» таңдаңыз.'],
    farAway: ['Вы сейчас примерно в {d} км от клиники — похоже, в другом городе. Маршрут построим, когда будете в городе клиники. Адрес указан выше.', 'You are about {d} km from the clinic — probably in another city. Open the route once you are in the clinic’s city. The address is above.', 'Сіз клиникадан шамамен {d} км қашықтасыз — басқа қалада болуыңыз мүмкін. Клиника қаласына келгенде бағыт саламыз. Мекенжай жоғарыда.'],
    routeFail: ['Маршрут не построился. Если вы сейчас в другом городе, откройте его, когда будете рядом с клиникой. Адрес указан выше.', 'The route could not be built. If you are in another city, open it once you are near the clinic. The address is above.', 'Бағыт салынбады. Басқа қалада болсаңыз, клиникаға жақын болғанда ашыңыз. Мекенжай жоғарыда.'],
    noMap: ['Карта маршрута скоро появится. Адрес клиники указан выше.', 'The route map is coming soon. The clinic address is shown above.', 'Бағыт картасы жақында қосылады. Клиника мекенжайы жоғарыда.'],
    min: ['мин', 'min', 'мин'],
    h: ['ч', 'h', 'сағ'],
    km: ['км', 'km', 'км'],
    m: ['м', 'm', 'м'],
    traffic: ['пробки +', 'traffic +', 'кептеліс +'],
    leaveBy: ['Выйдите в {t}, чтобы прийти за 10 минут до приёма', 'Leave at {t} to arrive 10 minutes early', 'Қабылдауға 10 минут ерте келу үшін {t} шығыңыз'],
    late: ['Приём скоро — выходите сейчас и предупредите клинику, если опаздываете', 'Your visit is soon — leave now and call the clinic if you are late', 'Қабылдау жақын — қазір шығыңыз, кешіксеңіз клиникаға хабарлаңыз'],
    inside: ['Дальше — путь до кабинета внутри', 'Next: the way to the room inside', 'Әрі қарай — ішіндегі кабинетке жол'],
    close: ['Закрыть', 'Close', 'Жабу'],
  };
  const t = k => T[k][Math.max(0, ['ru', 'en', 'kk'].indexOf(lang()))];
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let configPromise, loader;
  const config = () => configPromise ||= fetch('/api/route/config', {cache: 'no-store'}).then(r => r.ok ? r.json() : {map: false}).catch(() => ({map: false}));
  function loadQaida() {
    return loader ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://maps.qaida.io/js/v1/qaida-maps.js';
      s.async = true;
      s.onload = () => window.qaida?.ready ? window.qaida.ready.then(resolve, reject) : reject(Error('qaida'));
      s.onerror = () => { loader = null; reject(Error('qaida')); };
      document.head.append(s);
    });
  }
  const position = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error('geo'));
    navigator.geolocation.getCurrentPosition(p => resolve([p.coords.longitude, p.coords.latitude]), reject, {enableHighAccuracy: true, timeout: 12000, maximumAge: 60000});
  });
  const icon = {
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    car: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16h14M6.5 16v2.5M17.5 16v2.5M4 16v-3.2l1.8-4.6A2 2 0 0 1 7.7 7h8.6a2 2 0 0 1 1.9 1.2l1.8 4.6V16"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/></svg>',
    walk: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4.5" r="1.8"/><path d="m10 21 2.2-6.2L15 17v4M8 12.5l2.4-4.3 3.4.8 2.2 3.5M12.2 14.8l1.4-5.4"/></svg>',
    door: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3.5 21h17"/><circle cx="14.5" cy="12" r=".9"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4v.1"/></svg>',
  };
  function shell() {
    let d = document.getElementById('clinic-route-dialog');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'clinic-route-dialog';
      d.className = 'cv-route-sheet';
      d.setAttribute('aria-labelledby', 'clinic-route-title');
      d.addEventListener('click', e => { if (e.target === d) close(d); });
      d.addEventListener('cancel', e => { e.preventDefault(); close(d); });
      document.body.append(d);
    }
    return d;
  }
  function close(d) {
    if (!d.open || d.classList.contains('is-closing')) return;
    if (reduced()) return d.close();
    d.classList.add('is-closing');
    setTimeout(() => { d.classList.remove('is-closing'); d.close(); }, 220);
  }
  const fmtMin = s => {
    const m = Math.max(1, Math.round(s / 60));
    return m < 60 ? `${m} ${t('min')}` : `${Math.floor(m / 60)} ${t('h')} ${m % 60 ? `${m % 60} ${t('min')}` : ''}`.trim();
  };
  const fmtDist = m => m < 1000 ? `${Math.round(m / 10) * 10} ${t('m')}` : `${(Math.round(m / 100) / 10).toLocaleString(lang())} ${t('km')}`;
  /** Visit time is Almaty time (UTC+5) as the clinic confirmed it. */
  function leaveAdvice(visitAt, seconds) {
    const at = Date.parse(visitAt || '');
    if (!Number.isFinite(at)) return '';
    const leave = at - seconds * 1000 - 10 * 60000;
    if (at < Date.now() || at - Date.now() > 24 * 3600000) return '';
    if (leave <= Date.now()) return t('late');
    const time = new Date(leave).toLocaleTimeString(lang() === 'en' ? 'en-GB' : 'ru-RU', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty'});
    return t('leaveBy').replace('{t}', time);
  }
  let map = null;
  async function open({clinicId = '', name = '', address = '', visitAt = '', point = null} = {}) {
    const d = shell();
    // A place without a clinic page (a pharmacy) comes with its own [lon, lat].
    let info = {name, address, point: Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) ? point : null};
    d.innerHTML = `<div class="cv-route-card" tabindex="-1" autofocus>
      <span class="cv-route-grip" aria-hidden="true"></span>
      <button type="button" class="cv-route-close" data-close aria-label="${esc(t('close'))}">×</button>
      <p class="cv-route-eyebrow" id="clinic-route-title">${esc(t('title'))}</p>
      <div class="cv-route-place"><span class="cv-route-pin">${icon.pin}</span><div><strong data-name>${esc(name)}</strong><span data-address>${esc(address)}</span></div></div>
      <div class="cv-route-body" data-body hidden>
        <div class="cv-route-seg" role="radiogroup" aria-label="${esc(t('title'))}" data-mode-value="drive">
          <span class="cv-route-thumb" aria-hidden="true"></span>
          <button type="button" role="radio" aria-checked="true" data-mode="drive">${icon.car}<span>${esc(t('drive'))}</span></button>
          <button type="button" role="radio" aria-checked="false" data-mode="walk">${icon.walk}<span>${esc(t('walk'))}</span></button>
        </div>
        <div class="cv-route-map-wrap" data-map-wrap><div class="cv-route-map" data-map></div><div class="cv-route-skeleton" aria-hidden="true"></div></div>
        <div class="cv-route-result" data-result hidden aria-live="polite"></div>
        <button type="button" class="cv-route-cta" data-build><span class="cv-route-spinner" aria-hidden="true"></span><span data-build-label>${esc(t('build'))}</span></button>
        <p class="cv-route-hint" data-hint>${esc(t('hint'))}</p>
      </div>
      <div class="cv-route-alert" role="status" data-alert hidden></div>
      ${clinicId ? `<button type="button" class="cv-route-inside" data-inside>${icon.door}<span>${esc(t('inside'))}</span><span aria-hidden="true">→</span></button>` : ''}
    </div>`;
    const $ = s => d.querySelector(s);
    const alertBox = msg => { const a = $('[data-alert]'); a.hidden = !msg; a.innerHTML = msg ? `${icon.alert}<span>${esc(msg)}</span>` : ''; };
    $('[data-close]').onclick = () => close(d);
    $('[data-inside]')?.addEventListener('click', () => { close(d); window.EmQadam?.openRoute?.(clinicId); });
    d.addEventListener('close', () => { try { map?.remove?.(); } catch {} map = null; }, {once: true});
    if (!d.open) d.showModal();
    if (clinicId) {
      try {
        const r = await fetch('/api/route/clinic/' + encodeURIComponent(clinicId), {cache: 'no-store'});
        if (r.ok) { info = await r.json(); $('[data-name]').textContent = info.name; $('[data-address]').textContent = info.address; }
      } catch {}
    }
    const cfg = await config();
    if (!d.open) return;
    if (!cfg.map || !cfg.browserKey) { alertBox(t('noMap')); return; }
    $('[data-body]').hidden = false;
    let mode = 'drive', from = null, busy = false;
    const seg = $('.cv-route-seg');
    d.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      if (mode === b.dataset.mode) return;
      mode = b.dataset.mode;
      seg.dataset.modeValue = mode;
      d.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      if (map) build();
    });
    const setBusy = (on, label) => {
      busy = on;
      const b = $('[data-build]');
      b.disabled = on; b.classList.toggle('is-busy', on);
      $('[data-build-label]').textContent = label || (map ? t('rebuild') : t('build'));
    };
    const fail = msg => { alertBox(msg); $('[data-map-wrap]').classList.remove('is-loading'); setBusy(false); };
    async function build() {
      if (busy) return;
      alertBox('');
      setBusy(true, t('locating'));
      try { from = await position(); } catch { if (!from) return fail(t('noGeo')); }
      if (Array.isArray(info.point) && from) {
        const [a, b] = from, [c, e] = info.point, rad = Math.PI / 180;
        const km = 6371 * 2 * Math.asin(Math.sqrt(Math.sin((e - b) * rad / 2) ** 2 + Math.cos(b * rad) * Math.cos(e * rad) * Math.sin((c - a) * rad / 2) ** 2));
        if (km > 80) { $('[data-map-wrap]').classList.remove('is-open', 'is-loading'); return fail(t('farAway').replace('{d}', String(Math.round(km / 10) * 10))); }
      }
      const wrap = $('[data-map-wrap]');
      wrap.classList.add('is-open', 'is-loading');
      $('[data-hint]').hidden = true;
      setBusy(true, t('routing'));
      try {
        await loadQaida();
        if (!d.open) return;
        if (!map) {
          let mapError = null;
          map = new window.qaida.Map($('[data-map]'), {key: cfg.browserKey, lang: lang() === 'kk' ? 'kk' : 'ru', cooperativeGestures: true, theme: document.documentElement.dataset.theme === 'light' ? 'nature' : 'night'});
          await new Promise(done => {
            const timer = setTimeout(done, 10000);
            map.on('load', () => { clearTimeout(timer); done(); });
            map.on('error', e => { mapError = e?.code || 'error'; clearTimeout(timer); done(); });
          });
          if (mapError && ['denied', 'serverKey', 'badKey', 'key', 'origin'].includes(mapError)) throw Object.assign(Error('map'), {code: mapError});
          // The panel is still sliding open when the map starts: follow its size so the canvas fills it.
          const fit = () => { try { map?.maplibre?.resize(); } catch {} };
          if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);
          fit();
        }
        // Qaida refuses coordinates with more than 6 decimals ("points"); phone GPS and geocoders give 14.
        const six = p => Array.isArray(p) ? p.map(n => Math.round(n * 1e6) / 1e6) : p;
        // No point from our server: look the address up ourselves. The clinic's name confuses
        // Qaida's geocoder, and a looked-up point must be shortened too before routing.
        if (!Array.isArray(info.point)) {
          const found = await map.geocode(info.address || info.name);
          if (!Array.isArray(found?.point)) throw Object.assign(Error('notFound'), {code: 'notFound'});
          info.point = six(found.point);
        }
        const route = await map.route(six(from), six(info.point), {mode});
        wrap.classList.remove('is-loading');
        const delay = Math.round((route.delay || 0) / 60), advice = leaveAdvice(visitAt, route.duration);
        const res = $('[data-result]');
        res.innerHTML = `<div class="cv-route-eta"><strong>${esc(fmtMin(route.duration))}</strong><span>${esc(fmtDist(route.distance))}</span>${delay > 0 ? `<em>${esc(t('traffic'))}${delay} ${esc(t('min'))}</em>` : ''}</div>${advice ? `<p class="cv-route-leave">${esc(advice)}</p>` : ''}`;
        res.hidden = false;
        res.classList.remove('is-in'); void res.offsetWidth; res.classList.add('is-in');
        setBusy(false);
      } catch (e) {
        const code = e?.code || '';
        console.warn('[route]', code || 'failed');
        if (['denied', 'serverKey', 'badKey', 'key', 'origin'].includes(code)) {
          try { map?.remove?.(); } catch {}
          map = null;
          $('[data-map-wrap]').classList.remove('is-open');
          $('[data-body]').hidden = true;
          return fail(t('mapFail'));
        }
        $('[data-map-wrap]').classList.remove('is-open');
        fail(code === 'notFound' ? t('notFound') : /30|distance|far/i.test(String(e?.message)) && mode === 'walk' ? t('tooFar') : t('routeFail'));
      }
    }
    $('[data-build]').onclick = build;
  }
  window.CvClinicRoute = {open};
})();
