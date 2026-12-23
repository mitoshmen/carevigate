(() => {
  "use strict";
  let dialog, clinics = [], ownerMode = false, epoch = 0, selected = "", filter = "requested", refreshEpoch = 0, currentSchedule = null, deskView = "requests", analyticsDays = 30;
  const MONTHS = { ru: "Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь", kk: "қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан", en: "January February March April May June July August September October November December" };
  const monthName = m => { const l = document.documentElement.lang, [y, mo] = m.split("-").map(Number); if (l === "kk") return `${y} жылғы ${MONTHS.kk.split(" ")[mo - 1]}`; return `${MONTHS[l === "en" ? "en" : "ru"].split(" ")[mo - 1]} ${y}`; };
  const recentMonths = () => { const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit" }).format(new Date()).split("-").map(Number); return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); }); };
  // QR poster: the code opens booking with this clinic already chosen.
  const qrLink = id => location.origin + "/booking?clinic=" + encodeURIComponent(id);
  function qrMatrix(text) { if (!window.qrcode) return null; const q = window.qrcode(0, "M"); q.addData(text); q.make(); return q; }
  function qrSvg(text) {
    const q = qrMatrix(text); if (!q) return "";
    const n = q.getModuleCount(); let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return `<svg viewBox="0 0 ${n + 4} ${n + 4}" role="img" aria-label="QR-код для записи" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#13233d"/></svg>`;
  }
  function printPoster(name, address, link) {
    const w = window.open("", "_blank", "width=820,height=1100");
    if (!w) return false;
    w.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>QR · ${esc(name)}</title><style>@page{size:A4;margin:14mm}body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#13233d;text-align:center}.top{background:#1d4ed8;color:#fff;border-radius:22px;padding:26px 20px}.top b{display:block;font-size:30px}.top span{font-size:18px;opacity:.9}h1{font-size:38px;margin:34px 0 6px}h1+p{font-size:22px;margin:0 0 26px}.qr{width:118mm;margin:0 auto}.qr svg{width:100%;height:auto;display:block}.addr{font-size:17px;margin:22px 0 4px}.link{font-size:13px;color:#5b6b82;word-break:break-all}.kk{font-size:19px;margin:8px 0 0;color:#334a6b}</style></head><body><div class="top"><b>${esc(name)}</b><span>Carevigate</span></div><h1>Запишитесь онлайн</h1><p>Наведите камеру телефона на код</p><p class="kk">Онлайн жазылу үшін камераны кодқа бағыттаңыз</p><div class="qr">${qrSvg(link)}</div>${address ? `<p class="addr">${esc(address)}</p>` : ""}<p class="link">${esc(link)}</p></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
    return true;
  }
  // The browser's own question box is not on the page, so its text is translated here.
  const ask = t => window.confirm((window.CarevigateI18n && window.CarevigateI18n.tr(t)) || t);
  function printReport(r, clinicName) {
    const w = window.open("", "_blank", "width=820,height=1100");
    if (!w) return false;
    const L = t => (window.CarevigateI18n && window.CarevigateI18n.tr(t)) || t, lang = document.documentElement.lang;
    const pct = v => (v === null || v === undefined ? "—" : v + "%"), star = v => (v === null || v === undefined ? "—" : v.toFixed(1) + " ★");
    const p = r.previous || {};
    const src = [["qr", L("QR-плакат")], ["site", L("Сайт и приложение")], ["rebook", L("Повторная запись")], ["waitlist", L("Лист ожидания")]];
    const row = (t, a, b) => `<tr><td>${L(t)}</td><td><b>${a}</b></td><td>${b}</td></tr>`;
    const dayMax = Math.max(1, ...r.perDay.map(x => x.count));
    w.document.write(`<!doctype html><html lang="${lang === "kk" || lang === "en" ? lang : "ru"}"><head><meta charset="utf-8"><title>${L("Отчёт")} · ${esc(clinicName)} · ${esc(monthName(r.month))}</title><style>@page{size:A4;margin:14mm}body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#13233d;font-size:14px}.top{background:#1d4ed8;color:#fff;border-radius:16px;padding:18px 22px}.top b{display:block;font-size:24px}.top span{opacity:.9}h2{font-size:17px;margin:22px 0 8px}table{width:100%;border-collapse:collapse}td,th{padding:7px 8px;border-bottom:1px solid #dbe3ef;text-align:left}th{color:#5b6b82;font-weight:600;font-size:12px}.days{display:flex;align-items:flex-end;gap:2px;height:90px;border-bottom:1px solid #dbe3ef}.days i{flex:1;background:#1d4ed8;border-radius:3px 3px 0 0;min-height:1px}.axis{display:flex;justify-content:space-between;color:#5b6b82;font-size:12px;margin-top:4px}.note{color:#5b6b82;font-size:12px;margin-top:22px}</style></head><body><div class="top"><b>${esc(clinicName)}</b><span>${esc(L(`Отчёт за ${monthName(r.month).toLowerCase()}`))} · Carevigate</span></div>
<h2>${L("Главное")}</h2><table><tr><th>${L("Показатель")}</th><th>${esc(monthName(r.month))}</th><th>${esc(monthName(p.month || r.month))}</th></tr>${row("Заявок", r.total, p.total ?? "—")}${row("Подтверждено", pct(r.confirmRate), pct(p.confirmRate))}${row("Отмены", pct(r.cancelRate), pct(p.cancelRate))}${row("Неявки", pct(r.noShowRate), pct(p.noShowRate))}${row("Визиты без отметки", r.unclosed, p.unclosed ?? "—")}${row("Средняя оценка", star(r.rating), star(p.rating))}</table>
<h2>${L("Откуда приходят заявки")}</h2><table><tr><th>${L("Источник")}</th><th>${esc(monthName(r.month))}</th><th>${esc(monthName(p.month || r.month))}</th></tr>${src.map(([k, t]) => row(t, r.source[k], p.source ? p.source[k] : "—")).join("")}</table>
<h2>${L("Заявки по дням")}</h2><div class="days">${r.perDay.map(x => `<i style="height:${Math.round((x.count / dayMax) * 100)}%"></i>`).join("")}</div><div class="axis"><span>${esc(r.perDay[0].day.split("-").reverse().join("."))}</span><span>${esc(r.perDay.at(-1).day.split("-").reverse().join("."))}</span></div>
<h2>${L("Загрузка")}</h2><p>${esc(L(r.peak ? `Больше всего визитов в ${String(r.peak.hour).padStart(2, "0")}:00 — ${r.peak.count}.` : "Подтверждённых визитов за месяц нет."))}</p><p>${esc(L(`Подтвердили приход: ${r.attendanceConfirmed}`))} · ${esc(L(`Предстоит визитов: ${r.upcoming}`))}</p>
<p class="note">${esc(L("Только количество — без имён и телефонов. Неявки считаются только среди визитов с отметкой «Завершён» или «Не пришёл»."))} ${esc(L(`Сформировано ${new Date().toLocaleDateString("ru-RU")}`))}</p></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
    return true;
  }
  function posterPng(name, link) {
    const q = qrMatrix(link), c = document.createElement("canvas"), W = 1200, H = 1600, x = c.getContext("2d");
    c.width = W; c.height = H; x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
    x.fillStyle = "#1d4ed8"; x.beginPath(); x.roundRect ? x.roundRect(60, 60, W - 120, 170, 36) : x.rect(60, 60, W - 120, 170); x.fill();
    x.fillStyle = "#fff"; x.textAlign = "center"; x.font = "700 54px Arial"; x.fillText(name.length > 32 ? name.slice(0, 31) + "…" : name, W / 2, 140); x.font = "34px Arial"; x.fillText("Carevigate", W / 2, 198);
    x.fillStyle = "#13233d"; x.font = "700 64px Arial"; x.fillText("Запишитесь онлайн", W / 2, 340); x.font = "36px Arial"; x.fillText("Наведите камеру телефона на код", W / 2, 400); x.fillStyle = "#334a6b"; x.font = "30px Arial"; x.fillText("Онлайн жазылу үшін камераны кодқа бағыттаңыз", W / 2, 448); x.fillStyle = "#13233d";
    if (q) { const n = q.getModuleCount(), s = Math.floor(860 / (n + 4)), o = (W - s * n) / 2, top = 480 + 2 * s; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(o + k * s, top + r * s, s, s); }
    x.fillStyle = "#5b6b82"; x.font = "28px Arial"; x.fillText(link, W / 2, 1450);
    return c.toDataURL("image/png");
  }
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
      ${a.providerKey ? (()=>{const sv=currentSchedule?.services.find(x=>x.id===a.serviceKey);return `<p class="small">${a.status==='requested'?'Пациент выбрал — ':''}Врач: ${esc(currentSchedule?.providers.find(p=>p.id===a.providerKey)?.name||'Указан в расписании')}${sv?' · '+esc(sv.name):''} · ${esc(a.durationMinutes||sv?.durationMinutes||30)} мин.</p>`;})() : ''}${a.status==='confirmed'?`<p class="small">${a.attendanceConfirmed?'Пациент подтвердил, что придёт':'Ожидаем подтверждения пациента'}</p>`:''}${a.status==='confirmed'&&a.lateMinutes?`<p class="desk-late" role="note">Опаздывает примерно на ${Number(a.lateMinutes)} мин${a.lateReportedAt?` · сообщил в ${esc(new Date(a.lateReportedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Almaty'}))}`:''}</p>`:''}<p>Контакт: <a href="tel:${esc(a.phone.replace(/[^+\d]/g, ""))}">${esc(a.phone)}</a></p>
      <p>${a.status === "requested" ? "Желаемое время" : "Время визита"}: ${esc(a.confirmedDate || a.requestedDate)} · ${esc(a.confirmedTime || a.requestedTime)} <span class="small">Алматы, UTC+5</span></p>
      ${a.status === "requested" ? `<form data-desk-confirm="${esc(a.id)}">${currentSchedule ? `<label>Врач<select class="input" name="providerId" required><option value="">Выберите врача</option>${currentSchedule.providers.filter(p=>p.active).map(p=>`<option value="${esc(p.id)}" ${a.providerKey===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><label>Услуга<select class="input" name="serviceId" required><option value="">Выберите услугу</option>${currentSchedule.services.filter(p=>p.active).map(p=>`<option value="${esc(p.id)}" ${a.serviceKey===p.id?'selected':''}>${esc(p.name)} · ${p.durationMinutes} мин.</option>`).join('')}</select></label>`:''}<div class="desk-form-grid"><label>Согласованная дата<input class="input" type="date" name="date" value="${esc(a.requestedDate)}" required></label><label>Время<input class="input" type="time" name="time" value="${esc(a.requestedTime)}" required></label></div><label class="check-row"><input type="checkbox" required><span>Время согласовано с пациентом и доступно в расписании клиники.</span></label><button class="button">Подтвердить запись</button></form>` : ""}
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
      host.innerHTML = `<div class="clinic-workspace"><aside class="clinic-sidebar" aria-label="Разделы кабинета клиники"><p class="clinic-eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО</p><label>Клиника<select class="input" data-desk-clinic>${clinics.map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><nav><button class="clinic-nav" data-desk-view="requests" aria-pressed="${deskView==='requests'}">Заявки и визиты <span>${requested}</span></button><button class="clinic-nav" data-clinic-crm="${esc(selected)}">CRM · Клиенты и задачи</button><button class="clinic-nav" data-desk-schedule>Врачи и расписание</button><button class="clinic-nav" data-desk-view="delivery" aria-pressed="${deskView==='delivery'}">Уведомления</button><button class="clinic-nav" data-desk-view="analytics" aria-pressed="${deskView==='analytics'}">Аналитика</button><button class="clinic-nav" data-desk-view="reviews" aria-pressed="${deskView==='reviews'}">Отзывы пациентов</button><button class="clinic-nav" data-desk-view="qr" aria-pressed="${deskView==='qr'}">QR для записи</button><button class="clinic-nav" data-desk-view="pilot" aria-pressed="${deskView==='pilot'}">Подготовка к пилоту</button></nav><p class="small">Только ваша организация. Доступ к снимкам и медицинским документам не выдаётся этим кабинетом.</p></aside><section class="clinic-main" data-desk-main></section></div>`;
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
        if(deskView==='reviews') {
          main.innerHTML='<p class="clinic-eyebrow">ОТЗЫВЫ</p><h3>Оценки после визита</h3><p>Загружаем…</p>';
          try {
            const r=await api(`/api/clinic-desk/${encodeURIComponent(selected)}/reviews`);
            if(n!==epoch||!dialog.open||deskView!=='reviews')return;
            const st=k=>'★★★★★'.slice(0,k)+'☆☆☆☆☆'.slice(0,5-k),dist=[5,4,3,2,1].map(k=>[k,r.reviews.filter(x=>x.rating===k).length]);
            main.innerHTML=`<p class="clinic-eyebrow">ОТЗЫВЫ</p><h3>Оценки после визита</h3><p class="small">Пациент оценивает завершённый визит от 1 до 5. Имя и телефон не показываются. В каталоге другим пациентам видна только средняя оценка и число оценок.</p>${r.count?`<div class="desk-rating"><div class="desk-rating-big"><b>${esc(r.rating.toFixed(1))}</b><span class="desk-stars">${st(Math.round(r.rating))}</span><small>${r.count} ${r.count%10===1&&r.count%100!==11?'оценка':r.count%10>=2&&r.count%10<=4&&(r.count%100<12||r.count%100>14)?'оценки':'оценок'}</small></div><div class="desk-rating-bars">${dist.map(([k,c])=>`<div><span>${k}★</span><i><b style="width:${r.count?Math.round(c/r.count*100):0}%"></b></i><span>${c}</span></div>`).join('')}</div></div><div class="desk-reviews">${r.reviews.map(x=>`<article class="desk-review"><span class="desk-stars">${st(x.rating)}</span>${x.comment?`<p>${esc(x.comment)}</p>`:'<p class="small">Без комментария</p>'}<small>Визит ${esc((x.visitDate||'').split('-').reverse().join('.'))}${x.visitTime?' · '+esc(x.visitTime):''}</small></article>`).join('')}</div>`:'<p class="notice">Оценок пока нет. Пациенту приходит просьба оценить визит на следующий день после того, как вы отметите его завершённым.</p>'}`;
          } catch(e) { if(n===epoch&&dialog.open&&deskView==='reviews')main.textContent='Не удалось загрузить отзывы. '+e.message; }
          return;
        }
        if(deskView==='analytics') {
          main.innerHTML='<p class="clinic-eyebrow">АНАЛИТИКА</p><h3>Показатели клиники</h3><p>Загружаем…</p>';
          try {
            const isMonth=typeof analyticsDays==='string';
            const r=await api(`/api/clinic-desk/${encodeURIComponent(selected)}/analytics?${isMonth?'month='+encodeURIComponent(analyticsDays):'days='+analyticsDays}`);
            if(n!==epoch||!dialog.open||deskView!=='analytics')return;
            const pct=v=>v===null?'—':v+'%',share=v=>r.total?Math.round(v/r.total*100):0;
            const src=[['qr','QR-плакат'],['site','Сайт и приложение'],['rebook','Повторная запись'],['waitlist','Лист ожидания']];
            const max=Math.max(1,...r.heat.flat()),dayMax=Math.max(1,...r.perDay.map(x=>x.count));
            const wd=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
            const p=r.previous,vs=(a,b,unit='')=>{if(!p||a===null||b===null||b===undefined)return '';const d=Math.round((a-b)*10)/10;return `${d>0?'+':''}${d===0?'±0':d}${unit} к прошлому месяцу`;};
            const tile=(v,label,hint='')=>`<div class="desk-stat"><b>${v}</b><span>${label}</span>${hint?`<small>${hint}</small>`:''}</div>`;
            main.innerHTML=`<p class="clinic-eyebrow">АНАЛИТИКА</p><h3>Показатели клиники</h3><div class="desk-period"><label class="clinic-filter">Период<select class="input" data-analytics-days><optgroup label="Последние дни">${[[7,'7 дней'],[30,'30 дней'],[90,'90 дней']].map(([v,t])=>`<option value="${v}" ${analyticsDays===v?'selected':''}>${t}</option>`).join('')}</optgroup><optgroup label="Отчёт за месяц">${recentMonths().map(m=>`<option value="${m}" ${analyticsDays===m?'selected':''}>${esc(monthName(m))}</option>`).join('')}</optgroup></select></label>${isMonth?'<button type="button" class="button secondary" data-analytics-print>Распечатать / PDF</button>':''}</div>${isMonth?`<p class="small">Отчёт за ${esc(monthName(r.month).toLowerCase())} в сравнении с месяцем «${esc(monthName(p.month))}».</p>`:''}
<div class="desk-stats">${tile(r.total,isMonth?'Заявок за месяц':'Заявок за период',vs(r.total,p&&p.total))}${tile(pct(r.confirmRate),'Подтверждено',vs(r.confirmRate,p&&p.confirmRate,' п.п.')||`${r.status.confirmed+r.status.completed} из ${r.status.confirmed+r.status.completed+r.status.cancelled} решённых`)}${tile(pct(r.cancelRate),'Отмены',vs(r.cancelRate,p&&p.cancelRate,' п.п.')||`Отменено заявок: ${r.status.cancelled}`)}${tile(pct(r.noShowRate),'Неявки',vs(r.noShowRate,p&&p.noShowRate,' п.п.')||`${r.noShow} из ${r.closed} визитов с отметкой`)}${tile(r.unclosed,'Визиты без отметки','Отметьте, состоялись ли они')}${tile(r.attendanceConfirmed,'Подтвердили приход')}${tile(r.rating===null?'—':r.rating.toFixed(1)+' ★','Средняя оценка',vs(r.rating,p&&p.rating)||(r.ratingCount?`${r.ratingCount} оценок`:''))}</div>
<section class="desk-block"><h4>Откуда приходят заявки</h4>${src.map(([k,t])=>`<div class="desk-bar"><span>${t}</span><i><b style="width:${share(r.source[k])}%"></b></i><span>${r.source[k]} · ${share(r.source[k])}%</span></div>`).join('')}</section>
<section class="desk-block"><h4>Заявки по дням</h4><div class="desk-days" style="--n:${r.perDay.length}">${r.perDay.map(x=>`<i title="${esc(x.day.split('-').reverse().join('.'))}: ${x.count}"><b style="height:${Math.round(x.count/dayMax*100)}%"></b></i>`).join('')}</div><div class="desk-days-axis"><span>${esc(r.perDay[0].day.split('-').reverse().join('.'))}</span><span>${isMonth?esc(r.perDay.at(-1).day.split('-').reverse().join('.')):'Сегодня'}</span></div></section>
<section class="desk-block"><h4>Загрузка по дням недели и часам</h4>${r.peak?`<p class="small">Больше всего визитов в ${String(r.peak.hour).padStart(2,'0')}:00 — ${r.peak.count}.</p>`:'<p class="small">Пока нет подтверждённых визитов за период.</p>'}<div class="desk-heat" style="--cols:${r.heat[0].length}"><span></span>${r.heat[0].map((_,i)=>`<span class="desk-heat-h">${r.hourFrom+i}</span>`).join('')}${r.heat.map((row,d)=>`<span class="desk-heat-d">${wd[d]}</span>${row.map((v,i)=>`<i class="${v/max>0.5?'hot':''}" style="--v:${(v/max).toFixed(2)}" title="${wd[d]} ${String(r.hourFrom+i).padStart(2,'0')}:00 — ${v}">${v||''}</i>`).join('')}`).join('')}</div></section>
<p class="small">Неявки считаются только среди визитов с отметкой: «Завершён» ставится в «Заявки и визиты», «Не пришёл» в карточке CRM. Источник считается для заявок после обновления; более ранние учтены как «Сайт». Только количество — без имён и телефонов.</p>`;
            main.querySelector('[data-analytics-days]').onchange=e=>{const v=e.target.value;analyticsDays=/^\d{4}-\d{2}$/.test(v)?v:Number(v);renderView();};
            const pr=main.querySelector('[data-analytics-print]');if(pr)pr.onclick=()=>{const c=clinics.find(x=>x.id===selected)||{};if(!printReport(r,c.name||''))pr.insertAdjacentHTML('afterend','<p class="small">Браузер заблокировал окно печати. Разрешите всплывающие окна для сайта.</p>');};
          } catch(e) { if(n===epoch&&dialog.open&&deskView==='analytics')main.textContent='Не удалось загрузить аналитику. '+e.message; }
          return;
        }
        if(deskView==='qr') {
          const c=clinics.find(x=>x.id===selected)||{},link=qrLink(selected);
          main.innerHTML=`<p class="clinic-eyebrow">QR-ПЛАКАТ</p><h3>Запись по QR-коду</h3><p>Распечатайте и поставьте на ресепшене, в окне или на двери. Пациент наводит камеру — и открывается запись сразу в «${esc(c.name)}».</p><div class="desk-qr"><div class="desk-qr-code">${qrSvg(link)}</div><p class="desk-qr-link">${esc(link)}</p></div><div class="actions"><button class="button" type="button" data-qr-print>Распечатать плакат</button><button class="button secondary" type="button" data-qr-png>Скачать PNG</button><button class="button secondary" type="button" data-qr-copy>Скопировать ссылку</button></div><p class="small" role="status" data-qr-status></p>`;
          const out=main.querySelector('[data-qr-status]');
          main.querySelector('[data-qr-print]').onclick=()=>{if(!printPoster(c.name||'',c.address||'',link))out.textContent='Браузер заблокировал окно печати. Разрешите всплывающие окна или скачайте PNG.';};
          main.querySelector('[data-qr-png]').onclick=()=>{const a=document.createElement('a');a.href=posterPng(c.name||'',link);a.download='Carevigate-QR.png';a.click();};
          main.querySelector('[data-qr-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(link);out.textContent='Ссылка скопирована.';}catch{out.textContent=link;}};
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
      if (!ask(b.dataset.deskAction === "cancelled" ? "Отменить эту запись? Напоминание о визите больше не будет отправлено." : "Отметить состоявшийся визит завершённым?")) return;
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
      if (!ask("Отозвать доступ сотрудника к заявкам этой клиники?")) return;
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
