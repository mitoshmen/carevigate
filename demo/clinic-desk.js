(() => {
  "use strict";
  let dialog, clinics = [], ownerMode = false, epoch = 0, selected = "", filter = "requested", refreshEpoch = 0, currentSchedule = null, deskView = "requests";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const states = { requested: "Ожидает подтверждения", confirmed: "Подтверждено", cancelled: "Отменено", completed: "Завершено" };
  async function api(path, method = "GET", body) {
    const r = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  const status = message => { if (dialog?.open) dialog.querySelector("[data-desk-status]").textContent = message; };
  function ownerMarkup(d) {
    return `<p>Выдавайте доступ только после проверки представителя и договорённости с клиникой. Аккаунт сотрудника должен быть уже зарегистрирован. Роль пациента или врача не даёт доступ менеджера автоматически.</p>
      <form data-desk-search><label>Найти сотрудника по имени или ID<input class="input" name="q" required maxlength="80"></label><button class="button secondary">Найти</button></form>
      <form data-desk-grant><label>Аккаунт сотрудника<select class="input" name="userId" required data-desk-users><option value="">Сначала найдите сотрудника</option></select></label>
      <label>Клиника<select class="input" name="clinicId" required><option value="">Выберите клинику</option>${d.clinics.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>
      <label>Основание выдачи доступа<input class="input" name="reason" required minlength="3" maxlength="300" placeholder="Проверены полномочия представителя"></label>
      <label class="check-row"><input type="checkbox" name="authorityChecked" required><span>Полномочия сотрудника и согласие клиники проверены.</span></label><button class="button">Выдать доступ менеджера</button></form>
      ${!d.clinics.length ? '<p class="notice">Сначала добавьте и подключите организацию в разделе владельца «Клиники и заявки пациентов».</p>' : ""}
      <h3>Расписания организаций</h3>${d.clinics.map(c=>`<button type="button" class="button secondary" data-owner-schedule="${esc(c.id)}">Расписание · ${esc(c.name)}</button>`).join("")}
      <h3>Доступ сотрудников</h3>${d.managers.map(m => `<article class="desk-card"><strong>${esc(m.name || m.userId)}</strong><p>${esc(m.clinicName)} · ${m.active ? "Доступ открыт" : "Доступ отозван"}</p>${m.active ? `<button class="button secondary" data-desk-revoke data-user="${esc(m.userId)}" data-clinic="${esc(m.clinicId)}">Отозвать доступ</button>` : ""}</article>`).join("") || "<p>Менеджеры пока не назначены.</p>"}
      <h3>Журнал действий</h3>${d.audit.map(a => `<p class="small">${esc(new Date(a.createdAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }))} · ${esc(a.action)}<br>Исполнитель: ${esc(a.actor)} · Объект: ${esc(a.referenceId)}${a.reason ? "<br>" + esc(a.reason) : ""}</p>`).join("") || "<p>Действий пока нет.</p>"}`;
  }
  function rowsMarkup(rows) {
    const visible = rows.filter(a => filter === "all" || a.status === filter);
    return visible.map(a => `<article class="desk-card"><div class="desk-card-heading"><h3>${esc(a.name)}</h3><span class="desk-state">${states[a.status] || esc(a.status)}</span></div>
      ${a.providerKey ? `<p class="small">Врач: ${esc(currentSchedule?.providers.find(p=>p.id===a.providerKey)?.name||'Указан в расписании')} · ${esc(a.durationMinutes)} мин.</p>` : ''}${a.status==='confirmed'?`<p class="small">${a.attendanceConfirmed?'Пациент подтвердил, что придёт':'Ожидаем подтверждения пациента'}</p>`:''}${a.status==='confirmed'&&a.lateMinutes?`<p class="desk-late" role="note">Опаздывает примерно на ${Number(a.lateMinutes)} мин${a.lateReportedAt?` · сообщил в ${esc(new Date(a.lateReportedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Almaty'}))}`:''}</p>`:''}<p>Контакт: <a href="tel:${esc(a.phone.replace(/[^+\d]/g, ""))}">${esc(a.phone)}</a></p>
      <p>${a.status === "requested" ? "Желаемое время" : "Время визита"}: ${esc(a.confirmedDate || a.requestedDate)} · ${esc(a.confirmedTime || a.requestedTime)} <span class="small">Алматы, UTC+5</span></p>
      ${a.status === "requested" ? `<form data-desk-confirm="${esc(a.id)}">${currentSchedule ? `<label>Врач<select class="input" name="providerId" required><option value="">Выберите врача</option>${currentSchedule.providers.filter(p=>p.active).map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label>Услуга<select class="input" name="serviceId" required><option value="">Выберите услугу</option>${currentSchedule.services.filter(p=>p.active).map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · ${p.durationMinutes} мин.</option>`).join('')}</select></label>`:''}<div class="desk-form-grid"><label>Согласованная дата<input class="input" type="date" name="date" value="${esc(a.requestedDate)}" required></label><label>Время<input class="input" type="time" name="time" value="${esc(a.requestedTime)}" required></label></div><label class="check-row"><input type="checkbox" required><span>Время согласовано с пациентом и доступно в расписании клиники.</span></label><button class="button">Подтвердить запись</button></form>` : ""}
      <div class="actions">${a.status === "confirmed" ? `<button class="button secondary" data-desk-action="completed" data-id="${esc(a.id)}">Отметить визит завершённым</button>` : ""}${["requested", "confirmed"].includes(a.status) ? `<button class="text-button" data-desk-action="cancelled" data-id="${esc(a.id)}">Отменить запись</button>` : ""}</div></article>`).join("") || "<p>В этой категории записей пока нет.</p>";
  }
  function movesMarkup(moves) {
    if (!moves?.length) return "";
    return `<section><h3>Запросы переноса · ${moves.length}</h3>${moves.map(m => `<article class="desk-card"><strong>${esc(m.name)}</strong><p>Было: ${esc(m.previousDate)} · ${esc(m.previousTime)}<br>Запрошено: ${esc(m.date)} · ${esc(m.time)} (Алматы)</p><form data-desk-move="${esc(m.id)}"><label>Решение<select class="input" name="decision"><option value="approved">Подтвердить новое время</option><option value="declined">Оставить прежнее время</option></select></label><label class="check-row"><input type="checkbox" required><span>Решение согласовано; при подтверждении новое время доступно.</span></label><button class="button secondary">Сохранить решение</button></form></article>`).join("")}</section>`;
  }
  async function load() {
    const n = ++epoch, host = dialog.querySelector("[data-desk-body]");
    host.textContent = "Загрузка…";
    try {
      if (ownerMode) {
        const d = await api("/api/owner/clinic-desk");
        if (n !== epoch || !dialog.open) return;
        host.innerHTML = ownerMarkup(d); bindOwner(host); organizeOwner(host); return;
      }
      const d = await api("/api/clinic-desk");
      if (n !== epoch || !dialog.open) return;
      clinics = d.clinics;
      if (!clinics.length) { host.textContent = "Доступ не выдан или отозван. Обратитесь к владельцу Carevigate. Самостоятельный выбор роли не открывает кабинет клиники."; return; }
      selected = clinics.some(c => c.id === selected) ? selected : clinics[0].id;
      const [result, scheduleData] = await Promise.all([
        api(`/api/clinic-desk/${encodeURIComponent(selected)}/appointments`),
        api(`/api/clinic-desk/${encodeURIComponent(selected)}/schedule`)
      ]);
      if (n !== epoch || !dialog.open) return;
      currentSchedule = scheduleData.configuration || null;
      const requested = result.appointments.filter(a=>a.status==='requested').length;
      host.innerHTML = `<div class="clinic-workspace"><aside class="clinic-sidebar" aria-label="Разделы кабинета клиники"><p class="clinic-eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО</p><label>Клиника<select class="input" data-desk-clinic>${clinics.map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><nav><button class="clinic-nav" data-desk-view="requests" aria-pressed="${deskView==='requests'}">Заявки и визиты <span>${requested}</span></button><button class="clinic-nav" data-clinic-crm="${esc(selected)}">CRM · Клиенты и задачи</button><button class="clinic-nav" data-desk-schedule>Врачи и расписание</button><button class="clinic-nav" data-desk-view="delivery" aria-pressed="${deskView==='delivery'}">Уведомления</button><button class="clinic-nav" data-desk-view="pilot" aria-pressed="${deskView==='pilot'}">Подготовка к пилоту</button></nav><p class="small">Только ваша организация. Доступ к снимкам и медицинским документам не выдаётся этим кабинетом.</p></aside><section class="clinic-main" data-desk-main></section></div>`;
      host.querySelector('[data-desk-clinic]').onchange=e=>{selected=e.target.value;status('');load();};
      host.querySelector('[data-desk-schedule]').onclick=()=>window.CarevigateSchedule?.open(selected);
      const renderView = async () => {
        const main=host.querySelector('[data-desk-main]');
        host.querySelectorAll('[data-desk-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.deskView===deskView)));
        if(deskView==='delivery') {
          main.innerHTML='<p class="clinic-eyebrow">ПОДКЛЮЧЕНИЯ</p><h3>Уведомления пациентам</h3><p>Проверяем настройки каналов…</p>';
          try {
            const d=await api('/api/notifications');
            if(n!==epoch||!dialog.open||deskView!=='delivery')return;
            const cfg=d.configured||{};
            main.innerHTML=`<p class="clinic-eyebrow">ПОДКЛЮЧЕНИЯ</p><h3>Уведомления пациентам</h3><p>Подтверждение записи, изменения и напоминание за час используют выбранный пациентом канал.</p><div class="clinic-channel"><strong>Email · Resend</strong><span>${cfg.email?'Параметры заданы — нужна проверка доставки':'Не настроен'}</span><p>Владелец подключает купленный домен, DNS, адрес отправителя и серверный ключ. Затем проверяется доставка. Ключи сотрудникам не показываются.</p></div><div class="clinic-channel"><strong>Telegram</strong><span>${cfg.telegram?'Параметры заданы — нужна проверка доставки':'Не настроен'}</span><p>Нужны серверный токен бота, привязка Telegram пациентом и его согласие. Вход через Telegram сам по себе не включает напоминания.</p></div><p class="notice">Наличие настроек не гарантирует получение сообщения. До пилота проверяем отправку на тестовом аккаунте, перенос и отмену, а также работу обработчика без сна сервера.</p><p>Пока канал не проверен, менеджер согласует визит по телефону. Запись сохраняется независимо от доставки.</p>`;
          } catch(e) { if(n===epoch&&dialog.open&&deskView==='delivery'){main.textContent='Не удалось проверить настройки. '+e.message;} }
          return;
        }
        if(deskView==='pilot') {
          main.innerHTML=`<p class="clinic-eyebrow">ПЕРВЫЙ ЗАПУСК</p><h3>Подготовка клиники к пилоту</h3><ol class="clinic-checklist"><li><strong>Согласовать условия.</strong> Ответственный сотрудник, сценарии, договор и основания обработки данных.</li><li><strong>Настроить кабинет.</strong> Контакты, врачи, услуги, часы и доступ менеджеров выдаёт владелец.</li><li><strong>Пройти тестовую запись.</strong> Заявка, контакт в CRM, подтверждение, перенос и отмена.</li><li><strong>Проверить выбранный канал.</strong> Подтверждение и напоминание на согласованном тестовом аккаунте.</li><li><strong>Начать небольшой пилот.</strong> Фиксировать время ответа, ошибки и замечания менеджера.</li></ol><div class="clinic-channel"><strong>Рентген-ИИ · отдельное исследование</strong><p>Модуль не готов к клиническому применению. Нужны законные данные, врачебная разметка, обучение, независимая проверка и определение регуляторных требований. Он не входит в организационный пилот.</p></div><p>Установка на компьютер не нужна: кабинет работает в браузере. Для показа не загружайте реальные снимки или базу пациентов.</p>`;
          return;
        }
        main.innerHTML=`<p class="clinic-eyebrow">ЕЖЕДНЕВНАЯ РАБОТА</p><h3>Заявки и визиты</h3><p>Здесь согласуется время приёма. В CRM — контакт с пациентом, ответственный и задачи.</p><div class="desk-kpis" aria-label="По последним 200 заявкам"><span>Новых: ${requested}</span><span>Подтверждено: ${result.appointments.filter(a=>a.status==='confirmed').length}</span><span>Подтвердили приход: ${result.appointments.filter(a=>a.status==='confirmed'&&a.attendanceConfirmed).length}</span></div><label class="clinic-filter">Показать<select class="input" data-desk-filter>${[['requested','Новые заявки'],['confirmed','Подтверждённые'],['completed','Завершённые'],['cancelled','Отменённые'],['all','Все записи']].map(([v,t])=>`<option value="${v}" ${filter===v?'selected':''}>${t}</option>`).join('')}</select></label><p class="small">Последние 200 заявок. Отправку уведомлений проверяйте в отдельном разделе; статус записи сохраняется и без отправки.</p>${movesMarkup(result.reschedules)}<div data-desk-rows>${rowsMarkup(result.appointments)}</div>`;
        main.querySelector('[data-desk-filter]').onchange=e=>{filter=e.target.value;main.querySelector('[data-desk-rows]').innerHTML=rowsMarkup(result.appointments);bindRows(main);};
        bindRows(main);
      };
      host.querySelectorAll('[data-desk-view]').forEach(b=>b.onclick=()=>{deskView=b.dataset.deskView;renderView();});
      await renderView();
    } catch (e) { if (n === epoch && dialog.open) host.textContent = e.message; }
  }
  async function change(button, path, method, body, message) {
    const n = epoch; button.disabled = true; status("Сохраняем…");
    try { await api(path, method, body); if (dialog.open && n === epoch) { await load(); status(message); } }
    catch (e) { if (dialog.open && n === epoch) status(e.message); }
    finally { if (button.isConnected) button.disabled = false; }
  }
  function bindRows(host) {
    host.querySelectorAll("[data-desk-move]").forEach(f => f.onsubmit = e => {
      e.preventDefault(); if (!f.reportValidity()) return;
      change(f.querySelector("button"), `/api/clinic-desk/${selected}/reschedules/${f.dataset.deskMove}`, "POST",
        { decision: f.elements.decision.value, availabilityConfirmed: true }, "Решение по переносу сохранено.");
    });
    host.querySelectorAll("[data-desk-confirm]").forEach(f => f.onsubmit = e => {
      e.preventDefault(); if (!f.reportValidity()) return;
      change(f.querySelector("button"), `/api/clinic-desk/${selected}/appointments/${f.dataset.deskConfirm}`, "PATCH",
        { status: "confirmed", date: f.elements.date.value, time: f.elements.time.value, ...(currentSchedule?{providerId:f.elements.providerId.value,serviceId:f.elements.serviceId.value}:{}) }, "Запись подтверждена. Пациент увидит актуальное время в кабинете.");
    });
    host.querySelectorAll("[data-desk-action]").forEach(b => b.onclick = () => {
      if (!confirm(b.dataset.deskAction === "cancelled" ? "Отменить эту запись? Напоминание о визите больше не будет отправлено." : "Отметить состоявшийся визит завершённым?")) return;
      change(b, `/api/clinic-desk/${selected}/appointments/${b.dataset.id}`, "PATCH", { status: b.dataset.deskAction }, "Статус записи обновлён.");
    });
  }
  function bindOwner(host) {
    host.querySelectorAll('[data-owner-schedule]').forEach(b=>b.onclick=()=>window.CarevigateSchedule?.open(b.dataset.ownerSchedule,true));
    host.querySelector("[data-desk-search]").onsubmit = async e => {
      e.preventDefault(); const f = e.currentTarget, n = epoch, b = f.querySelector("button"); b.disabled = true;
      try {
        const d = await api("/api/owner/users?q=" + encodeURIComponent(f.elements.q.value));
        if (n !== epoch || !dialog.open) return;
        host.querySelector("[data-desk-users]").innerHTML = '<option value="">Выберите аккаунт</option>' + d.users.map(u => `<option value="${esc(u.id)}">${esc(u.name || "Без имени")} · ${esc(u.id)}</option>`).join("");
        status(d.users.length ? "Выберите найденный аккаунт и клинику." : "Аккаунтов не найдено. Сотрудник должен сначала зарегистрироваться.");
      } catch (e) { if (n === epoch) status(e.message); } finally { if (b.isConnected) b.disabled = false; }
    };
    host.querySelector("[data-desk-grant]").onsubmit = e => {
      e.preventDefault(); const f = e.currentTarget; if (!f.reportValidity()) return;
      change(f.querySelector("button"), "/api/owner/clinic-desk", "PUT", {
        userId: f.elements.userId.value, clinicId: f.elements.clinicId.value, active: true,
        reason: f.elements.reason.value, authorityChecked: f.elements.authorityChecked.checked,
      }, "Доступ выдан. Сотрудник увидит кабинет после обновления аккаунта.");
    };
    host.querySelectorAll("[data-desk-revoke]").forEach(b => b.onclick = () => {
      if (!confirm("Отозвать доступ сотрудника к заявкам этой клиники?")) return;
      change(b, "/api/owner/clinic-desk", "PUT", { userId: b.dataset.user, clinicId: b.dataset.clinic, active: false,
        reason: "Доступ отозван владельцем", authorityChecked: true }, "Доступ отозван.");
    });
  }
  function organizeOwner(host) {
    const intro=document.createElement('p');intro.className='notice';intro.textContent='Вы управляете подключением и доступом. CRM открывается отдельной кнопкой в панели владельца; кабинет менеджера доступен только назначенным сотрудникам.';
    const nodes=[...host.children];host.replaceChildren(intro);
    let group=document.createElement('details');group.className='clinic-owner-group';group.open=true;
    group.innerHTML='<summary>Назначить менеджера</summary>';host.append(group);
    for(const node of nodes){
      if(node.tagName==='H3'){group=document.createElement('details');group.className='clinic-owner-group';const summary=document.createElement('summary');summary.textContent=node.textContent;group.append(summary);host.append(group);}
      else group.append(node);
    }
  }
  function open(owner = false) {
    if (dialog?.open) return;
    ownerMode = owner;
    deskView = "requests";
    if (!dialog) {
      dialog = document.createElement("dialog"); dialog.id = "clinic-desk-dialog"; dialog.className = "account-dialog clinic-desk-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => { if (dialog.open) return; epoch++; dialog.replaceChildren(); if (!document.querySelector("dialog[open]")) document.body.classList.remove("section-menu-open"); });
    }
    dialog.classList.toggle("clinic-manager-workspace", !owner);
    dialog.innerHTML = `<button class="control account-close" aria-label="Закрыть">×</button><h2>${owner ? "Клиники · Доступ менеджеров" : "Кабинет клиники"}</h2><button class="text-button" data-desk-refresh>Обновить</button><p role="status" aria-live="polite" data-desk-status></p><div data-desk-body></div>`;
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.querySelector("[data-desk-refresh]").onclick = () => { status(""); load(); };
    dialog.showModal(); document.body.classList.add("section-menu-open"); load();
  }
  function mount() {
    const account = document.querySelector("#account-content"), profile = document.querySelector("[data-account-profile-inline]"), owner = account?.querySelector("[data-owner-panel]")?.parentElement;
    if (owner && !owner.querySelector("[data-desk-owner]")) {
      const b = document.createElement("button"); b.type = "button"; b.className = "button secondary full"; b.dataset.deskOwner = "";
      b.textContent = "Клиники · Доступ менеджеров"; owner.append(b);
    }
    const target = profile || account;
    if (target && clinics.length && !target.querySelector("[data-desk-open]")) {
      const b = document.createElement("button"); b.type = "button"; b.className = "button secondary full"; b.dataset.deskOpen = "";
      b.textContent = "Кабинет клиники"; target.append(b);
      const crm=document.createElement('button');crm.type='button';crm.className='button secondary full';crm.dataset.deskCrm='';crm.textContent='CRM клиники · Клиенты и задачи';target.append(crm);
    }
  }
  async function refreshAccess() {
    const n = ++refreshEpoch;
    clinics = []; document.querySelectorAll("[data-desk-open], [data-desk-crm]").forEach(b => b.remove());
    if (!window.DentalAccount?.current()?.profile) return;
    try { const d = await api("/api/clinic-desk"); if (n === refreshEpoch) { clinics = Array.isArray(d.clinics) ? d.clinics : []; mount(); } } catch { /* No privileges are inferred from a local role. */ }
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-desk-open]")) open();
    if (e.target.closest('[data-desk-crm]') && clinics.length) {
      if(clinics.length===1)window.CarevigateCrm?.open(clinics[0].id);
      else open();
    }
    if (e.target.closest("[data-desk-owner]")) open(true);
  });
  document.addEventListener('carevigate-schedule-updated',()=>{if(dialog?.open&&!ownerMode)load();});
  document.addEventListener("dental-account-profile", refreshAccess);
  document.addEventListener("dental-account-logout", () => { refreshEpoch++; clinics = []; dialog?.close(); document.querySelectorAll("[data-desk-open], [data-desk-crm]").forEach(b => b.remove()); });
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  window.CarevigateClinicDesk = { open, refreshAccess, isManager: () => Array.isArray(clinics) && clinics.length > 0 };
  refreshAccess();
})();
