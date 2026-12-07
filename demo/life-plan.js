(() => {
  "use strict";
  const esc = x =>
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
  const money = n => Number(n).toLocaleString("ru-RU") + " ₸";
  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const times = {
    any: "Любое время",
    morning: "Утром",
    afternoon: "Днём",
    evening: "Вечером",
  };
  const statuses = {
    draft: "Личный черновик",
    submitted: "Ожидает врача",
    reviewed: "Пожелания рассмотрены врачом",
    changes_requested: "Врач предложил уточнения",
    outdated: "Этапы изменились — нужно новое согласование",
  };
  let selected = "",
    staff = false,
    epoch = 0,
    current = null,
    dirty = false;
  async function api(path = "", method = "GET", body) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error(
        "Для сохранения откройте опубликованный сайт и войдите в аккаунт."
      );
    const r = await fetch("/api/life-plan" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const d = await r.json().catch(() => ({ error: "Сервис недоступен." }));
    if (!r.ok) throw Error(d.error || "Не удалось сохранить.");
    return d;
  }
  const field = (label, html) => `<label>${label}${html}</label>`;
  function render() {
    return `<div class="page-head life-heading"><span class="eyebrow">ВАШ РИТМ · РЕАЛЬНЫЙ ПЛАН</span><h1>План под мою жизнь</h1><p>Ваши возможности и пожелания — рядом с планом врача. Никаких автоматически отложенных этапов лечения.</p></div><section class="life-principles" aria-label="Три опоры плана"><span>Бюджет без догадок</span><span>Время без спешки</span><span>Решение вместе с врачом</span></section><div data-life-host><p role="status">Загрузка…</p></div>`;
  }
  async function start(id = "", isStaff = false) {
    if (dirty && !confirm("Выйти без сохранения изменений?")) return;
    dirty = false;
    selected = id;
    staff = isStaff;
    document.getElementById("clinical-dialog")?.close();
    window.DentalDemo.navigate("life");
  }
  async function load(host) {
    const n = ++epoch;
    try {
      if (!selected) {
        if (window.DentalDemo.getState().profile === "doctor") {
          host.innerHTML =
            '<section class="panel"><h2>Планы пациентов</h2><p>Откройте пациента в своей подтверждённой клинике и выберите «План под жизнь пациента». Доступ действует только с разрешением пациента.</p><button class="button secondary" data-clinical-open>Открыть пациентов клиники</button></section>';
          return;
        }
        const d = await api();
        if (n !== epoch || !host.isConnected) return;
        const list = Array.isArray(d?.appointments) ? d.appointments : [];
        host.innerHTML = `<section class="panel"><h2>Начнём с вашего визита</h2><p>Пожелания относятся к конкретной клинике и записи. Врач увидит их только после отправки и при действующем разрешении доступа.</p>${list.length ? field("Выберите запись", '<select class="input" data-life-select><option value="">Выберите клинику и дату</option>' + list.map(a => `<option value="${esc(a.id)}">${esc(a.clinicName)} · ${esc(a.date || a.requestedDate)} · ${esc(a.name)}</option>`).join("") + "</select>") : '<p>Записей пока нет. Сначала отправьте заявку в подключённую клинику. Пожелания можно составить ещё до появления этапов лечения.</p><button class="button" data-real-booking>Выбрать клинику</button>'}</section>`;
        return;
      }
      const d = await api("/" + selected);
      if (n !== epoch || !host.isConnected) return;
      current = d;
      staff = d.role === "doctor";
      paint(host);
    } catch (e) {
      if (n === epoch && host.isConnected)
        host.innerHTML = `<section class="panel"><p role="status">${esc(e instanceof TypeError ? "Не удалось загрузить план. Проверьте интернет и попробуйте ещё раз." : e.message)}</p><div class="btn-row"><button class="button secondary" data-life-retry>Повторить</button><button class="button secondary" data-account-open>Войти в аккаунт</button></div></section>`;
    }
  }
  function preferences(p) {
    return `<form data-life-preferences><div class="life-step"><span>01</span><h2>Мой ритм</h2></div><p class="small">Все поля, кроме согласия, необязательны. Эти данные не отправляются в ИИ.</p><div class="life-grid">${field("Комфортный бюджет в месяц, ₸", `<input class="input" type="number" name="monthlyBudget" min="1" max="10000000" step="1" value="${p?.monthlyBudget ?? ""}" placeholder="Например, 30000"><small>Это пожелание, не кредит и не обещание цены.</small>`)}${field(
      "Удобное время",
      `<select class="input" name="timeWindow">${Object.entries(times)
        .map(
          ([k, v]) =>
            `<option value="${k}" ${p?.timeWindow === k ? "selected" : ""}>${v}</option>`
        )
        .join("")}</select>`
    )}</div><fieldset><legend>Какие дни вам удобны?</legend><div class="life-days">${days.map((v, i) => `<label><input type="checkbox" name="weekday" value="${i + 1}" ${p?.weekdays?.includes(i + 1) ? "checked" : ""}><span>${v}</span></label>`).join("")}</div></fieldset>${field("Что поможет чувствовать себя спокойнее?", `<textarea class="input" name="worries" maxlength="1000" rows="3" placeholder="Например, боюсь уколов; хочу заранее знать длительность визита">${esc(p?.worries || "")}</textarea>`)}<div class="life-grid">${field("Важная дата", `<input class="input" name="importantDate" type="date" value="${esc(p?.importantDate || "")}">`)}${field("Что важно учесть?", `<input class="input" name="eventNote" maxlength="160" value="${esc(p?.eventNote || "")}" placeholder="Например, поездка или сменный график">`)}</div><p class="small">Важная дата — пожелание, а не обещание закончить лечение к этому дню.</p><label class="check-row"><input type="checkbox" name="consent" required><span>Сохранить пожелания в аккаунте. При отправке врачу разрешаю использовать их для обсуждения плана в этой клинике при действующем доступе.</span></label><div class="actions"><button class="button secondary" type="submit" name="action" value="draft">Сохранить черновик</button><button class="button" type="submit" name="action" value="submit">Отправить врачу</button></div><p role="status" data-life-form-status></p><p class="small">Черновик врачу не виден. Отправка не включает разрешение клинике автоматически: оно настраивается в истории визита.</p></form>`;
  }
  function budgetMarkup() {
    const d = current,
      p = d.plan,
      b = d.budget;
    return `<div class="life-step"><span>02</span><h2>Картина расходов</h2></div>${
      d.items.length
        ? `<div class="life-summary"><div><small>Известная стоимость оставшихся этапов</small><strong>${money(b.knownTotal)}</strong></div><div><small>Цены ещё не указаны</small><strong>${b.unknownPrices} этапов</strong></div></div><p class="small">${b.unknownPrices ? "Итог неполный. Неизвестная цена не считается нулевой." : "Цены указаны врачом; итоговые условия уточняются у клиники."} Завершённые этапы в остаток не входят.</p><div class="life-months">${
            Object.entries(b.months)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(
                ([month, v]) =>
                  `<article class="life-month ${v.overBudget ? "life-over" : ""}" data-life-month data-known="${v.known}"><strong>${esc(month)}</strong><span>${money(v.known)}${v.unknown ? " + цены " + v.unknown + " этапов не указаны" : ""}</span><small data-life-month-fit>${p?.monthlyBudget ? (v.overBudget ? "Выше указанного бюджета — обсудите с врачом" : "Известные цены в пределах бюджета") : "Бюджет не указан"}</small></article>`
              )
              .join("") || "<p>Врач ещё не распределил этапы по месяцам.</p>"
          }</div><p class="small">Без месяца: ${b.unallocated} этапов. Месяцы — ориентир для обсуждения, не запись на приём. Превышение бюджета не является основанием откладывать лечение.</p><div class="life-stage-list">${d.items.map(i => `<article><div><strong>${esc(i.label)}</strong><small>${i.tooth ? "Зуб " + i.tooth + " · " : ""}${i.state === "done" ? "Завершено" : i.state === "in_progress" ? "В работе" : "Запланировано"}</small></div><span>${i.priceKzt === null ? "Цена не указана" : money(i.priceKzt)}</span></article>`).join("")}</div>`
        : "<p>Этапов врача пока нет. Пожелания можно отправить уже сейчас; приложение не придумывает лечение или цены.</p>"
    }`;
  }
  function doctorForm(p) {
    if (!p)
      return "<p>Пациент ещё не отправил пожелания. Его личный черновик скрыт.</p>";
    return `<div class="life-patient-rhythm"><h2>Пожелания пациента</h2><p>Бюджет: ${p.monthlyBudget ? money(p.monthlyBudget) + "/месяц" : "не указан"} · Дни: ${p.weekdays.map(n => days[n - 1]).join(", ") || "не указаны"} · ${times[p.timeWindow]}</p><p class="clinical-text">${esc(p.worries || "Пожелания о комфорте не указаны.")}</p><p>${esc(p.importantDate || "")} ${esc(p.eventNote || "")}</p></div><form data-life-review><div class="life-step"><span>03</span><h2>Решение врача</h2></div><p>Распределите этапы по месяцам только если это допустимо по клиническому плану. Если время ещё не определено, оставьте поле пустым.</p>${current.items
      .filter(i => i.state !== "done")
      .map(i =>
        field(
          esc(i.label) +
            (i.priceKzt === null
              ? " · цена не указана"
              : " · " + money(i.priceKzt)),
          `<input class="input" type="month" data-life-allocation="${esc(i.id)}" value="${esc(p.allocations?.find(a => a.itemId === i.id)?.month || "")}">`
        )
      )
      .join(
        ""
      )}${field("Решение", '<select class="input" name="decision"><option value="reviewed">Пожелания рассмотрены</option><option value="changes_requested">Нужны уточнения пациента</option></select>')}${field("Что согласовано, какие есть ограничения и следующий шаг?", `<textarea class="input" name="note" rows="4" minlength="3" maxlength="2000" required>${esc(p.reviewNote || "")}</textarea>`)}<label class="check-row"><input name="confirmed" type="checkbox" required><span>Проверил актуальные этапы, сроки и цены. Это обсуждение плана, а не подтверждение времени приёма.</span></label><button class="button" type="submit">Отправить решение пациенту</button><p role="status" data-life-form-status></p></form>`;
  }
  function paint(host, message = "") {
    const d = current,
      p = d.plan;
    host.innerHTML = `<div class="life-context"><div><strong>${esc(d.appointment.clinicName)}</strong><p class="small">${esc(d.appointment.name)} · ${esc(d.appointment.confirmedDate || d.appointment.requestedDate)}</p></div><span class="pill">${statuses[p?.effectiveStatus] || "Пожелания ещё не сохранены"}</span></div>${!staff ? '<button class="text-button" data-life-reset>Другая запись</button>' : ""}${p?.effectiveStatus === "outdated" ? '<p class="notice">После согласования изменились этапы или цены. Прежнее решение и месяцы требуют повторной проверки врача.</p>' : ""}<div class="life-layout"><section class="panel">${staff ? doctorForm(p) : preferences(p)}</section><aside class="panel life-budget">${budgetMarkup()}${!staff ? `<div class="life-step"><span>03</span><h2>Решение врача</h2></div>${p?.reviewNote ? `<blockquote><p class="clinical-text">${esc(p.reviewNote)}</p><footer>${esc(p.reviewerName)} · ${esc(new Date(p.reviewedAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }))}</footer></blockquote>` : "<p>Здесь появится ответ врача после отправки и рассмотрения пожеланий. Ожидание ответа не заменяет обращение в клинику.</p>"}<button class="text-button" data-clinical-open>История визита и доступ клиники</button>${p ? '<button class="text-button" data-life-delete>Удалить мои пожелания</button>' : ""}` : ""}<p class="notice small">Этот раздел помогает договориться о плане. Он не меняет срочность лечения, не бронирует время и не переносит приём.</p></aside></div><p role="status" data-life-status>${esc(message)}</p>`;
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-life-open")) start();
    if (b.hasAttribute("data-life-staff")) start(b.dataset.lifeStaff, true);
    const host = document.querySelector("[data-life-host]");
    if (!host) return;
    if (b.hasAttribute("data-life-retry")) load(host);
    if (b.hasAttribute("data-life-reset")) {
      if (dirty && !confirm("Выйти без сохранения?")) return;
      selected = "";
      dirty = false;
      load(host);
    }
    if (b.hasAttribute("data-life-delete")) {
      if (
        !confirm(
          "Удалить ваши пожелания и ответ в этом разделе? Этапы врача и запись на приём останутся."
        )
      )
        return;
      b.disabled = true;
      try {
        await api("/" + selected, "DELETE");
        dirty = false;
        await load(host);
      } catch (err) {
        host.querySelector("[data-life-status]").textContent = err.message;
        b.disabled = false;
      }
    }
  });
  document.addEventListener("change", e => {
    if (e.target.matches("[data-life-select]")) {
      selected = e.target.value;
      if (selected) load(document.querySelector("[data-life-host]"));
    }
  });
  document.addEventListener("input", e => {
    if (e.target.closest("[data-life-preferences],[data-life-review]"))
      dirty = true;
    if (e.target.matches("[data-life-preferences] [name=monthlyBudget]")) {
      const budget = Number(e.target.value) || null;
      for (const m of document.querySelectorAll("[data-life-month]")) {
        const over = budget !== null && Number(m.dataset.known) > budget;
        m.classList.toggle("life-over", over);
        m.querySelector("[data-life-month-fit]").textContent = budget
          ? over
            ? "Выше нового бюджета — обсудите с врачом"
            : "Известные цены в пределах нового бюджета"
          : "Бюджет не указан";
      }
    }
  });
  document.addEventListener("submit", async e => {
    const f = e.target;
    if (!f.matches("[data-life-preferences],[data-life-review]")) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)),
      buttons = [...f.querySelectorAll("button")];
    buttons.forEach(b => (b.disabled = true));
    try {
      if (f.matches("[data-life-preferences]")) {
        await api("/" + selected, "PUT", {
          version: current.plan?.version || 0,
          monthlyBudget:
            v.monthlyBudget === "" ? null : Number(v.monthlyBudget),
          weekdays: new FormData(f).getAll("weekday").map(Number),
          timeWindow: v.timeWindow,
          worries: v.worries,
          importantDate: v.importantDate || null,
          eventNote: v.eventNote,
          submit: e.submitter?.value === "submit",
          consent: v.consent === "on",
        });
      } else {
        await api("/" + selected + "/review", "POST", {
          version: current.plan.version,
          stepsHash: current.stepsHash,
          decision: v.decision,
          note: v.note,
          allocations: [...f.querySelectorAll("[data-life-allocation]")].map(
            i => ({ itemId: i.dataset.lifeAllocation, month: i.value || null })
          ),
          confirmed: v.confirmed === "on",
        });
      }
      dirty = false;
      await load(document.querySelector("[data-life-host]"));
      document.querySelector("[data-life-status]").textContent =
        "Сохранено в аккаунте.";
    } catch (err) {
      f.querySelector("[data-life-form-status]").textContent = err.message;
      buttons.forEach(b => (b.disabled = false));
    }
  });
  function mount() {
    const main = document.getElementById("main");
    const host = main?.querySelector("[data-life-host]:not([data-loaded])");
    if (host) {
      host.dataset.loaded = "true";
      load(host);
    }
    const tools = main && window.DentalWorkspaceTools?.(main, "patient");
    if (tools && !tools.querySelector("[data-life-open]")) {
      const b = document.createElement("button");
      b.className = "button secondary";
      b.type = "button";
      b.dataset.lifeOpen = "";
      b.textContent = "План под мою жизнь";
      tools.append(b);
    }
  }
  document.addEventListener("dental-before-navigate", e => {
    if (
      window.DentalDemo?.getState()?.route === "life" &&
      e.detail?.route !== "life" &&
      dirty
    ) {
      if (!confirm("Выйти без сохранения пожеланий?")) e.preventDefault();
      else dirty = false;
    }
  });
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  document.addEventListener("dental-account-logout", () => {
    selected = "";
    current = null;
    dirty = false;
    epoch++;
  });
  window.addEventListener("beforeunload", e => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  window.DentalLifePlan = { render };
  mount();
})();
