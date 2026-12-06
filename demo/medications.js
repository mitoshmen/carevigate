(() => {
  "use strict";
  // Medicine on a schedule: today's doses to tick off, courses to add, and the
  // reminder at each time by the channels the patient switched on.
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let dialog = null, epoch = 0, editing = null;
  async function api(path, method = "GET", body) {
    const r = await fetch(path, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw Error("Войдите в аккаунт, чтобы настроить напоминания.");
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dot = d => (d || "").split("-").reverse().join(".");
  const status = (t, n) => { if (n === epoch && dialog?.open) dialog.querySelector("[data-meds-status]").textContent = t; };

  function todayMarkup(list) {
    if (!list.length) return '<p class="small">На сегодня приёмов нет.</p>';
    const done = list.filter(x => x.taken).length;
    return `<p class="meds-progress">Принято сегодня: ${done} из ${list.length}</p><div class="meds-today">${list.map(x => `<label class="meds-dose${x.taken ? " is-taken" : ""}${!x.taken && x.due ? " is-due" : ""}"><input type="checkbox" data-med-take="${esc(x.id)}" data-time="${esc(x.time)}" ${x.taken ? "checked" : ""}><span class="meds-time">${esc(x.time)}</span><span class="meds-what"><b>${esc(x.name)}</b>${x.dose ? `<small>${esc(x.dose)}</small>` : ""}${x.who ? `<small>${esc(x.who)}</small>` : ""}</span><span class="meds-mark">${x.taken ? "Принято" : x.due ? "Пора" : ""}</span></label>`).join("")}</div>`;
  }
  function formMarkup(m, members) {
    const times = m?.times?.length ? m.times : ["09:00"];
    return `<form class="meds-form" data-meds-form><h3>${m ? "Изменить" : "Добавить лекарство"}</h3><div class="form-grid"><label>Название<input class="input" name="name" maxlength="80" required value="${esc(m?.name || "")}" placeholder="Например, Амоксициллин"></label><label>Доза (по желанию)<input class="input" name="dose" maxlength="60" value="${esc(m?.dose || "")}" placeholder="1 таблетка после еды"></label></div><fieldset class="meds-times"><legend>Время приёма (Алматы)</legend><div data-meds-times>${times.map(t => `<span class="meds-time-row"><input class="input" type="time" name="time" required value="${esc(t)}"><button type="button" class="icon-button" data-meds-time-del aria-label="Убрать время">×</button></span>`).join("")}</div><button type="button" class="text-button" data-meds-time-add>+ Ещё время</button></fieldset><div class="form-grid"><label>С даты<input class="input" type="date" name="startDate" required value="${esc(m?.startDate || today())}"></label><label>По дату (пусто — без конца)<input class="input" type="date" name="endDate" value="${esc(m?.endDate || "")}"></label>${members.length ? `<label>Для кого<select class="input" name="familyId"><option value="">Для меня</option>${members.map(x => `<option value="${esc(x.id)}" ${m?.familyId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : ""}</div><label class="check-row"><input type="checkbox" name="showName" ${m?.showName ? "checked" : ""}>Показывать название в уведомлении — его могут увидеть на экране блокировки</label><div class="actions"><button class="button" type="submit">${m ? "Сохранить" : "Добавить"}</button>${m ? '<button class="button secondary" type="button" data-meds-cancel>Отмена</button>' : ""}</div></form>`;
  }
  function listMarkup(rows) {
    if (!rows.length) return "";
    const day = today();
    return `<h3>Мои курсы</h3><div class="meds-list">${rows.map(m => { const over = m.endDate && m.endDate < day; return `<article class="meds-item${over ? " is-over" : ""}"><div><b>${esc(m.name)}</b>${m.dose ? ` · ${esc(m.dose)}` : ""}<small>${[esc(m.times.join(", ")), m.endDate ? `${esc(dot(m.startDate))} — ${esc(dot(m.endDate))}` : `начиная с ${esc(dot(m.startDate))}`, m.who ? esc(m.who) : "", over ? "курс закончен" : ""].filter(Boolean).map(x => `<span>${x}</span>`).join(" · ")}</small></div><div class="meds-item-actions"><button type="button" class="text-button" data-med-edit="${esc(m.id)}">Изменить</button><button type="button" class="text-button" data-med-del="${esc(m.id)}">Удалить</button></div></article>`; }).join("")}</div>`;
  }
  async function load(message = "") {
    if (!dialog?.open) return;
    const n = ++epoch, body = dialog.querySelector("[data-meds-body]");
    body.textContent = "Загружаем…";
    try {
      const [d, fam, notes] = await Promise.all([api("/api/meds"), api("/api/care/family").catch(() => ({ members: [] })), api("/api/notifications").catch(() => null)]);
      if (n !== epoch || !dialog.open) return;
      const members = fam.members || [], p = notes?.preferences || {};
      const channel = p.pushEnabled || p.telegramEnabled || p.emailEnabled;
      const m = editing && d.reminders.find(x => x.id === editing);
      body.innerHTML = `${channel ? "" : '<div class="notice meds-channel"><p>Чтобы напоминание пришло вовремя, включите уведомления — на телефоне, в Telegram или по почте.</p><button type="button" class="button secondary" data-meds-notify>Включить уведомления</button></div>'}<section class="meds-section"><h3>Сегодня</h3>${todayMarkup(d.today)}</section>${m ? "" : listMarkup(d.reminders)}${formMarkup(m, members)}<p class="small meds-note">Это напоминание, которое вы настраиваете сами. Принимайте лекарства так, как назначил врач; при ухудшении самочувствия звоните 103.</p>`;
      status(message, n);
      bind(d, n);
    } catch (e) {
      if (n === epoch && dialog.open) body.textContent = e.message;
    }
  }
  function bind(d, n) {
    const q = s => dialog.querySelector(s), all = s => dialog.querySelectorAll(s);
    q("[data-meds-notify]")?.addEventListener("click", () => { dialog.close(); window.DentalNotifications?.open?.(); });
    all("[data-med-take]").forEach(c => c.onchange = async () => {
      c.disabled = true;
      try { await api(`/api/meds/${encodeURIComponent(c.dataset.medTake)}/taken`, "POST", { time: c.dataset.time, taken: c.checked }); await load(c.checked ? "Отмечено: принято." : "Отметка снята."); }
      catch (e) { c.checked = !c.checked; status(e.message, n); }
      finally { if (c.isConnected) c.disabled = false; }
    });
    all("[data-med-edit]").forEach(b => b.onclick = () => { editing = b.dataset.medEdit; load(); });
    all("[data-med-del]").forEach(b => b.onclick = async () => {
      const m = d.reminders.find(x => x.id === b.dataset.medDel);
      if (!confirm(`Удалить «${m?.name || ""}» и его напоминания?`)) return;
      try { await api(`/api/meds/${encodeURIComponent(b.dataset.medDel)}`, "DELETE"); await load("Удалено."); } catch (e) { status(e.message, n); }
    });
    q("[data-meds-cancel]")?.addEventListener("click", () => { editing = null; load(); });
    const f = q("[data-meds-form]"), box = f.querySelector("[data-meds-times]");
    const renumber = () => { const rows = box.querySelectorAll(".meds-time-row"); rows.forEach(r => (r.querySelector("[data-meds-time-del]").hidden = rows.length === 1)); f.querySelector("[data-meds-time-add]").hidden = rows.length >= 6; };
    box.addEventListener("click", e => { const b = e.target.closest("[data-meds-time-del]"); if (b) { b.parentElement.remove(); renumber(); } });
    f.querySelector("[data-meds-time-add]").onclick = () => {
      const last = [...box.querySelectorAll("input")].pop()?.value || "08:00", [h, mm] = last.split(":").map(Number);
      box.insertAdjacentHTML("beforeend", `<span class="meds-time-row"><input class="input" type="time" name="time" required value="${String(Math.min(23, h + 4)).padStart(2, "0")}:${String(mm).padStart(2, "0")}"><button type="button" class="icon-button" data-meds-time-del aria-label="Убрать время">×</button></span>`);
      renumber();
    };
    renumber();
    f.onsubmit = async e => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      const b = f.querySelector("button[type=submit]");
      b.disabled = true;
      try {
        const body = { name: f.elements.name.value, dose: f.elements.dose.value, times: [...f.querySelectorAll('input[name="time"]')].map(x => x.value), startDate: f.elements.startDate.value, endDate: f.elements.endDate.value || null, familyId: f.elements.familyId?.value || null, showName: f.elements.showName.checked };
        const id = editing;
        await api(id ? `/api/meds/${encodeURIComponent(id)}` : "/api/meds", id ? "PUT" : "POST", body);
        editing = null;
        await load(id ? "Изменения сохранены." : "Добавлено. Напомним в указанное время.");
      } catch (err) { status(err.message, n); }
      finally { if (b.isConnected) b.disabled = false; }
    };
  }
  function open() {
    if (dialog?.open) return load();
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "meds-dialog";
      dialog.className = "account-dialog clinical-dialog meds-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => { if (dialog.open) return; epoch++; editing = null; dialog.replaceChildren(); document.body.classList.remove("section-menu-open"); });
    }
    dialog.innerHTML = '<button class="control account-close" aria-label="Закрыть">×</button><h2>Лекарства по расписанию</h2><button type="button" class="text-button" data-meds-refresh>Обновить</button><p role="status" data-meds-status></p><div data-meds-body></div>';
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.querySelector("[data-meds-refresh]").onclick = () => load();
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    load();
  }
  document.addEventListener("click", e => { if (e.target.closest("[data-meds-open]")) open(); });
  // From the dose reminder: straight to today's list.
  try {
    const qp = new URLSearchParams(location.search);
    if (qp.has("meds")) {
      qp.delete("meds");
      history.replaceState(history.state, "", location.pathname + (qp.size ? "?" + qp : "") + location.hash);
      const go = () => setTimeout(() => (window.DentalAccount?.current?.() ? open() : document.addEventListener("dental-account-profile", open, { once: true })), 1200);
      document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go, { once: true }) : go();
    }
  } catch {}
  window.CarevigateMeds = { open };
})();
