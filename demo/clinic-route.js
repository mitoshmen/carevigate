// Directions to a clinic: a Qaida map with the route drawn on our page when the
// site has a Qaida browser key, and links to 2GIS, Google Maps and Yandex Maps always.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const lang = () => (document.documentElement.lang || 'ru').slice(0, 2);
  const T = {
    title: ['Как добраться', 'Getting there', 'Қалай жетуге болады'],
    drive: ['На машине', 'By car', 'Көлікпен'],
    walk: ['Пешком', 'On foot', 'Жаяу'],
    build: ['Построить маршрут от меня', 'Route from my location', 'Менен бағыт салу'],
    locating: ['Определяем, где вы…', 'Finding your location…', 'Орныңызды анықтаймыз…'],
    noGeo: ['Не удалось узнать ваше местоположение. Разрешите доступ к геопозиции или откройте маршрут в приложении ниже.', 'Could not get your location. Allow location access or open the route in an app below.', 'Орныңызды анықтау мүмкін болмады. Геолокацияға рұқсат беріңіз немесе төмендегі қолданбада ашыңыз.'],
    mapFail: ['Карта сейчас недоступна. Откройте маршрут в приложении ниже.', 'The map is unavailable now. Open the route in an app below.', 'Карта қазір қолжетімсіз. Бағытты төмендегі қолданбада ашыңыз.'],
    apps: ['Открыть маршрут в приложении', 'Open the route in an app', 'Бағытты қолданбада ашу'],
    min: ['мин', 'min', 'мин'],
    km: ['км', 'km', 'км'],
    traffic: ['из них пробки', 'traffic', 'кептеліс'],
    close: ['Закрыть', 'Close', 'Жабу'],
    noMap: ['Маршрут откроется в приложении карт на вашем телефоне.', 'The route opens in a map app on your phone.', 'Бағыт телефоныңыздағы карта қолданбасында ашылады.'],
  };
  const t = k => T[k][Math.max(0, ['ru', 'en', 'kk'].indexOf(lang()))];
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
  /** Same rules as the server, for visits typed by hand that have no clinic id. */
  function links(name, address, point) {
    if (point) {
      const [lon, lat] = point;
      return {twoGis: `https://2gis.kz/directions/points/%7C${lon}%2C${lat}`, google: `https://www.google.com/maps/dir/?api=1&destination=${lat}%2C${lon}`, yandex: `https://yandex.kz/maps/?rtext=~${lat}%2C${lon}&rtt=auto`};
    }
    const q = encodeURIComponent([name, address].filter(Boolean).join(', '));
    return {twoGis: `https://2gis.kz/search/${q}`, google: `https://www.google.com/maps/dir/?api=1&destination=${q}`, yandex: `https://yandex.kz/maps/?text=${q}`};
  }
  const position = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error('geo'));
    navigator.geolocation.getCurrentPosition(p => resolve([p.coords.longitude, p.coords.latitude]), reject, {enableHighAccuracy: true, timeout: 12000, maximumAge: 60000});
  });
  function shell() {
    let d = document.getElementById('clinic-route-dialog');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'clinic-route-dialog';
      d.className = 'account-dialog cv-route-dialog';
      d.setAttribute('aria-labelledby', 'clinic-route-title');
      document.body.append(d);
    }
    return d;
  }
  let map = null;
  async function open({clinicId = '', name = '', address = ''} = {}) {
    const d = shell();
    let info = {name, address, point: null, links: links(name, address, null)};
    d.innerHTML = `<button type="button" class="control account-close" data-close aria-label="${esc(t('close'))}">×</button>
      <h2 id="clinic-route-title">${esc(t('title'))}</h2>
      <p class="cv-route-place"><strong data-name>${esc(name)}</strong><br><span data-address>${esc(address)}</span></p>
      <div class="cv-route-map-block" data-map-block hidden>
        <div class="cv-route-modes" role="group" aria-label="${esc(t('title'))}">
          <button type="button" class="button secondary" data-mode="drive" aria-pressed="true">${esc(t('drive'))}</button>
          <button type="button" class="button secondary" data-mode="walk" aria-pressed="false">${esc(t('walk'))}</button>
        </div>
        <button type="button" class="button" data-build>${esc(t('build'))}</button>
        <div class="cv-route-map" data-map></div>
      </div>
      <p class="cv-route-status" role="status" data-status></p>
      <p class="small" data-apps-title>${esc(t('apps'))}</p>
      <div class="actions cv-route-apps" data-apps></div>`;
    const $ = s => d.querySelector(s);
    const status = msg => { $('[data-status]').textContent = msg || ''; };
    const paintLinks = () => {
      const l = info.links;
      $('[data-apps]').innerHTML = [['2GIS', l.twoGis], ['Google Maps', l.google], ['Яндекс Карты', l.yandex]]
        .map(([label, href]) => `<a class="button secondary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`).join('');
    };
    paintLinks();
    $('[data-close]').onclick = () => d.close();
    d.addEventListener('close', () => { try { map?.remove?.(); } catch {} map = null; }, {once: true});
    if (!d.open) d.showModal();
    if (clinicId) {
      try {
        const r = await fetch('/api/route/clinic/' + encodeURIComponent(clinicId), {cache: 'no-store'});
        if (r.ok) { info = await r.json(); $('[data-name]').textContent = info.name; $('[data-address]').textContent = info.address; paintLinks(); }
      } catch {}
    }
    const cfg = await config();
    if (!cfg.map || !cfg.browserKey) { status(t('noMap')); return; }
    $('[data-map-block]').hidden = false;
    let mode = 'drive';
    d.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      mode = b.dataset.mode;
      d.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      if (map) build();
    });
    let from = null;
    async function build() {
      const button = $('[data-build]');
      button.disabled = true;
      try {
        if (!from) { status(t('locating')); from = await position(); }
      } catch { status(t('noGeo')); button.disabled = false; return; }
      try {
        await loadQaida();
        if (!d.open) return;
        if (!map) {
          map = new window.qaida.Map($('[data-map]'), {key: cfg.browserKey, lang: lang() === 'kk' ? 'kk' : 'ru', cooperativeGestures: true});
          await map.ready;
        }
        const to = info.point || [info.name, info.address].filter(Boolean).join(', ');
        const route = await map.route(from, to, {mode});
        const minutes = Math.max(1, Math.round(route.duration / 60)), km = (Math.round(route.distance / 100) / 10).toLocaleString(lang());
        const delay = Math.round((route.delay || 0) / 60);
        status(`${km} ${t('km')} · ${minutes} ${t('min')}${delay > 0 ? ` (${t('traffic')} ${delay} ${t('min')})` : ''}`);
      } catch { status(t('mapFail')); }
      finally { button.disabled = false; }
    }
    $('[data-build]').onclick = build;
  }
  window.CvClinicRoute = {open, links};
})();
