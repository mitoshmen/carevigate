(() => {
  "use strict";
  window.DentalWorkspaceTools = (main, audience = "all") => {
    const tools = ["services", "home"].includes(main.dataset.route)
      ? main.querySelector(":scope > .workspace-tools")
      : null;
    return tools &&
      (audience === "all" || tools.dataset.workspaceRole === audience)
      ? tools
      : null;
  };
  const ask = t => window.confirm(window.CarevigateI18n?.tr(t) || t);
  const esc = s =>
    String(s ?? "").replace(
      /[&<>"']/g,
      c =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c]
    );
  const labels = {
    requested: "Ожидает согласования",
    confirmed: "Согласовано администратором",
    cancelled: "Отменено",
    completed: "Визит завершён",
  };
  async function api(path, options = {}) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error("Откройте опубликованный сайт для записи.");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
    try{
      const r=await fetch(path,{cache:'no-store',...options,signal:controller.signal,headers:{'Content-Type':'application/json',...options.headers}});
      const d=await r.json();
      if(!r.ok)throw Object.assign(Error(d.error||'Не удалось выполнить запрос.'),{status:r.status});
      return d;
    }catch(error){if(error.name==='AbortError')throw Error('Сервер отвечает дольше обычного. Повторите запрос. Первая загрузка после простоя может занять больше времени.');throw error;}
    finally{clearTimeout(timer);}
  }

  // Prices are the clinic's own; empty means the clinic did not set one.
  const money = n => Number(n).toLocaleString("ru-RU");
  const priceText = s => s.price == null ? "цену уточняйте в клинике" : s.priceTo != null && s.priceTo > s.price ? `${money(s.price)}–${money(s.priceTo)} ₸` : `${money(s.price)} ₸`;
  /** Free times of the clinic's doctors for a date. `onPick(doctorId,time)`; `exclude` keeps the patient's own visit from blocking itself. */
  async function slotList(list, clinicId, date, serviceId, onPick, { doctorId = "", exclude = "" } = {}) {
    const token = (list.dataset.slotToken = String(Math.random()));
    list.innerHTML = '<p class="small">Ищем свободное время…</p>';
    try {
      const q = new URLSearchParams({ date, ...(serviceId ? { serviceId } : {}), ...(exclude ? { exclude } : {}) });
      const d = await api(`/api/booking/clinics/${encodeURIComponent(clinicId)}/slots?${q}`);
      if (list.dataset.slotToken !== token || !list.isConnected) return d;
      const docs = (d.doctors || []).filter(x => (!doctorId || x.id === doctorId) && x.times.length);
      list.innerHTML = !d.configured ? "" : docs.length
        ? docs.map(doc => `<div class="slot-doctor"><p class="slot-name">${esc(doc.name)}</p><div class="slot-times">${doc.times.map(t => `<button type="button" class="slot-chip" data-slot="${esc(doc.id)}|${t}" aria-pressed="false">${t}</button>`).join("")}</div></div>`).join("")
        : '<p class="notice">На эту дату свободного времени нет. Выберите другой день.</p>';
      list.querySelectorAll("[data-slot]").forEach(b => (b.onclick = () => {
        list.querySelectorAll("[data-slot]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        const [doc, t] = b.dataset.slot.split("|");
        onPick(doc, t);
      }));
      return d;
    } catch (e) {
      if (list.dataset.slotToken === token) list.innerHTML = `<p class="small">${esc(e.message)} Время можно указать вручную.</p>`;
      return null;
    }
  }
  /** Booking form: service with price, then free times of the clinic's doctors for the chosen date. */
  function attachSlots(f, clinics) {
    const box = f.querySelector("[data-slot-picker]");
    if (!box) return;
    const clinic = () => clinics.find(c => c.id === f.elements.clinicId.value);
    const clear = () => { f.elements.providerId.value = ""; box.querySelectorAll("[data-slot]").forEach(b => b.setAttribute("aria-pressed", "false")); };
    const times = () => {
      const c = clinic(), list = box.querySelector("[data-slot-list]");
      clear();
      if (!c || !list) return;
      const date = f.elements.date.value, service = f.elements.serviceId?.value;
      if (!date || !service) { list.dataset.slotToken = ""; list.innerHTML = '<p class="small">Выберите услугу и дату — покажем свободное время врачей.</p>'; return; }
      slotList(list, c.id, date, service, (doc, t) => { f.elements.providerId.value = doc; f.elements.time.value = t; });
    };
    const draw = () => {
      const c = clinic();
      clear();
      if (!c?.services?.length) { box.innerHTML = ""; return; }
      box.innerHTML = `<label>Услуга<select class="input" name="serviceId"><option value="">Не знаю / нужна консультация</option>${c.services.map(s => `<option value="${esc(s.id)}">${esc(s.name)} — ${esc(priceText(s))}</option>`).join("")}</select></label><p class="small">Цены указала клиника. Точную стоимость врач назовёт после осмотра.</p>${c.doctors?.length ? '<div class="slot-list" data-slot-list aria-live="polite"></div>' : ""}`;
      box.querySelector("[name=serviceId]").onchange = times;
      times();
    };
    f.elements.clinicId.addEventListener("change", draw);
    f.elements.date.addEventListener("change", times);
    // Typing a time by hand turns the pick back into a wish for the clinic to confirm.
    f.elements.time.addEventListener("input", clear);
    draw();
  }
  const post = (url, body, method = "POST") =>
    api(url, { method, body: JSON.stringify(body) });
  const dateToday = () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  function message(host, text) {
    const p = host.querySelector("[data-service-status]");
    if (p) p.textContent = text;
  }
  function formData(f) {
    return Object.fromEntries(new FormData(f));
  }
  function shell(title) {
    let d = document.getElementById("live-services-dialog");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "live-services-dialog";
      d.setAttribute("aria-labelledby", "live-services-title");
      d.style.cssText =
        "width:min(760px,calc(100% - 24px));max-height:90dvh;overflow:auto;padding:24px";
      d.addEventListener("close", () => d.replaceChildren());
      document.body.append(d);
    }
    d.innerHTML = `<div class="card-head"><h2 id="live-services-title">${esc(title)}</h2><button type="button" class="icon-button" aria-label="Закрыть" data-service-close style="display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px">×</button></div><div data-service-content></div>`;
    d.querySelector("[data-service-close]").onclick = () => d.close();
    if (!d.open) d.showModal();
    return d.querySelector("[data-service-content]");
  }
  // Moving a confirmed visit: the patient asks, the clinic approves; until then the old time stands.
  function moveBlock(a) {
    if (!a.confirmedDate || !a.confirmedTime || +new Date(a.confirmedDate + "T" + a.confirmedTime + ":00+05:00") <= Date.now()) return "";
    if (a.reschedule) return `<p class="notice">Вы попросили перенести визит на ${esc(a.reschedule.date)} · ${esc(a.reschedule.time)} (Алматы). Ждём ответа клиники, до него остаётся прежнее время. <button type="button" class="text-button" data-move-cancel="${esc(a.reschedule.id)}">Отменить запрос</button></p>`;
    const refused = a.declinedMove ? `<p class="notice">Клиника не смогла перенести визит на ${esc(a.declinedMove.date)} · ${esc(a.declinedMove.time)} (Алматы). Прежнее время остаётся в силе.</p>` : "";
    return refused + `<details class="visit-move-wrap"><summary class="button secondary">Перенести визит</summary><form class="visit-move" data-visit-move="${esc(a.id)}" data-clinic="${esc(a.clinicId)}" data-provider="${esc(a.providerKey || "")}" data-service="${esc(a.serviceKey || "")}"><label>Новая дата<input class="input" type="date" name="date" min="${dateToday()}" required></label><div class="slot-list" data-move-slots aria-live="polite"></div><label>Новое время (Алматы)<input class="input" type="time" name="time" required></label><label class="check-row"><input type="checkbox" name="consent" required><span>Прошу клинику перенести визит. Пока клиника не ответит, остаётся прежнее время.</span></label><button class="button" type="submit">Попросить перенести</button></form></details>`;
  }
  const prepTitle = () => ({ kk: "Қабылдауға қалай дайындалу керек (клиникадан)", en: "How to prepare (from the clinic)" })[document.documentElement.lang] || "Как подготовиться (от клиники)";
  function visitCard(a, owner) {
    const pending = a.status === "requested",
      confirmed = a.status === "confirmed",
      phone = String(a.clinicPhone || "").replace(/[^+0-9]/g, "");
    const route = a.clinicAddress
      ? "https://www.google.com/maps/dir/?api=1&destination=" +
        encodeURIComponent(a.clinicName + ", " + a.clinicAddress)
      : "";
    return `<article class="panel" style="margin-top:12px"><strong>${esc(a.clinicName)}</strong><p>${esc(labels[a.status])}</p><p>Пожелание: ${esc(a.requestedDate)} · ${esc(a.requestedTime)} (Алматы)</p>${a.confirmedDate ? `<p>Согласовано: ${esc(a.confirmedDate)} · ${esc(a.confirmedTime)} (Алматы)</p>` : ""}${holidayNote(a.confirmedDate || a.requestedDate)}${pending ? '<p class="notice">Это заявка, а не запись. Дождитесь согласования даты и времени; перед поездкой уточните детали у клиники.</p>' : confirmed ? '<p class="small">Администратор отметил согласование. Это не автоматическая синхронизация с расписанием клиники. Перед поездкой проверьте детали.</p>' : ""}${owner ? `<p>${esc(a.name)} · ${esc(a.phone)}</p>` : ""}${!owner && confirmed && a.attendanceToken ? (a.attendanceConfirmed?'<p class="notice">Вы подтвердили, что придёте. При изменении планов отмените запись или запросите перенос.</p>':`<button class="button" type="button" data-visit-attendance="${esc(a.id)}" data-stamp="${esc(a.attendanceToken)}">Подтверждаю, что приду</button>`) : ''}${!owner && confirmed ? lateBlock(a) : ''}${!owner && (pending || confirmed) && a.preparation ? `<div class="visit-prep"><strong>${prepTitle()}</strong><p>${esc(a.preparation)}</p></div>` : ''}${!owner && (pending || confirmed) ? docsBlock(a) : ''}${!owner && a.status === 'completed' ? reviewBlock(a) + rebookBlock(a) : ''}${!owner && a.recallConsentAt ? `<p class="small">Вы разрешили клинике пригласить вас снова. <button type="button" class="text-button" data-recall-off="${esc(a.id)}">Отозвать</button></p>` : ''}${!owner && (pending || confirmed) ? `<div class="appointment-contact visit-trip"><p class="visit-trip-addr"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg><span>${esc(a.clinicAddress || "Точный адрес уточните у клиники.")}</span></p>${route ? `<button class="visit-trip-go" type="button" data-clinic-route="${esc(a.clinicId||"")}" data-clinic-name="${esc(a.clinicName||"")}" data-clinic-address="${esc(a.clinicAddress||"")}" data-clinic-visit="${a.confirmedDate && /^\d{2}:\d{2}/.test(a.confirmedTime||"") ? esc(a.confirmedDate+"T"+a.confirmedTime.slice(0,5)+":00+05:00") : ""}"><span class="visit-trip-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 20 4l-7.5 16-2-6.5z"/></svg></span><span class="visit-trip-text"><b>Как добраться</b><small>${confirmed ? "Карта, время в пути и когда выйти" : "Карта и время в пути"}</small></span><span class="visit-trip-arrow" aria-hidden="true">→</span></button>` : ""}<div class="actions visit-trip-more">${phone ? `<a class="button secondary" href="tel:${esc(phone)}">Позвонить в клинику</a>` : ""}<button class="button secondary" type="button" data-visit-indoor="${esc(a.clinicId)}">Найти кабинет</button><button class="button secondary" type="button" data-visit-questions="${esc(a.id)}">Что уточнить у клиники</button></div><p class="small">Контакты указаны администратором. Проверьте адрес и условия приёма.</p><details hidden data-visit-question-text="${esc(a.id)}"><summary>Вопросы для связи с клиникой</summary><pre style="white-space:pre-wrap;font:inherit"></pre><button type="button" class="button secondary" data-visit-copy="${esc(a.id)}">Скопировать вопросы</button><p role="status"></p></details></div>` : ""}${!owner && confirmed ? moveBlock(a) : ""}<small>Заявка № ${esc(a.id)}</small><div class="actions" style="margin-top:12px">${!owner && confirmed && a.confirmedDate && a.confirmedTime ? `<button type="button" class="button secondary" data-visit-pass="${esc(a.id)}">Карточка для регистратуры</button><label>Напоминание в календаре<select class="input" data-visit-reminder="${esc(a.id)}"><option value="60">За 1 час</option><option value="1440">За 1 сутки</option><option value="both">За сутки и за час</option><option value="none">Без напоминания</option></select></label><button class="button secondary" type="button" data-visit-calendar="${esc(a.id)}">Добавить в календарь</button>` : ""}${owner && pending ? `<button class="button" data-confirm="${esc(a.id)}" data-clinic-id="${esc(a.clinicId)}" data-date="${esc(a.requestedDate)}" data-time="${esc(a.requestedTime)}">Согласовать и подтвердить</button>` : ""}${["requested", "confirmed"].includes(a.status) ? `<button class="button secondary" data-cancel="${esc(a.id)}">Отменить</button>` : ""}${owner && confirmed ? `<button class="button secondary" data-complete="${esc(a.id)}">Завершить визит</button>` : ""}</div>${!owner && confirmed ? '<p class="appointment-calendar-note">Скачиваемый календарь не обновляется автоматически. При отмене / переносе измените событие вручную; после импорта проверьте выбранные напоминания и разрешение уведомлений календаря. Это не push-уведомления сайта. Длительность приёма уточните у клиники.</p>' : ""}</article>`;
  }
  // "I'm running late": on the day of the visit the patient tells the clinic by how much.
  // "Book again": from the latest finished visit, with the same clinic, time and person.
  // The clinic takes requests up to 90 days ahead; further out, the check-up reminder
  // arrives on that date and opens the request already filled in.
  const AHEAD_DAYS = 90;
  let rebookId = "", rebookPrefill = null, recallNow = null;
  function addMonths(date, n) {
    const [y, m, d] = date.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
    t.setUTCDate(Math.min(d, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()));
    return t.toISOString().slice(0, 10);
  }
  const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const dotDate = s => s.split("-").reverse().join(".");
  function rebookDate(a, months) {
    const d = addMonths(a.confirmedDate || a.requestedDate, months), today = dateToday();
    return d <= today ? addDays(today, 1) : d;
  }
  function latestDone(list) {
    const day = a => a.confirmedDate || a.requestedDate;
    const done = list.filter(a => a.status === "completed").sort((a, b) => day(b).localeCompare(day(a)))[0];
    // A newer request means the patient has already booked again.
    return done && !list.some(a => a.id !== done.id && a.status !== "cancelled" && day(a) > day(done)) ? done.id : "";
  }
  // After a finished visit: 1–5 stars and a few optional words, read only by the clinic.
  const stars = n => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
  function reviewBlock(a) {
    const r = a.review, id = esc(a.id);
    const pick = (n) => `<div class="visit-stars" role="radiogroup" aria-label="Оценка визита">${[1,2,3,4,5].map(i => `<button type="button" class="visit-star" role="radio" aria-checked="${i === n}" aria-label="${i} из 5" data-review-star="${i}">★</button>`).join("")}</div>`;
    const form = `<form class="visit-review-form" data-review-form="${id}" ${r ? "hidden" : ""}>${pick(r?.rating || 0)}<input type="hidden" name="rating" value="${r?.rating || ""}"><label class="visit-review-text" ${r ? "" : "hidden"}>Что понравилось или что улучшить? (по желанию)<textarea class="input" name="comment" rows="2" maxlength="500">${esc(r?.comment || "")}</textarea></label><p class="small">Видит только клиника — без вашего имени и телефона. Другим пациентам показываем лишь среднюю оценку.</p><button class="button" type="submit" ${r ? "" : "hidden"}>${r ? "Сохранить оценку" : "Отправить оценку"}</button><p class="small" role="status" data-review-status></p></form>`;
    return `<div class="visit-review" data-review-box="${id}"><p class="visit-again-title"><span aria-hidden="true">★</span><span>${r ? "Ваша оценка" : "Как прошёл визит?"}</span></p>${r ? `<p class="visit-review-done"><span class="visit-review-stars" aria-label="${r.rating} из 5">${stars(r.rating)}</span>${r.comment ? `<span class="small">«${esc(r.comment)}»</span>` : ""}</p><button type="button" class="text-button" data-review-edit="${id}">Изменить</button>` : ""}${form}</div>`;
  }
  function rebookBlock(a) {
    if (a.id !== rebookId || !/^\d{4}-\d{2}-\d{2}$/.test(a.confirmedDate || a.requestedDate || "")) return "";
    const limit = addDays(dateToday(), AHEAD_DAYS), id = esc(a.id);
    const chips = [1, 3, 6, 12].map(n => {
      const d = rebookDate(a, n), set = d > limit && recallNow === n;
      return `<button type="button" class="visit-again-chip" data-rebook="${id}" data-months="${n}" aria-pressed="${set}"><b>${n === 1 ? "Через месяц" : "Через " + n + " мес"}</b><small>${dotDate(d)}</small></button>`;
    }).join("");
    return `<div class="visit-again"><p class="visit-again-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg><span>Записаться снова</span></p><p class="small">Клиника, время и ваши данные подставятся сами — останется проверить и отправить.</p><div class="visit-again-chips">${chips}</div><p class="small visit-again-status" data-rebook-status="${id}" role="status"></p></div>`;
  }
  function lateBlock(a) {
    if (!a.lateWindow && !a.lateMinutes) return "";
    const id = esc(a.id);
    const pick = a.lateWindow ? `<div class="visit-late-pick" data-late-pick="${id}" hidden><span>На сколько минут?</span><div>${[5, 10, 15, 20, 30].map(m => `<button type="button" class="visit-late-chip" data-late="${id}" data-minutes="${m}">${m} <span>мин</span></button>`).join("")}</div></div>` : "";
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>';
    return a.lateMinutes
      ? `<div class="visit-late"><p class="visit-late-sent" role="status">${icon}<span>Клиника знает: вы опоздаете примерно на ${Number(a.lateMinutes)} мин.</span></p>${a.lateWindow ? `<button type="button" class="text-button" data-late-open="${id}">Изменить</button>` : ""}${pick}</div>`
      : `<div class="visit-late"><button type="button" class="button secondary visit-late-btn" data-late-open="${id}">${icon}<span>Опаздываю</span></button>${pick}</div>`;
  }
  // A referral or test results attached to the visit. Stored with the visit; the clinic's
  // doctors see them only after the patient opens access (the existing clinical grant).
  function docsBlock(a) {
    const id = esc(a.id), docs = Array.isArray(a.documents) ? a.documents : [];
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
    const list = docs.map(d => `<li><span>${esc(d.title)}</span><button type="button" class="text-button" data-doc-show="${esc(d.id)}">Показать</button><button type="button" class="text-button visit-docs-del" data-doc-delete="${esc(d.id)}">Удалить</button><div class="visit-docs-img" data-doc-img="${esc(d.id)}"></div></li>`).join("");
    const access = docs.length
      ? (a.clinicAccess
        ? `<p class="visit-docs-access is-open">Врачи клиники видят эти файлы. <button type="button" class="text-button" data-doc-access="${id}" data-allow="0">Закрыть доступ</button></p>`
        : `<p class="visit-docs-access">Файлы видите только вы. <button type="button" class="text-button" data-doc-access="${id}" data-allow="1">Показать врачам этой клиники</button></p>`)
      : "";
    return `<section class="visit-docs" aria-label="Направление и анализы"><h4>${icon}<span>Направление и анализы</span></h4>${docs.length ? `<ul>${list}</ul>` : '<p class="small">Сфотографируйте направление, результаты анализов или выписку — врач посмотрит их до приёма.</p>'}${access}<div class="visit-docs-add"><select class="input" data-doc-kind="${id}" aria-label="Что прикрепляете"><option>Направление</option><option>Анализы</option><option>Выписка</option><option>Другое</option></select><label class="button secondary visit-docs-pick"><input type="file" accept="image/jpeg,image/png,image/webp" data-doc-file="${id}" hidden><span>Прикрепить фото</span></label></div><p class="small">Фото хранится в вашем аккаунте; данные о месте съёмки удаляются. Удалить можно в любой момент.</p></section>`;
  }
  // Public holidays in Kazakhstan with a fixed date. Clinics often keep a different
  // schedule on these days, so a visit that falls on one gets a gentle reminder.
  const HOLIDAYS = {
    "01-01": ["Новый год", "Жаңа жыл", "New Year"], "01-02": ["Новый год", "Жаңа жыл", "New Year"],
    "01-07": ["Рождество", "Рождество", "Orthodox Christmas"], "03-08": ["8 Марта", "8 Наурыз", "Women’s Day"],
    "03-21": ["Наурыз", "Наурыз мейрамы", "Nauryz"], "03-22": ["Наурыз", "Наурыз мейрамы", "Nauryz"], "03-23": ["Наурыз", "Наурыз мейрамы", "Nauryz"],
    "05-01": ["День единства народа Казахстана", "Қазақстан халқының бірлігі мерекесі", "Unity Day"],
    "05-07": ["День защитника Отечества", "Отан қорғаушы күні", "Defender of the Fatherland Day"],
    "05-09": ["День Победы", "Жеңіс күні", "Victory Day"], "07-06": ["День столицы", "Астана күні", "Capital Day"],
    "08-30": ["День Конституции", "Конституция күні", "Constitution Day"], "10-25": ["День Республики", "Республика күні", "Republic Day"],
    "12-16": ["День Независимости", "Тәуелсіздік күні", "Independence Day"], "12-31": ["канун Нового года", "Жаңа жыл қарсаңы", "New Year’s Eve"]
  };
  function holidayNote(date) {
    const m = /^\d{4}-(\d{2}-\d{2})$/.exec(String(date || ""));
    const name = m && HOLIDAYS[m[1]];
    if (!name) return "";
    const l = document.documentElement.lang === "kk" ? 1 : document.documentElement.lang === "en" ? 2 : 0;
    const text = [
      `${date} — праздничный день (${name[0]}). Клиника может работать по особому графику — уточните время заранее.`,
      `${date} — мереке күні (${name[1]}). Клиника басқа кестемен жұмыс істеуі мүмкін — уақытты алдын ала нақтылаңыз.`,
      `${date} is a public holiday (${name[2]}). The clinic may keep different hours — check the time in advance.`
    ][l];
    return `<p class="notice visit-holiday" data-no-translate><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 3v4M16 3v4M3.5 10h17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="m12 12.6.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="currentColor"/></svg><span>${esc(text)}</span></p>`;
  }
  async function openVisitPass(id, generation) {
    const fresh = await api("/api/booking/appointments", { cache: "no-store" });
    if (generation !== accountGeneration) return;
    const a = fresh.appointments.find(a => a.id === id);
    if (!a || a.status !== "confirmed" || !a.confirmedDate || !a.confirmedTime)
      throw Error("Подтверждённая запись не найдена. Обновите список: статус мог измениться.");
    const host = shell("Карточка для регистратуры");
    const date = new Intl.DateTimeFormat("ru-RU", {timeZone:"Asia/Almaty",day:"numeric",month:"long",year:"numeric"}).format(new Date(a.confirmedDate+"T12:00:00+05:00"));
    host.innerHTML = `<article class="visit-pass"><span class="eyebrow">Carevigate</span><p class="visit-pass-state">Запись подтверждена администратором</p><h2>${esc(a.clinicName)}</h2><p class="visit-pass-time">${esc(date)}<br>${esc(a.confirmedTime)} · Алматы</p><p>${esc(a.name||"")}</p>${a.clinicAddress?`<p>${esc(a.clinicAddress)}</p>`:""}<p class="small">Заявка № ${esc(a.id)}</p><p class="small">Статус проверен: ${esc(new Intl.DateTimeFormat("ru-RU",{timeZone:"Asia/Almaty",hour:"2-digit",minute:"2-digit"}).format(new Date()))}. Покажите карточку сотруднику. Электронный талон, если он доступен, оформляется отдельно.</p><button type="button" class="button secondary" data-pass-refresh>Проверить статус ещё раз</button><p role="status" data-pass-status></p></article>`;
    host.querySelector("[data-pass-refresh]").onclick = async e => {
      e.target.disabled = true;
      try { await openVisitPass(id,generation); }
      catch(error) { if(host.isConnected) { host.querySelector(".visit-pass-state").textContent="Требуется проверка актуальной записи";host.querySelector(".visit-pass-state").style.color="var(--warn)";host.querySelector(".visit-pass-time").textContent="Уточните дату и время записи";host.querySelector("[data-pass-status]").textContent=error.message;host.querySelector("[data-pass-refresh]").disabled=false; } }
    };
  }
  let accountGeneration = 0, pendingNotice = "", selectedClinic="";
  // A clinic's QR poster links to /booking?clinic=<id>. Kept for the tab until the
  // booking form opens, so signing in first does not lose the clinic.
  try{const qp=new URLSearchParams(location.search),id=qp.get('clinic');
    if(id){qp.delete('clinic');history.replaceState(history.state,'',location.pathname+(qp.size?'?'+qp:'')+location.hash);if(/^[A-Za-z0-9-]{1,36}$/.test(id))sessionStorage.setItem('cv-qr-clinic',JSON.stringify({id,at:Date.now()}));}}catch{}
  function qrClinic(){try{const v=JSON.parse(sessionStorage.getItem('cv-qr-clinic')||'null');sessionStorage.removeItem('cv-qr-clinic');return v&&Date.now()-v.at<3600000&&/^[A-Za-z0-9-]{1,36}$/.test(v.id)?v.id:'';}catch{return '';}}
  async function patient(host) {
    const generation = accountGeneration;
    host.innerHTML = '<p role="status">Загружаем ваши записи…</p>';
    try {
      const mode=host.dataset.liveView||'visits';
      const [{ clinics = [] } = {}, { appointments = [] } = {}] = await Promise.all([
        mode==='booking'?api("/api/booking/clinics"):Promise.resolve({clinics:[]}),
        mode==='visits'?api("/api/booking/appointments"):Promise.resolve({appointments:[]}),
      ]);
      if (!host.isConnected || generation !== accountGeneration) return;
      rebookId = mode === 'visits' ? latestDone(appointments) : "";
      host.innerHTML = mode==='booking' ? `<p>Отправьте заявку в клинику. Если клиника ведёт расписание в Carevigate, выберите свободное время врача — так подтвердят быстрее. Иначе дата и время — ваши пожелания, клиника согласует их с вами.</p><p class="small">Время указано по Алматы (UTC+5). При острой боли не ждите ответа на заявку: обратитесь в клинику напрямую.</p>${clinics.length ? `<form data-request-form><label>Клиника<select class="input" name="clinicId" required>${clinics.map(c => `<option value="${esc(c.id)}">${esc(c.name)} — ${esc(c.address)}</option>`).join("")}</select></label><div data-slot-picker></div><input type="hidden" name="providerId"><div data-care-booking-extra></div><label>Имя<input class="input" name="name" maxlength="80" autocomplete="name" required></label><label>Телефон для связи<input class="input" name="phone" type="tel" maxlength="25" autocomplete="tel" required></label><div class="form-grid"><label>Желаемая дата<input class="input" name="date" type="date" min="${dateToday()}" required></label><label>Желаемое время<input class="input" name="time" type="time" required></label></div><label class="check-row"><input type="checkbox" name="consent" required><span>Согласен на обработку имени и телефона администратором Carevigate, передачу выбранной клинике для организации визита и на сервисные сообщения об этой записи (подтверждение, напоминания за сутки и за час) в привязанный Telegram или на email. <a href="./privacy.html" target="_blank" rel="noopener">Политика конфиденциальности</a></span></label><label class="check-row"><input type="checkbox" name="recall"><span>Клиника может позвонить или написать мне, когда пора прийти снова. Необязательно, отозвать можно у этой записи.</span></label><div data-booking-notify></div><button class="button full" type="submit">Отправить заявку</button><p class="small booking-waitlist-hint">Нет удобного времени? <button type="button" class="text-button" data-open-waitlist>Встать в лист ожидания</button> — предложим время, как только кто-то отменит визит.</p></form>` : '<div class="notice">Клиники для записи ещё не подключены. Выберите реальную клинику на карте и свяжитесь с ней напрямую. Здесь появятся только клиники, согласившиеся принимать заявки.</div>'}<p role="status" data-service-status></p>` : `<div class="cv-visits-actions"><a class="button" href="${window.CarevigatePages.href('booking')}" data-live-nav="booking">Новая запись</a><a class="button secondary" href="${window.CarevigatePages.href('family')}" data-live-nav="family">Календарь</a><button type="button" class="button secondary" data-live-queue>Талон и очередь</button><details class="cv-visits-more"><summary>Другие действия</summary><button type="button" class="text-button" data-care-open>Семья и забота о визите</button><button type="button" class="text-button" data-clinical-open>История и связь с клиникой</button></details></div><p role="status" data-service-status></p><h3>Мои заявки</h3>${appointments.length ? appointments.map(a => visitCard(a, false)).join("") : "<p>У вас пока нет заявок.</p>"}<button class="button secondary" data-refresh>Обновить статусы</button>${appointments.length?'<details class="cv-preparation-details" data-visit-preparation><summary>Подготовка и итоги визита</summary><div data-visit-preparation-content></div></details>':''}`;
      host.querySelectorAll('[data-live-nav]').forEach(link=>link.onclick=e=>{if(e.metaKey||e.ctrlKey)return;e.preventDefault();window.DentalDemo.navigate(link.dataset.liveNav);});
      host.querySelector('[data-live-queue]')?.addEventListener('click',()=>window.EmQadam.open('queue'));
      host.querySelector('[data-visit-preparation]')?.addEventListener('toggle',event=>{if(event.target.open&&!event.target.dataset.mounted){event.target.dataset.mounted='true';window.EmQadamVisit?.mount(event.target.querySelector('[data-visit-preparation-content]'));}});
      if(mode==='visits')window.CarevigateRecap?.mount(host,appointments);
      if(mode==='visits'&&pendingNotice){message(host,pendingNotice);pendingNotice='';}

      const f = host.querySelector("form[data-request-form]");
      if (f) {
        // From a clinic's QR poster: /booking?clinic=<id> opens the form with that clinic chosen.
        const fromQr=qrClinic();
        if(fromQr&&!selectedClinic)selectedClinic=fromQr;
        f.dataset.qrClinic=fromQr&&clinics.some(c=>c.id===fromQr)?fromQr:'';
        if(selectedClinic&&clinics.some(c=>c.id===selectedClinic))f.elements.clinicId.value=selectedClinic;
        selectedClinic='';
        f.elements.name.value =
          window.DentalAccount?.current()?.profile?.name || "";
        let pre=rebookPrefill;rebookPrefill=null;
        const link=new URLSearchParams(location.search).get('rebook');
        if(link){history.replaceState(history.state,'',location.pathname+location.hash);
          // From the check-up reminder: the date is the first day the clinic can take.
          if(!pre&&/^[0-9a-f-]{36}$/i.test(link))try{const a=(await api('/api/booking/appointments')).appointments?.find(x=>x.id===link);if(a)pre={clinicId:a.clinicId,clinicName:a.clinicName,date:addDays(dateToday(),1),time:a.confirmedTime||a.requestedTime,name:a.name,phone:a.phone,familyId:a.familyId||""};}catch{}
          if(!host.isConnected||generation!==accountGeneration)return;}
        if(pre&&!clinics.some(c=>c.id===pre.clinicId)){message(host,'Клиника из прошлого визита сейчас не принимает заявки. Выберите другую.');pre=null;}
        if(pre){f.dataset.rebook=pre.clinicId;f.elements.clinicId.value=pre.clinicId;f.elements.date.value=pre.date;if(/^\d{2}:\d{2}$/.test(pre.time||''))f.elements.time.value=pre.time;f.elements.phone.value=pre.phone||'';if(!pre.familyId&&pre.name)f.elements.name.value=pre.name;
          f.insertAdjacentHTML('beforebegin',`<p class="notice visit-again-note">Заполнили по прошлому визиту в «${esc(pre.clinicName||'')}». Проверьте дату и время, отметьте согласие и отправьте.</p>`);}
        Promise.resolve(window.DentalCare?.enhanceBooking?.(f)).then(()=>{const s=f.elements.familyId;if(pre?.familyId&&s&&[...s.options].some(o=>o.value===pre.familyId)){s.value=pre.familyId;s.dispatchEvent(new Event('change'));}f.elements.clinicId.dispatchEvent(new Event('change'));});
        if(pre)setTimeout(()=>{if(f.isConnected){f.elements.consent.scrollIntoView({block:'center',behavior:'smooth'});f.elements.consent.focus({preventScroll:true});}},300);
        attachSlots(f, clinics);
        window.DentalNotifications?.attachBooking?.(f);
        f.querySelector('[data-open-waitlist]')?.addEventListener('click',()=>window.DentalCare?.openWaitlist?.());
        f.addEventListener("input", () => {
          const out = host.querySelector("[data-service-status]");
          if (out?.dataset.validation === "time") {
            out.textContent = "";
            delete out.dataset.validation;
          }
        });
        f.elements.date.max = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Almaty",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(Date.now() + 90 * 86400000));
        let requestId = crypto.randomUUID();
        f.onsubmit = async e => {
          e.preventDefault();
          if (!f.reportValidity()) return;
          const b = f.querySelector("button[type=submit]");
          const chosen = +new Date(
            f.elements.date.value + "T" + f.elements.time.value + ":00+05:00"
          );
          if (!Number.isFinite(chosen) || chosen <= Date.now()) {
            message(
              host,
              "Выберите будущее время приёма по Алматы. Для сегодняшней даты укажите время позже текущего."
            );
            const out = host.querySelector("[data-service-status]");
            if (out) out.dataset.validation = "time";
            f.elements.time.focus();
            return;
          }
          b.disabled = true;
          try {
            const notice = await window.DentalNotifications?.beforeBooking?.(f);
            const p = formData(f);
            await post("/api/booking/appointments", {
              clinicId: p.clinicId,
              name: p.name,
              ...(p.familyId ? { familyId: p.familyId } : {}),
              phone: p.phone,
              date: p.date,
              time: p.time,
              ...(p.providerId && p.serviceId ? { providerId: p.providerId, serviceId: p.serviceId } : {}),
              consent: p.consent === "on",
              ...(p.recall === "on" ? { recall: true } : {}),
              requestId,
              // Where the booking came from, for the clinic's own statistics.
              source: f.dataset.qrClinic && f.dataset.qrClinic === p.clinicId ? "qr" : f.dataset.rebook && f.dataset.rebook === p.clinicId ? "rebook" : "site",
            });
            pendingNotice = "Заявка получена. Дождитесь подтверждения даты и времени клиникой. " + (notice?.warning || "");
            if(window.DentalDemo){document.getElementById('live-services-dialog')?.close();window.DentalDemo.navigate('visits');}
            else {await patient(host);message(host,pendingNotice);pendingNotice='';}

          } catch (e) {
            message(host, e.message);
            b.disabled = false;
          }
        };
      }
      host.querySelectorAll("[data-visit-move]").forEach(f => {
        f.elements.date.max = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 90 * 86400000));
        const list = f.querySelector("[data-move-slots]");
        f.elements.date.onchange = () => {
          if (!f.dataset.provider || !f.elements.date.value) { list.innerHTML = ""; return; }
          slotList(list, f.dataset.clinic, f.elements.date.value, f.dataset.service, (_doc, t) => { f.elements.time.value = t; }, { doctorId: f.dataset.provider, exclude: f.dataset.visitMove });
        };
        f.elements.time.addEventListener("input", () => list.querySelectorAll("[data-slot]").forEach(b => b.setAttribute("aria-pressed", "false")));
        f.onsubmit = async e => {
          e.preventDefault();
          if (!f.reportValidity()) return;
          if (+new Date(f.elements.date.value + "T" + f.elements.time.value + ":00+05:00") <= Date.now()) { message(host, "Выберите будущее время по Алматы."); return; }
          const b = f.querySelector("[type=submit]");
          b.disabled = true;
          try {
            await post("/api/clinical/appointments/" + encodeURIComponent(f.dataset.visitMove) + "/reschedule", { date: f.elements.date.value, time: f.elements.time.value, consent: true });
            pendingNotice = "Запрос на перенос отправлен. Клиника подтвердит новое время или предложит другое — придёт уведомление.";
            await patient(host);
          } catch (err) { message(host, err.message); }
          finally { if (b.isConnected) b.disabled = false; }
        };
      });
      host.querySelectorAll("[data-move-cancel]").forEach(b => (b.onclick = async () => {
        b.disabled = true;
        try { await post("/api/clinical/reschedules/" + encodeURIComponent(b.dataset.moveCancel) + "/cancel", {}); pendingNotice = "Запрос на перенос отменён. Остаётся прежнее время."; await patient(host); }
        catch (err) { message(host, err.message); }
        finally { if (b.isConnected) b.disabled = false; }
      }));
      host.querySelectorAll("[data-visit-pass]").forEach(button => {
        button.onclick = async () => {
          button.disabled = true;
          try { await openVisitPass(button.dataset.visitPass,generation); }
          catch(error) { if(host.isConnected && generation === accountGeneration) message(host,error.message); }
          finally { if(button.isConnected) button.disabled=false; }
        };
      });
      host.querySelectorAll("[data-visit-calendar]").forEach(
        button =>
          (button.onclick = async () => {
            button.disabled = true;
            try {
              const fresh = await api("/api/booking/appointments", {
                cache: "no-store",
              });
              if (!host.isConnected || generation !== accountGeneration) return;
              const visit = fresh.appointments.find(
                a => a.id === button.dataset.visitCalendar
              );
              if (!visit) throw Error("Заявка не найдена. Обновите список.");
              window.DentalVisitCalendar.download({
                ...visit,
                reminderMinutes: window.DentalVisitCalendar.reminders(
                  button
                    .closest("article")
                    .querySelector("[data-visit-reminder]").value
                ),
              });
              message(
                host,
                "Файл календаря подготовлен по текущему состоянию заявки. После импорта проверьте время, напоминания и разрешение уведомлений календаря."
              );
            } catch (error) {
              message(
                host,
                error.message || "Не удалось подготовить календарь."
              );
            } finally {
              if (button.isConnected) button.disabled = false;
            }
          })
      );
      host.querySelectorAll("[data-visit-questions]").forEach(
        button =>
          (button.onclick = () => {
            const details = [
              ...host.querySelectorAll("[data-visit-question-text]"),
            ].find(
              d => d.dataset.visitQuestionText === button.dataset.visitQuestions
            );
            if (!details) return;
            details.hidden = false;
            details.open = true;
            details.querySelector("pre").textContent =
              window.DentalVisitCalendar.questions(
                appointments.find(a => a.id === button.dataset.visitQuestions)
              );
          })
      );
      host.querySelectorAll("[data-visit-copy]").forEach(
        button =>
          (button.onclick = async () => {
            const out = button.parentElement.querySelector("[role=status]");
            try {
              await window.DentalVisitCalendar.copy(
                appointments.find(a => a.id === button.dataset.visitCopy)
              );
              out.textContent =
                "Вопросы скопированы. Отправьте их клинике самостоятельно.";
            } catch (error) {
              out.textContent = error.message;
            }
          })
      );
      host.querySelector("[data-refresh]")?.addEventListener("click", () => patient(host));
      host.querySelectorAll('[data-visit-indoor]').forEach(b=>b.onclick=()=>window.EmQadam?.openRoute(b.dataset.visitIndoor));host.querySelectorAll('[data-clinic-route]').forEach(b=>b.onclick=()=>window.CvClinicRoute?.open({clinicId:b.dataset.clinicRoute,name:b.dataset.clinicName,address:b.dataset.clinicAddress,visitAt:b.dataset.clinicVisit}));
      host.querySelectorAll('[data-doc-file]').forEach(input=>input.onchange=async()=>{
        const file=input.files?.[0];if(!file)return;const id=input.dataset.docFile,label=input.closest('label');label?.classList.add('is-busy');
        try{
          if(!window.DentalClinical?.prepareImage)throw Error('Обновите страницу и попробуйте ещё раз.');
          const kind=host.querySelector(`[data-doc-kind="${CSS.escape(id)}"]`)?.value||'Направление';
          const image=await window.DentalClinical.prepareImage(file);
          await post('/api/clinical/appointments/'+encodeURIComponent(id)+'/documents',{title:(kind+' · '+new Date().toLocaleDateString('ru-RU')).slice(0,160),image,consent:true});
          await patient(host);message(host,'Фото прикреплено.');
        }catch(e){message(host,e.message);}finally{input.value='';label?.classList.remove('is-busy');}
      });
      host.querySelectorAll('[data-doc-show]').forEach(b=>b.onclick=()=>{
        const box=host.querySelector(`[data-doc-img="${CSS.escape(b.dataset.docShow)}"]`);if(!box)return;
        if(box.childElementCount){box.replaceChildren();b.textContent='Показать';return;}
        const img=document.createElement('img');img.alt='Прикреплённое фото';img.loading='lazy';img.src='/api/clinical/documents/'+encodeURIComponent(b.dataset.docShow)+'/content';
        img.onerror=()=>{box.textContent='Фото недоступно.';};box.append(img);b.textContent='Скрыть';
      });
      host.querySelectorAll('[data-doc-delete]').forEach(b=>b.onclick=async()=>{
        if(!ask('Удалить это фото?'))return;b.disabled=true;
        try{await post('/api/clinical/documents/'+encodeURIComponent(b.dataset.docDelete),{}, 'DELETE');await patient(host);message(host,'Фото удалено.');}catch(e){message(host,e.message);b.disabled=false;}
      });
      host.querySelectorAll('[data-doc-access]').forEach(b=>b.onclick=async()=>{
        const allow=b.dataset.allow==='1';
        if(allow&&!ask('Разрешить подтверждённым врачам этой клиники видеть данные этого визита, прикреплённые фото и отвечать на вопросы?'))return;
        b.disabled=true;
        try{await post('/api/clinical/appointments/'+encodeURIComponent(b.dataset.docAccess)+'/access',{allow,consent:true},'PUT');await patient(host);message(host,allow?'Врачи клиники теперь видят файлы этого визита.':'Доступ врачей закрыт.');}catch(e){message(host,e.message);b.disabled=false;}
      });
      if(rebookId)api('/api/notifications').then(d=>{if(!host.isConnected||generation!==accountGeneration)return;recallNow=Number(d.preferences?.recallMonths)||0;const a=appointments.find(x=>x.id===rebookId),limit=addDays(dateToday(),AHEAD_DAYS);if(a)host.querySelectorAll('[data-rebook]').forEach(x=>x.setAttribute('aria-pressed',String(Number(x.dataset.months)===recallNow&&rebookDate(a,recallNow)>limit)));}).catch(()=>{});
      host.querySelectorAll('[data-review-form]').forEach(f=>{
        const set=n=>{f.elements.rating.value=n;f.querySelectorAll('[data-review-star]').forEach(b=>{const i=Number(b.dataset.reviewStar);b.setAttribute('aria-checked',String(i===n));b.classList.toggle('on',i<=n);});f.querySelector('.visit-review-text').hidden=false;f.querySelector('button[type=submit]').hidden=false;};
        if(f.elements.rating.value)set(Number(f.elements.rating.value));
        f.querySelectorAll('[data-review-star]').forEach(b=>b.onclick=()=>set(Number(b.dataset.reviewStar)));
        f.onsubmit=async e=>{e.preventDefault();const n=Number(f.elements.rating.value),out=f.querySelector('[data-review-status]'),btn=f.querySelector('button[type=submit]');if(!n){out.textContent='Выберите от 1 до 5 звёзд.';return;}
          btn.disabled=true;try{await api(`/api/booking/appointments/${encodeURIComponent(f.dataset.reviewForm)}/review`,{method:'PUT',body:JSON.stringify({rating:n,comment:f.elements.comment.value.trim()})});pendingNotice='Спасибо! Оценка сохранена.';await patient(host);}catch(err){out.textContent=err.message;}finally{if(btn.isConnected)btn.disabled=false;}};
      });
      host.querySelectorAll('[data-review-edit]').forEach(b=>b.onclick=()=>{b.hidden=true;const f=host.querySelector(`[data-review-form="${CSS.escape(b.dataset.reviewEdit)}"]`);if(f){f.hidden=false;host.querySelector(`[data-review-box="${CSS.escape(b.dataset.reviewEdit)}"] .visit-review-done`)?.setAttribute('hidden','');}});
      // From the "how was your visit" notification: straight to the stars.
      {const qp=new URLSearchParams(location.search),rv=qp.get('review');if(rv&&mode==='visits'){qp.delete('review');history.replaceState(history.state,'',location.pathname+(qp.size?'?'+qp:'')+location.hash);const box=/^[0-9a-f-]{36}$/i.test(rv)&&host.querySelector(`[data-review-box="${CSS.escape(rv)}"]`);if(box)setTimeout(()=>{box.scrollIntoView({block:'center',behavior:'smooth'});box.querySelector('[data-review-star]')?.focus({preventScroll:true});},300);}}
      host.querySelectorAll('[data-rebook]').forEach(b=>b.onclick=async()=>{
        const a=appointments.find(x=>x.id===b.dataset.rebook);if(!a)return;
        const n=Number(b.dataset.months),d=rebookDate(a,n),out=host.querySelector(`[data-rebook-status="${CSS.escape(a.id)}"]`);
        if(d<=addDays(dateToday(),AHEAD_DAYS)){rebookPrefill={clinicId:a.clinicId,clinicName:a.clinicName,date:d,time:a.confirmedTime||a.requestedTime,name:a.name,phone:a.phone,familyId:a.familyId||""};window.DentalDemo.navigate('booking');return;}
        b.disabled=true;
        try{await post('/api/notifications/recall',{months:n},'PUT');recallNow=n;
          host.querySelectorAll(`[data-rebook="${CSS.escape(a.id)}"]`).forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
          out.textContent=`Клиника принимает заявки не дальше чем на 3 месяца вперёд. ${dotDate(d)} пришлём напоминание — заявка откроется уже заполненной, останется нажать «Отправить».`;}
        catch(e){out.textContent=e.message;if(e.status===409){const go=document.createElement('button');go.type='button';go.className='text-button';go.textContent='Включить уведомления';go.onclick=()=>window.DentalNotifications?.open();out.append(' ',go);}}
        finally{b.disabled=false;}
      });
      host.querySelectorAll('[data-late-open]').forEach(b=>b.onclick=()=>{const pick=host.querySelector(`[data-late-pick="${CSS.escape(b.dataset.lateOpen)}"]`);if(!pick)return;pick.hidden=!pick.hidden;b.setAttribute('aria-expanded',String(!pick.hidden));if(!pick.hidden)pick.querySelector('button')?.focus();});
      host.querySelectorAll('[data-late]').forEach(b=>b.onclick=async()=>{
        b.disabled=true;try{await post('/api/booking/appointments/'+encodeURIComponent(b.dataset.late)+'/late',{minutes:Number(b.dataset.minutes)});await patient(host);}catch(e){message(host,e.message);}finally{if(b.isConnected)b.disabled=false;}
      });
      host.querySelectorAll('[data-visit-attendance]').forEach(b=>b.onclick=async()=>{
        b.disabled=true;try{await post('/api/booking/appointments/'+encodeURIComponent(b.dataset.visitAttendance)+'/attendance',{slotStamp:b.dataset.stamp});await patient(host);}catch(e){message(host,e.message);}finally{if(b.isConnected)b.disabled=false;}
      });
      host.querySelectorAll("[data-recall-off]").forEach(b => (b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await fetch("/api/booking/appointments/" + encodeURIComponent(b.dataset.recallOff) + "/recall", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
          if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || "Не удалось отозвать согласие. Попробуйте ещё раз.");
          pendingNotice = "Согласие отозвано: клиника больше не видит вас в списке приглашений.";
          await patient(host);
        } catch (e) { message(host, e.message); if (b.isConnected) b.disabled = false; }
      }));
      host.querySelectorAll("[data-cancel]").forEach(
        b =>
          (b.onclick = async () => {
            if (!ask("Отменить заявку?")) return;
            b.disabled = true;
            try {
              await post(
                "/api/booking/appointments/" +
                  encodeURIComponent(b.dataset.cancel) +
                  "/cancel",
                {}
              );
              await patient(host);
            } catch (e) {
              message(host, e.message);
              b.disabled = false;
            }
          })
      );
    } catch (e) {
      if (generation !== accountGeneration || !host.isConnected) return;
      host.innerHTML = `<p role="status">${esc(e.message)}</p>${e.status === 401 ? '<button class="button" data-service-login>Войти через Google или Telegram</button>' : ""}<button class="button secondary" data-retry>Повторить</button>`;
      const login = host.querySelector("[data-service-login]");
      if (login)
        login.onclick = () => {
          document.getElementById("live-services-dialog")?.close();
          window.DentalAccount.open();
        };
      host.querySelector("[data-retry]").onclick = () => patient(host);
    }
  }
  async function owner() {
    const host = shell("Клиники и заявки");
    host.innerHTML = "<p>Загрузка…</p>";
    try {
      const d = await api("/api/owner/booking");
      if (!host.isConnected) return;
      host.innerHTML = `<p>Заявки поступают вам. Перед подтверждением свяжитесь с пациентом и клиникой, согласуйте время. Менеджерам можно выдать отдельный доступ к своей клинике. Напоминания работают только при подключённом канале и согласии пациента.</p><h3>Подключить клинику</h3><form data-clinic-form><label>Название<input name="name" maxlength="120" required></label><label>Адрес<input name="address" maxlength="240" required></label><label>Телефон клиники<input name="phone" type="tel" maxlength="25" required></label><label><input type="checkbox" name="agreementConfirmed" required>Я договорился с клиникой о приёме заявок и проверил её контакты.</label><label><input type="checkbox" name="active">Открыть приём заявок</label><button class="button" type="submit">Добавить клинику</button></form><p role="status" data-service-status></p><h3>Подключённые клиники</h3>${d.clinics.map(c => `<article class="panel"><strong>${esc(c.name)}</strong><p>${esc(c.address)} · ${esc(c.phone)}</p><button class="button secondary" data-clinic="${esc(c.id)}" data-active="${c.active}">${c.active ? "Приостановить заявки" : "Открыть приём заявок"}</button></article>`).join("") || "<p>Клиник ещё нет.</p>"}<h3>Последние заявки (до 200)</h3>${d.appointments.map(a => visitCard(a, true)).join("") || "<p>Заявок пока нет.</p>"}<h3>Интерес к тарифам</h3><p>${d.subscriptionRequests.length} сохранённых выборов. Это не платежи и не активные подписки.</p><button class="button secondary" data-refresh>Обновить</button>`;
      const f = host.querySelector("form");
      f.onsubmit = async e => {
        e.preventDefault();
        if (!f.reportValidity()) return;
        const p = formData(f),
          b = f.querySelector("button");
        b.disabled = true;
        try {
          await post("/api/owner/booking/clinics", {
            name: p.name,
            address: p.address,
            phone: p.phone,
            agreementConfirmed: p.agreementConfirmed === "on",
            active: p.active === "on",
          });
          await owner();
        } catch (e) {
          message(host, e.message);
          b.disabled = false;
        }
      };
      host.querySelector("[data-refresh]").onclick = owner;
      host.querySelectorAll("[data-clinic]").forEach(
        b =>
          (b.onclick = async () => {
            b.disabled = true;
            try {
              await post(
                "/api/owner/booking/clinics/" + b.dataset.clinic,
                { active: b.dataset.active !== "true" },
                "PATCH"
              );
              await owner();
            } catch (e) {
              message(host, e.message);
              b.disabled = false;
            }
          })
      );
      for (const action of ["confirm", "cancel", "complete"])
        host.querySelectorAll("[data-" + action + "]").forEach(
          b =>
            (b.onclick = async () => {
              let payload = {
                status: {
                  confirm: "confirmed",
                  cancel: "cancelled",
                  complete: "completed",
                }[action],
              };
              if (action === "confirm") {
                const date = prompt(
                  "Дата, согласованная с клиникой (ГГГГ-ММ-ДД, Алматы)",
                  b.dataset.date
                );
                if (!date) return;
                const time = prompt(
                  "Согласованное время (ЧЧ:ММ, Алматы)",
                  b.dataset.time
                );
                if (
                  !time ||
                  !ask("Пациент и клиника подтвердили это время?")
                )
                  return;
                payload = { ...payload, date, time };
                try {
                  const d=await api('/api/owner/clinic-desk/'+encodeURIComponent(b.dataset.clinicId)+'/schedule');
                  if(d.configuration){
                    const doctors=d.configuration.providers.filter(x=>x.active),services=d.configuration.services.filter(x=>x.active);
                    const pi=Number(prompt('Выберите врача по номеру:\n'+doctors.map((p,i)=>(i+1)+'. '+p.name).join('\n')))-1;
                    const si=Number(prompt('Выберите услугу по номеру:\n'+services.map((p,i)=>(i+1)+'. '+p.name+' · '+p.durationMinutes+' мин.').join('\n')))-1;
                    if(!doctors[pi]||!services[si])return;
                    payload={...payload,providerId:doctors[pi].id,serviceId:services[si].id};
                  }
                } catch(e){message(host,e.message);return;}
              } else if (!ask("Подтвердить изменение статуса?")) return;
              b.disabled = true;
              try {
                await post(
                  "/api/owner/booking/appointments/" + b.dataset[action],
                  payload,
                  "PATCH"
                );
                await owner();
              } catch (e) {
                message(host, e.message);
                b.disabled = false;
              }
            })
        );
    } catch (e) {
      host.textContent = e.message;
    }
  }
  const billing = {
    render: () =>
      `<section class="panel live-services-page"><span class="eyebrow">Тарифы Carevigate</span><h1>Выберите подходящий тариф</h1><p>Онлайн-оплата готовится к подключению. Сейчас можно сохранить выбор в аккаунте: это не покупка, деньги не списываются и платная подписка не активируется.</p><div class="profile-cards">${[
        ["patient", "Пациент", "Бесплатно"],
        ["doctor", "Врач Pro", "9 900 ₸ / месяц"],
        ["clinic", "Клиника", "29 900 ₸ / месяц"],
      ]
        .map(
          ([id, name, price]) =>
            `<article class="panel"><h2>${name}</h2><strong>${price}</strong><p>${id === "patient" ? "Поиск клиники, заявки на визит и подготовка к приёму." : "Планируемый тариф. Итоговые функции и цена будут подтверждены перед покупкой."}</p><button class="button ${id === "patient" ? "secondary" : ""}" data-live-plan="${id}">${id === "patient" ? "Записаться в клинику" : "Сохранить выбор"}</button></article>`
        )
        .join(
          ""
        )}</div><p data-service-status role="status"></p><p class="small">Платёжная карта не требуется. После подключения банка оплата будет проходить на защищённой странице провайдера с отдельным подтверждением суммы.</p></section>`,
    bind: () => {
      document.querySelectorAll("[data-live-plan]").forEach(
        b =>
          (b.onclick = async () => {
            if (b.dataset.livePlan === "patient") {
              open();
              return;
            }
            b.disabled = true;
            const host = b.closest("section");
            try {
              await post("/api/subscriptions/requests", {
                plan: b.dataset.livePlan,
              });
              message(
                host,
                "Выбор сохранён в аккаунте. Подписка не активирована, деньги не списаны."
              );
            } catch (e) {
              message(host, e.message);
            } finally {
              b.disabled = false;
            }
          })
      );
    },
    reset: () => {},
    sync: () => {},
  };
  function open() {
    window.DentalDemo.navigate("booking");
  }
  document.addEventListener("dental-account-logout", () => {
    accountGeneration++;
    document.getElementById("live-services-dialog")?.close();
    document.querySelectorAll("[data-live-appointments]").forEach(h => {
      h.textContent = "Войдите в аккаунт, чтобы увидеть заявки.";
    });
  });
  window.DentalLiveServices = {
    open,
    selectClinic:id=>{selectedClinic=String(id||"");},
    owner,
    render: (title = "Мои визиты", mode = "visits") =>
      `<section class="panel live-services-page"><h1>${esc(title)}</h1><div data-live-appointments data-live-view="${mode==='booking'?'booking':'visits'}"></div></section>`,
  };
  window.DentalDemoBilling = billing;
  document.addEventListener("click", e => {
    const action=e.target.closest('[data-visit-preparation-content] [data-eq-action]');if(action){if(action.dataset.eqAction==='book')window.DentalDemo.navigate('booking');if(action.dataset.eqAction==='login')window.DentalAccount.open();}
    const b = e.target.closest("[data-real-booking],[data-real-owner]");
    if (b) {
      e.preventDefault();
      b.hasAttribute("data-real-owner") ? owner() : open();
    }
  });
  function mount() {
    document
      .querySelectorAll("[data-live-appointments]:not([data-loaded])")
      .forEach(h => {
        h.dataset.loaded = "true";
        patient(h);
      });
    const main = document.querySelector("#main");
    const tools = main && window.DentalWorkspaceTools(main, "patient");
    if (tools && !["services","home"].includes(main.dataset.route) && !main.querySelector("[data-real-booking]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.realBooking = "";
      b.textContent = "Запись в клинику · Мои заявки";
      b.style.marginBottom = "16px";
      const ai = tools.querySelector("[data-patient-ai]");
      if (ai) ai.before(b);
      else tools.append(b);
    }
    const ownerHost = document.querySelector(
      "#account-content [data-owner-panel]"
    )?.parentElement;
    if (ownerHost && !ownerHost.querySelector("[data-real-owner]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button full";
      b.dataset.realOwner = "";
      b.textContent = "Клиники и заявки пациентов";
      b.style.margin = "16px 0";
      ownerHost.prepend(b);
    }
  }
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });

  mount();
})();
