(() => {
  "use strict";
  const M = window.DentalFamilyScheduleModel,
    esc = x =>
      String(x ?? "").replace(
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
  let month = M.today().slice(0, 7),
    selected = "",
    person = "all",
    buffer = 60,
    data = null,
    epoch = 0,
    controller = null,
    fetchedAt = 0;
  const statuses = {
    requested: "Заявка · время не подтверждено",
    confirmed: "Подтверждено",
    cancelled: "Отменено",
    completed: "Завершено",
  };
  // Dates follow the page language (Kazakh by default), not always Russian.
  const locale = () => ({ kk: "kk-KZ", en: "en-GB" })[document.documentElement.lang] || "ru-RU";
  const longDate = date =>
    new Intl.DateTimeFormat(locale(), {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(date + "T00:00:00Z"));
  const monthTitle = () =>
    new Intl.DateTimeFormat(locale(), {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(new Date(month + "-01T00:00:00Z"));
  function render() {
    return '<div class="page-head"><div><span class="eyebrow">ВАШИ РЕАЛЬНЫЕ ЗАПИСИ</span><h1>Календарь визитов</h1><p>Приёмы для себя и близких — в одном календаре. Проверьте время, дорогу и необходимость сопровождения.</p></div></div><div data-family-schedule><p role="status">Загрузка…</p></div>';
  }
  const personName = a =>
    data.members.find(m => m.id === a.familyId)?.name ||
    a.name ||
    "Запись аккаунта";
  function visible() {
    return M.visits(data.appointments).filter(
      a =>
        person === "all" ||
        (person === "self" ? !a.familyId : a.familyId === person)
    );
  }
  async function load(host) {
    const ready=await window.DentalAccount?.ready;
    if(!host.isConnected)return;
    if(!window.DentalAccount?.current()?.profile){host.innerHTML=`<section class="panel"><h2>${ready===false?'Не удалось проверить вход':'Ваш календарь визитов'}</h2><p>${ready===false?'Сервер не ответил. Повторите вход или вернитесь позже.':'Войдите, чтобы увидеть записи для себя и близких. Календарь показывает ваши заявки и подтверждения, а не свободные слоты клиник.'}</p><button class="button" data-account-open>Войти / открыть профиль</button></section>`;return;}
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const n = ++epoch,
      owner = window.DentalAccount?.current()?.id;
    host.innerHTML = '<p role="status">Обновляем расписание…</p>';
    const timeout = setTimeout(() => current.abort(), 8000);
    try {
      if (window.DENTALX_DEMO_SINGLE_FILE)
        throw Error(
          "Для реальных записей откройте опубликованный сайт и войдите в аккаунт."
        );
      const r = await fetch(
        "/api/family-schedule?" + new URLSearchParams({ month }),
        {
          credentials: "same-origin",
          cache: "no-store",
          signal: current.signal,
        }
      );
      const value = await r.json();
      if (!r.ok) throw Error(value.error || "Не удалось загрузить расписание.");
      if (
        n !== epoch ||
        !host.isConnected ||
        owner !== window.DentalAccount?.current()?.id
      )
        return;
      if (
        !Array.isArray(value.members) ||
        !Array.isArray(value.appointments) ||
        value.month !== month
      )
        throw Error("Некорректный ответ расписания.");
      data = value;
      fetchedAt = Date.now();
      if (
        person !== "all" &&
        person !== "self" &&
        !data.members.some(m => m.id === person)
      )
        person = "all";
      paint(host);
    } catch (e) {
      if (n === epoch && host.isConnected) {
        data = null;
        host.innerHTML = `<section class="panel"><h2>Расписание пока недоступно</h2><p role="status">${esc(e.name === "AbortError" ? "Запрос занял слишком много времени. Повторите." : e.message)}</p><button class="button secondary" data-fs-reload>Повторить</button><button class="text-button" data-account-open>Открыть профиль / войти</button></section>`;
      }
    } finally {
      clearTimeout(timeout);
      if (controller === current) controller = null;
    }
  }
  function calendar(rows) {
    const info = M.monthInfo(month),
      days = Array.from({ length: info.count }, (_, i) => i + 1),
      today = M.today();
    return `<section class="panel fs-calendar" aria-label="Календарь месяца"><div class="fs-weekdays" aria-hidden="true">${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map(d => `<span>${d}</span>`).join("")}</div><div class="fs-days">${'<span aria-hidden="true"></span>'.repeat(info.offset)}${days
      .map(day => {
        const date = month + "-" + String(day).padStart(2, "0"),
          visits = rows.filter(a => a.date === date);
        return `<button class="fs-day" type="button" data-fs-day="${date}" aria-pressed="${selected === date}" ${today === date ? 'aria-current="date"' : ""} aria-label="${esc(longDate(date))}: записей ${visits.length}"><span>${day}</span>${visits.length ? `<small>${visits.length}</small>` : ""}${visits.some(a => a.status === "confirmed") ? '<i class="fs-day-dot" aria-hidden="true"></i>' : ""}</button>`;
      })
      .join(
        ""
      )}</div><p class="small">Точка — есть подтверждённый приём. Число — все показанные записи на день, включая заявки и отменённые.</p><button class="text-button" type="button" data-fs-all>Показать весь месяц</button></section>`;
  }
  function warnings() {
    const result = M.closeVisits(data.appointments, buffer);
    return `<section class="panel fs-check"><h2>Проверка времени</h2><label>Обратить внимание, если между началами меньше<select class="input" data-fs-buffer>${[15, 30, 60, 90, 120].map(n => `<option value="${n}" ${n === buffer ? "selected" : ""}>${n} минут</option>`).join("")}</select></label><p class="small">Проверяем будущие подтверждённые приёмы всей семьи в выбранном месяце. Длительность визитов, дорога и сопровождение неизвестны: это повод уточнить расписание, а не доказательство пересечения.</p>${result.pairs.map(p => `<article class="fs-warning"><strong>${p.gapMinutes === 0 ? "Одинаковое время начала" : "Между началами " + p.gapMinutes + " мин"}</strong><p>${esc(personName(p.first))} · ${esc(longDate(p.first.date))} ${esc(p.first.time)}<br>${esc(p.first.clinicName)}</p><p>${esc(personName(p.second))} · ${esc(longDate(p.second.date))} ${esc(p.second.time)}<br>${esc(p.second.clinicName)}</p><button class="text-button" type="button" data-fs-inspect="${p.first.date}">Показать записи дня</button></article>`).join("") || "<p>Среди показанных записей нет близких начал приёма по выбранному интервалу.</p>"}${result.more ? `<p class="small">Показаны первые 20 пар из ${result.total}. Просмотрите записи месяца.</p>` : ""}<p class="small">Расписание не меняется автоматически. Перенос подтверждает клиника.</p></section>`;
  }
  function cards(rows) {
    const list = selected ? rows.filter(a => a.date === selected) : rows;
    return `<section class="panel fs-agenda"><div class="fs-agenda-head"><h2>${selected ? esc(longDate(selected)) : "Записи месяца"}</h2><span class="pill">${list.length}</span></div>${list.map(a => `<article class="fs-visit"><div class="fs-visit-top"><strong>${esc(a.time)}</strong><span class="pill ${a.status === "confirmed" && a.hasConfirmedTime ? "good" : ""}">${a.status === "confirmed" && !a.hasConfirmedTime ? "Время нужно уточнить" : statuses[a.status] || "Статус уточните"}</span></div><h3>${esc(personName(a))}</h3><p>${esc(longDate(a.date))} · ${esc(a.clinicName)}</p><p class="small">${esc(a.clinicAddress || "Адрес уточните у клиники")}</p>${a.status === "requested" ? '<p class="small">Это желаемое время заявки, а не подтверждённый приём.</p>' : ""}<div class="fs-visit-actions"><button class="button secondary" type="button" data-clinical-open>История / перенос</button>${a.status === "confirmed" && a.hasConfirmedTime ? `<button class="text-button" type="button" data-fs-export="${esc(a.id)}">В календарь</button>` : ""}${typeof a.clinicPhone === "string" && /^\+?[\d ()-]{7,25}$/.test(a.clinicPhone) ? `<a class="text-button" href="tel:${esc(a.clinicPhone.replace(/[^+\d]/g, ""))}">Позвонить</a>` : ""}</div></article>`).join("") || "<p>Записей по этим условиям нет. Выберите другой день, человека или месяц.</p>"}<div class="fs-visit-actions"><button class="button" type="button" data-real-booking>Записаться в клинику</button><button class="text-button" type="button" data-care-open>Семейные профили</button></div><p class="small">«В календарь» скачивает файл только подтверждённого визита без имени пациента. Импорт и напоминания разрешаются в календаре телефона. После отмены или переноса событие там нужно обновить вручную.</p></section>`;
  }
  function paint(host) {
    const active = document.activeElement,
      focus = active?.hasAttribute("data-fs-person")
        ? "[data-fs-person]"
        : active?.hasAttribute("data-fs-buffer")
          ? "[data-fs-buffer]"
          : null;
    const rows = visible();
    host.innerHTML = `<section class="fs-toolbar"><div class="fs-month"><button type="button" class="control" data-fs-shift="-1" aria-label="Предыдущий месяц" ${month === "2000-01" ? "disabled" : ""}>‹</button><h2>${esc(monthTitle())}</h2><button type="button" class="control" data-fs-shift="1" aria-label="Следующий месяц" ${month === "2099-12" ? "disabled" : ""}>›</button></div><button class="text-button" type="button" data-fs-today>Текущий месяц</button><label>Кого показать<select class="input" data-fs-person><option value="all">Вся семья</option><option value="self" ${person === "self" ? "selected" : ""}>Записи без семейного профиля</option>${data.members.map(m => `<option value="${esc(m.id)}" ${person === m.id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label><button class="button secondary" type="button" data-fs-reload>Обновить</button></section><p class="small">Обновлено: ${new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit" }).format(new Date(fetchedAt))}. Часовой пояс: Казахстан, UTC+5. После изменения записей обновите расписание. Персональные записи не сохраняются в браузере и не передаются в ИИ.</p>${data.truncated ? '<p class="notice">В этом месяце показаны первые 500 записей. Проверка времени не охватывает скрытые записи.</p>' : ""}<div class="fs-layout"><div>${calendar(rows)}${rows.length>1?warnings():''}</div>${cards(rows)}</div><p role="status" data-fs-status></p>`;
    if (focus) host.querySelector(focus)?.focus({ preventScroll: true });
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-family-schedule-open")) {
      document.getElementById("care-dialog")?.close();window.DentalDemo.navigate("family");
      return;
    }
    const host = document.querySelector("[data-family-schedule]");
    if (!host) return;
    if (b.hasAttribute("data-fs-shift")) {
      month = M.shift(month, Number(b.dataset.fsShift));
      selected = "";
      load(host);
    }
    if (b.hasAttribute("data-fs-today")) {
      month = M.today().slice(0, 7);
      selected = "";
      load(host);
    }
    if (b.hasAttribute("data-fs-day")) {
      selected = selected === b.dataset.fsDay ? "" : b.dataset.fsDay;
      paint(host);
      host
        .querySelector('[data-fs-day="' + (selected || b.dataset.fsDay) + '"]')
        ?.focus({ preventScroll: true });
    }
    if (b.hasAttribute("data-fs-all")) {
      selected = "";
      paint(host);
    }
    if (b.hasAttribute("data-fs-inspect")) {
      person = "all";
      selected = b.dataset.fsInspect;
      paint(host);
      host
        .querySelector(".fs-agenda")
        ?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
            ? "instant"
            : "smooth",
          block: "start",
        });
    }
    if (b.hasAttribute("data-fs-reload")) load(host);
    if (b.hasAttribute("data-fs-export")) {
      try {
        const a = data.appointments.find(a => a.id === b.dataset.fsExport);
        window.DentalVisitCalendar.download({ ...a, reminderMinutes: [60] });
        host.querySelector("[data-fs-status]").textContent =
          "Файл подготовлен. Откройте его в календаре и проверьте время и напоминание.";
      } catch (err) {
        host.querySelector("[data-fs-status]").textContent = err.message;
      }
    }
  });
  document.addEventListener("change", e => {
    const host = document.querySelector("[data-family-schedule]");
    if (!host || !data) return;
    if (e.target.hasAttribute("data-fs-person")) {
      person = e.target.value;
      selected = "";
      paint(host);
    }
    if (e.target.hasAttribute("data-fs-buffer")) {
      buffer = Number(e.target.value);
      paint(host);
    }
  });
  function mount() {
    const main = document.getElementById("main"),
      host = main?.querySelector("[data-family-schedule]:not([data-loaded])");
    if (host) {
      host.dataset.loaded = "true";
      load(host);
    }
    const tools = main && window.DentalWorkspaceTools?.(main, "patient");
    if (tools && !["services","home"].includes(main.dataset.route) && !tools.querySelector("[data-family-schedule-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.familyScheduleOpen = "";
      b.textContent = "Семейное расписание";
      tools.append(b);
    }
  }
  document.addEventListener(
    "close",
    e => {
      if (
        [
          "care-dialog",
          "clinical-dialog",
          "live-services-dialog",
        ].includes(e.target?.id)
      ) {
        const host = document.querySelector("[data-family-schedule]");
        if (host && window.DentalAccount?.current()?.profile) load(host);
      }
    },
    true
  );
  document.addEventListener("dental-account-profile",()=>{const host=document.querySelector('[data-family-schedule]');if(host)queueMicrotask(()=>{if(host.isConnected)load(host);});});
  document.addEventListener("visibilitychange", () => {
    const host = document.querySelector("[data-family-schedule]");
    if (!document.hidden && host && data && Date.now() - fetchedAt > 60000)
      load(host);
  });
  document.addEventListener("dental-before-navigate", e => {
    if (e.detail?.route !== "family") {
      controller?.abort();
      epoch++;
      data = null;
    }
  });
  document.addEventListener("dental-account-logout", () => {
    controller?.abort();
    epoch++;
    data = null;
    person = "all";
    selected = "";
    month = M.today().slice(0, 7);
    buffer = 60;
  });
  new MutationObserver(mount).observe(document.body, {
    subtree: true,
    childList: true,
  });
  window.DentalFamilySchedule = { render };
  mount();
})();
