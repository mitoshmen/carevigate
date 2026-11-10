(() => {
  'use strict';
  const KEY = 'dentalx-symptom-diary-v1';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const today = () => {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Qyzylorda',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    return ['year','month','day'].map(k => parts.find(p => p.type === k).value).join('-');
  };
  const triggers = ['Без явной причины','Холодное','Горячее','Жевание','Сладкое','Ночью'];
  let entries = [], persist = false, storageError = '', dialog;
  function valid(e) {
    return e && typeof e.id === 'string' && e.id.length <= 80 && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isFinite(Date.parse(e.date)) && new Date(e.date).toISOString().slice(0,10) === e.date && e.date <= today() && Number.isInteger(e.pain) && e.pain >= 0 && e.pain <= 10 && typeof e.area === 'string' && e.area.length <= 100 && typeof e.note === 'string' && e.note.length <= 600 && Array.isArray(e.triggers) && e.triggers.every(t => triggers.includes(t));
  }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved?.version === 1 && Array.isArray(saved.entries) && saved.entries.length <= 90 && saved.entries.every(valid)) { entries = saved.entries; persist = true; }
  } catch { storageError = 'Не удалось прочитать сохранённый дневник. Новые записи можно вести в этом окне.'; }
  function save() {
    storageError = '';
    try {
      if (persist) localStorage.setItem(KEY, JSON.stringify({version:1,entries}));
      else localStorage.removeItem(KEY);
      return true;
    } catch {
      storageError = 'Браузер не разрешил изменить сохранённые данные. Текущие записи доступны в памяти страницы. Скачайте сводку; ранее сохранённые данные могут оставаться в браузере.';
      return false;
    }
  }
  const ordered = () => [...entries].sort((a,b) => a.date.localeCompare(b.date));
  function download() {
    const text = ['Dental X AI — дневник самочувствия','Все оценки и жалобы записаны пользователем. Это не вывод ИИ и не диагноз.','Дата выгрузки: '+today(),'',...ordered().map(e => `${e.date} · интенсивность ${e.pain}/10\nМесто: ${e.area || 'не указано'}\nКогда беспокоит: ${e.triggers.join(', ') || 'не указано'}\nЗаметка: ${e.note || 'нет'}`),'','Вопросы для приёма:','• Что может вызывать описанные ощущения?','• Какие обследования нужны?','• При каких изменениях обращаться раньше?'].join('\n\n');
    const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'Dental-X-AI-symptom-diary.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function history() {
    const host = dialog.querySelector('[data-diary-history]');
    const sorted = ordered(), days = new Set(entries.map(e => e.date)).size;
    host.innerHTML = `<div class="diary-overview"><strong>Записей: ${entries.length} · Дней: ${days}</strong><span>Оценки пациента от 0 до 10, не оценка состояния зубов</span></div>${!entries.length ? '<p class="diary-empty">Записей пока нет. Начните с того, что чувствуете сегодня — даже если ничего не болит.</p>' : `<div class="diary-chart" aria-label="Интенсивность по записям; последние 14 записей">${sorted.slice(-14).map(e => `<div class="diary-chart-item"><span>${e.pain}</span><div class="diary-chart-track"><i style="height:${Math.max(3,e.pain*10)}%"></i></div><small>${esc(e.date.slice(5))}</small></div>`).join('')}</div><p class="small">Показано записей: ${Math.min(14,entries.length)}. Высота столбика — ваша оценка ощущений; изменение графика не подтверждает улучшение или ухудшение заболевания.</p><ol class="diary-history">${sorted.reverse().map(e => `<li><div class="diary-entry-head"><strong>${esc(e.date)} · ${e.pain}/10</strong><button class="button secondary" type="button" data-diary-delete="${esc(e.id)}" aria-label="Удалить запись за ${esc(e.date)}">Удалить</button></div><p>${esc(e.area || 'Место не указано')}</p><p class="small">${esc(e.triggers.join(' · ') || 'Причина не отмечена')}</p>${e.note ? `<p class="diary-note">${esc(e.note)}</p>` : ''}</li>`).join('')}</ol>`}`;
    dialog.querySelector('[data-diary-export]').disabled = !entries.length;
    dialog.querySelector('[data-diary-clear]').disabled = !entries.length && !persist;
    host.querySelectorAll('[data-diary-delete]').forEach(b => b.onclick = () => { entries = entries.filter(e => e.id !== b.dataset.diaryDelete); save(); history(); status(storageError || 'Запись удалена.'); });
  }
  function status(text) { dialog.querySelector('[data-diary-status]').textContent = text; }
  function open() {
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'symptom-diary-dialog'; dialog.setAttribute('aria-labelledby','symptom-diary-title');
      dialog.addEventListener('close', () => dialog.replaceChildren()); document.body.append(dialog);
    }
    dialog.innerHTML = `<header class="diary-heading"><div><span class="eyebrow">Для вашего следующего приёма</span><h2 id="symptom-diary-title">Дневник самочувствия</h2></div><button type="button" class="icon-button" data-diary-close aria-label="Закрыть">×</button></header><p>Запишите, что и когда беспокоит. История поможет объяснить ощущения стоматологу, а сводку можно взять на приём.</p><p class="diary-privacy">Дневник не отправляется на сервер, ИИ или врачу. По умолчанию записи живут до обновления страницы. Сохранение на устройстве включается отдельно; данные будут доступны другим пользователям этого браузера. При выходе из аккаунта дневник очищается. <a href="./privacy.html" target="_blank" rel="noopener">Конфиденциальность</a></p><label class="diary-save"><input type="checkbox" data-diary-persist ${persist?'checked':''}>Разрешаю сохранять мой дневник в этом браузере</label><form data-diary-form><div class="diary-grid"><label>Дата<input class="input" name="date" type="date" max="${today()}" value="${today()}" required></label><label>Интенсивность ощущений: <output data-diary-score>0</output>/10<input name="pain" type="range" min="0" max="10" step="1" value="0"><span class="small">0 — не беспокоит · 10 — максимально сильные ощущения</span></label></div><label>Где беспокоит<input class="input" name="area" maxlength="100" placeholder="Например: снизу справа, точный зуб не знаю"></label><fieldset><legend>Когда беспокоит</legend><div class="diary-triggers">${triggers.map(t => `<label><input type="checkbox" name="trigger" value="${esc(t)}">${esc(t)}</label>`).join('')}</div></fieldset><label>Что изменилось или что хотите сказать врачу<textarea class="input" name="note" maxlength="600" placeholder="Как долго, постоянно или временами, что изменилось с прошлого раза"></textarea></label><button class="button full" type="submit">Добавить запись</button></form><p role="status" aria-live="polite" data-diary-status></p><div class="diary-actions"><button type="button" class="button secondary" data-diary-export>Скачать сводку для врача</button><button type="button" class="button secondary" data-diary-clear>Удалить весь дневник</button></div><section data-diary-history aria-label="История самочувствия"></section><p class="diary-urgent">При затруднении дыхания или глотания обращайтесь за экстренной помощью. При сильном отёке или нарастающей боли свяжитесь со стоматологом без ожидания следующей записи. Дневник не определяет срочность и не заменяет осмотр.</p>`;
    dialog.querySelector('[data-diary-close]').onclick = () => dialog.close();
    const form = dialog.querySelector('form');
    form.elements.pain.oninput = () => { dialog.querySelector('output').textContent = form.elements.pain.value; };
    dialog.querySelector('[data-diary-persist]').onchange = e => { persist = e.target.checked; save(); status(storageError || (persist ? 'Дневник сохраняется только в этом браузере.' : 'Сохранение отключено. Текущие записи остаются в памяти страницы.')); };
    form.onsubmit = e => {
      e.preventDefault(); if (!form.reportValidity()) return;
      if (entries.length >= 90) { status('Достигнут предел 90 записей. Скачайте сводку и удалите ненужные записи.'); return; }
      const entry = {id:crypto.randomUUID(), date:form.elements.date.value, pain:Number(form.elements.pain.value), area:form.elements.area.value.trim(), note:form.elements.note.value.trim(), triggers:[...form.querySelectorAll('[name=trigger]:checked')].map(c => c.value)};
      if (!valid(entry)) { status('Проверьте дату и интенсивность. Будущую дату выбрать нельзя.'); return; }
      entries.push(entry); save(); history(); form.reset(); form.elements.date.value = today(); dialog.querySelector('output').textContent = '0'; status(storageError || 'Запись добавлена. Сводку можно скачать и показать врачу.');
    };
    dialog.querySelector('[data-diary-export]').onclick = download;
    dialog.querySelector('[data-diary-clear]').onclick = () => {
      if (!window.confirm('Удалить все записи дневника из этого браузера? Это нельзя отменить.')) return;
      entries = []; persist = false; dialog.querySelector('[data-diary-persist]').checked = false; save(); history(); status(storageError || 'Дневник очищен.');
    };
    history(); status(storageError); if (!dialog.open) dialog.showModal();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-symptom-diary]')) { e.preventDefault(); open(); } });
  document.addEventListener('dental-account-logout', () => { entries=[]; persist=false; save(); dialog?.close(); });
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) { entries=[]; persist=false; dialog?.close(); } });
  function mount() {
    const main = document.getElementById('main');
    if (!main || main.querySelector('[data-symptom-diary]')) return;
    const tools = window.DentalWorkspaceTools?.(main, "patient"); if (!tools) return;
    const b = document.createElement('button'); b.type='button'; b.className='button secondary symptom-diary-entry'; b.dataset.symptomDiary=''; b.textContent='Дневник самочувствия';
    const image = main.querySelector('[data-image-review]'); if (image) image.after(b); else tools.prepend(b);
  }
  new MutationObserver(mount).observe(document.getElementById('app'), {childList:true,subtree:true}); mount();
})();
