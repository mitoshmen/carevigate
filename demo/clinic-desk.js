(() => {
  "use strict";
  let dialog, clinics = [], ownerMode = false, epoch = 0, selected = "", filter = "requested", refreshEpoch = 0, currentSchedule = null;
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
      ${a.providerKey ? `<p class="small">Врач: ${esc(currentSchedule?.providers.find(p=>p.id===a.providerKey)?.name||'Указан в расписании')} · ${esc(a.durationMinutes)} мин.</p>` : ''}${a.status==='confirmed'?`<p class="small">${a.attendanceConfirmed?'Пациент подтвердил, что придёт':'Ожидаем подтверждения пациента'}</p>`:''}<p>Контакт: <a href="tel:${esc(a.phone.replace(/[^+\d]/g, ""))}">${esc(a.phone)}</a></p>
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
        host.innerHTML = ownerMarkup(d); bindOwner(host); return;
      }
      const d = await api("/api/clinic-desk");
      if (n !== epoch || !dialog.open) return;
      clinics = d.clinics;
      if (!clinics.length) { host.textContent = "Доступ не выдан или отозван. Обратитесь к владельцу Carevigate. Самостоятельный выбор роли не открывает кабинет клиники."; return; }
      selected = clinics.some(c => c.id === selected) ? selected : clinics[0].id;
      const result = await api(`/api/clinic-desk/${encodeURIComponent(selected)}/appointments`);
      const scheduleData = await api(`/api/clinic-desk/${encodeURIComponent(selected)}/schedule`);
      currentSchedule = scheduleData.configuration || null;
      if (n !== epoch || !dialog.open) return;
      host.innerHTML = `<p>Заявки и контакты только вашей клиники. Снимки и медицинские документы здесь недоступны.</p><label>Организация<select class="input" data-desk-clinic>${clinics.map(c => `<option value="${esc(c.id)}" ${selected === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
        <button type="button" class="button secondary" data-clinic-crm="${esc(selected)}">CRM · Клиенты и задачи</button><button type="button" class="button secondary" data-desk-schedule>Врачи, услуги и рабочие часы</button><div class="desk-kpis" aria-label="По последним 200 заявкам"><span>Новых: ${result.appointments.filter(a=>a.status==='requested').length}</span><span>Подтверждено: ${result.appointments.filter(a=>a.status==='confirmed').length}</span><span>Подтвердили приход: ${result.appointments.filter(a=>a.status==='confirmed'&&a.attendanceConfirmed).length}</span></div><label>Показать<select class="input" data-desk-filter>${[["requested", "Новые заявки"], ["confirmed", "Подтверждённые"], ["completed", "Завершённые"], ["cancelled", "Отменённые"], ["all", "Все записи"]].map(([v, t]) => `<option value="${v}" ${filter === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <p class="small">Показаны последние 200 заявок. Подтверждение и напоминание отправятся автоматически только при подключённом канале и согласии пациента. Статус записи сохраняется и без уведомлений.</p>${movesMarkup(result.reschedules)}<div data-desk-rows>${rowsMarkup(result.appointments)}</div>`;
      host.querySelector("[data-desk-clinic]").onchange = e => { selected = e.target.value; status(""); load(); };
      host.querySelector("[data-desk-filter]").onchange = e => {
        filter = e.target.value; host.querySelector("[data-desk-rows]").innerHTML = rowsMarkup(result.appointments); bindRows(host);
      };
      host.querySelector('[data-desk-schedule]').onclick=()=>window.CarevigateSchedule?.open(selected);
      bindRows(host);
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
  function open(owner = false) {
    if (dialog?.open) return;
    ownerMode = owner;
    if (!dialog) {
      dialog = document.createElement("dialog"); dialog.id = "clinic-desk-dialog"; dialog.className = "account-dialog clinic-desk-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => { if (dialog.open) return; epoch++; dialog.replaceChildren(); document.body.classList.remove("section-menu-open"); });
    }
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
      b.textContent = "Кабинет клиники · Заявки пациентов"; target.append(b);
    }
  }
  async function refreshAccess() {
    const n = ++refreshEpoch;
    clinics = []; document.querySelectorAll("[data-desk-open]").forEach(b => b.remove());
    if (!window.DentalAccount?.current()?.profile) return;
    try { const d = await api("/api/clinic-desk"); if (n === refreshEpoch) { clinics = d.clinics; mount(); } } catch { /* No privileges are inferred from a local role. */ }
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-desk-open]")) open();
    if (e.target.closest("[data-desk-owner]")) open(true);
  });
  document.addEventListener('carevigate-schedule-updated',()=>{if(dialog?.open&&!ownerMode)load();});
  document.addEventListener("dental-account-profile", refreshAccess);
  document.addEventListener("dental-account-logout", () => { refreshEpoch++; clinics = []; dialog?.close(); document.querySelectorAll("[data-desk-open]").forEach(b => b.remove()); });
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  window.CarevigateClinicDesk = { open, refreshAccess };
  refreshAccess();
})();
