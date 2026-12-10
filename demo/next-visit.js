// "Your next visit" card on the home page: when and where, how to get there, and a way to
// send the details to a relative who is coming along. Shown only to a signed-in patient.
(() => {
  'use strict';
  if (window.DENTALX_DEMO_SINGLE_FILE) return;
  const lang = () => window.DentalDemo?.getState().lang || document.documentElement.lang || 'kk';
  const t = (ru, kk, en) => ({ru, kk, en})[lang()] || ru;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const almatyDay = (offset = 0) => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(Date.now() + offset * 864e5));
  const locale = () => ({kk: 'kk-KZ', en: 'en-GB'})[lang()] || 'ru-RU';
  let visits = null, loading = null, owner = null;

  // The visit a patient should see first: the soonest one still ahead, confirmed before requested.
  function pick(list) {
    const today = almatyDay();
    const when = a => a.status === 'confirmed' && a.confirmedDate ? {date: a.confirmedDate, time: (a.confirmedTime || '').slice(0, 5), confirmed: true} : {date: a.requestedDate, time: (a.requestedTime || '').slice(0, 5), confirmed: false};
    return list
      .filter(a => ['confirmed', 'requested', 'pending'].includes(a.status))
      .map(a => ({a, ...when(a)}))
      .filter(v => v.date && v.date >= today)
      .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0] || null;
  }
  function dayWord(date, time) {
    if (date === almatyDay()) return t('Сегодня', 'Бүгін', 'Today') + (time ? ', ' + time : '');
    if (date === almatyDay(1)) return t('Завтра', 'Ертең', 'Tomorrow') + (time ? ', ' + time : '');
    const d = new Intl.DateTimeFormat(locale(), {timeZone: 'UTC', day: 'numeric', month: 'long', weekday: 'short'}).format(new Date(date + 'T00:00:00Z'));
    return d + (time ? ', ' + time : '');
  }
  function shareText(v) {
    const a = v.a;
    return [a.clinicName, dayWord(v.date, v.time), a.clinicAddress, a.service].filter(Boolean).join('\n') + '\n' + location.origin + '/visits';
  }
  async function share(v, button) {
    const text = shareText(v);
    try {
      if (navigator.share) { await navigator.share({title: t('Визит к врачу', 'Дәрігерге сапар', 'Doctor visit'), text}); return; }
      await navigator.clipboard.writeText(text);
      button.textContent = t('Скопировано', 'Көшірілді', 'Copied');
      setTimeout(() => { if (button.isConnected) button.textContent = t('Поделиться', 'Бөлісу', 'Share'); }, 2000);
    } catch (e) { if (e?.name !== 'AbortError') button.textContent = t('Не удалось', 'Болмады', 'Failed'); }
  }
  function card(v) {
    const a = v.a, visitAt = v.confirmed && /^\d{2}:\d{2}$/.test(v.time) ? `${v.date}T${v.time}:00+05:00` : '';
    const el = document.createElement('section');
    el.className = 'cv-next-visit' + (v.date === almatyDay() ? ' is-today' : '');
    el.dataset.nextVisit = a.id;
    el.innerHTML = `<div class="cv-next-visit-head"><span class="eyebrow">${esc(t('Ваш следующий визит', 'Келесі сапарыңыз', 'Your next visit'))}</span>${v.confirmed ? '' : `<span class="cv-next-visit-wait">${esc(t('Ждёт подтверждения', 'Растауды күтуде', 'Awaiting confirmation'))}</span>`}</div>
      <strong class="cv-next-visit-when">${esc(dayWord(v.date, v.time))}</strong>
      <p class="cv-next-visit-where">${esc(a.clinicName)}${a.service ? ' · ' + esc(a.service) : ''}${a.clinicAddress ? `<br><span>${esc(a.clinicAddress)}</span>` : ''}</p>
      <div class="cv-next-visit-actions"><button type="button" class="button" data-nv-route>${esc(t('Как добраться', 'Қалай жетуге болады', 'Directions'))}</button><button type="button" class="button secondary" data-nv-share>${esc(t('Поделиться', 'Бөлісу', 'Share'))}</button><a class="text-button" href="/visits" data-page-link="visits">${esc(t('Подробнее', 'Толығырақ', 'Details'))}</a></div>`;
    el.querySelector('[data-nv-route]').onclick = () => window.CvClinicRoute?.open({clinicId: a.clinicId, name: a.clinicName, address: a.clinicAddress, visitAt});
    el.querySelector('[data-nv-share]').onclick = e => share(v, e.currentTarget);
    return el;
  }
  async function load() {
    const user = window.DentalAccount?.current?.();
    if (!user) { visits = null; owner = null; return; }
    if (owner === user.id && visits) return;
    loading ||= fetch('/api/booking/appointments', {cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout?.(12000)})
      .then(r => r.ok ? r.json() : {appointments: []})
      .then(d => { visits = Array.isArray(d.appointments) ? d.appointments : []; owner = user.id; })
      .catch(() => {})
      .finally(() => { loading = null; });
    await loading;
  }
  let drawing = false;
  async function draw() {
    const home = document.querySelector('.cv-home-actions');
    document.querySelectorAll('[data-next-visit]').forEach(n => { if (!home || !n.isConnected || n.nextElementSibling !== home) n.remove(); });
    if (!home || drawing) return;
    drawing = true;
    try {
      await load();
      const v = visits && pick(visits), there = home.previousElementSibling?.matches?.('[data-next-visit]') ? home.previousElementSibling : null;
      if (!v || !home.isConnected) { there?.remove(); return; }
      const fresh = card(v);
      if (there && there.outerHTML === fresh.outerHTML) return;
      there?.remove();
      home.before(fresh);
    } finally { drawing = false; }
  }
  let queued = false;
  const soon = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };
  const app = document.getElementById('app');
  if (app) new MutationObserver(m => { if (m.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && !n.matches?.('[data-next-visit]')))) soon(); }).observe(app, {childList: true, subtree: true});
  document.addEventListener('dental-account-profile', () => { visits = null; soon(); });
  document.addEventListener('dental-account-logout', () => { visits = null; owner = null; document.querySelectorAll('[data-next-visit]').forEach(n => n.remove()); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { visits = null; soon(); } });
  soon();
  window.CvNextVisit = {pick, refresh: () => { visits = null; soon(); }};
})();
