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
  let dialog,
    tab = "plan",
    visit = "",
    staff = false,
    data = {},
    tooth = null,
    child = false,
    epoch = 0;
  const states = {
    planned: "Запланировано",
    in_progress: "В работе",
    done: "Завершено",
  };
  async function api(path, method = "GET", body) {
    const r = await fetch("/api/smile" + path, {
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
  function close() {
    dialog?.close();
  }
  async function open(next = "plan", id = "") {
    tab = next;
    visit = id;
    staff = !!id;
    tooth = null;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "smile-dialog";
      dialog.className = "account-dialog smile-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => {
        epoch++;
        document.body.classList.remove("section-menu-open");
      });
    }
    dialog.innerHTML =
      '<p role="status">Загрузка…</p><button type="button" class="control account-close" data-smile-close aria-label="Закрыть">×</button>';
    if (!dialog.open) dialog.showModal();
    document.body.classList.add("section-menu-open");
    await load(true);
  }
  async function load(first = false) {
    const n = ++epoch;
    try {
      data = await api(
        staff ? "/appointments/" + encodeURIComponent(visit) : ""
      );
      if (n !== epoch || !dialog.open) return;
      // Start with the visit that has a doctor's plan, so the patient does not have to look for it.
      if (first && !staff && !visit) visit = (data.items || []).find(i => i.kind === "step" && i.appointmentId)?.appointmentId || "";
      render();
    } catch (e) {
      if (n === epoch)
        dialog.innerHTML = `<button class="control account-close" data-smile-close aria-label="Закрыть">×</button><h2>План лечения</h2><p role="status">${esc(e.message)}</p><button class="button secondary" data-smile-retry>Повторить</button>`;
    }
  }
  const items = () =>
    staff
      ? data.items || []
      : (data.items || []).filter(i => (i.appointmentId || "") === visit);
  const day = iso => esc(String(iso).split("-").reverse().join("."));
  const picks = ["Анализы перед курсом", "Курс лечения", "Процедура", "Обследование", "Прививка", "Занятие по восстановлению", "Контрольный осмотр"];
  // A ready-made name is shown in the reader's language but saved in Russian, so everyone sees their own.
  const own = x => window.CarevigateI18n?.tr(x) || x;
  const pickName = (label, find, give) => {
    const m = String(label).match(/^(.*?)( \d+\/\d+)?$/s), x = picks.find(p => find(p) === m[1]);
    return x ? give(x) + (m[2] || "") : label;
  };
  const shownLabel = label => pickName(label, p => p, own), savedLabel = label => pickName(label.trim(), own, p => p);
  const field = (text, html) => `<label>${text}${html}</label>`;
  function form(kind, item) {
    return `<form data-smile-form="${item ? "edit" : "add"}" ${item ? `data-id="${esc(item.id)}" data-version="${item.version}"` : ""}>${!item ? field("Тип записи", `<select class="input" name="kind">${staff ? '<option value="step">Этап лечения</option>' : '<option value="note">Личная заметка</option>'}<option value="routine" ${kind === "routine" ? "selected" : ""}>Ежедневный уход</option></select>`) : ""}${staff && !item && kind !== "routine" ? field("Быстрый выбор", `<select class="input" data-smile-pick><option value="">Свой вариант</option>${picks.map(x => `<option>${x}</option>`).join("")}</select>`) : ""}${field("Название", '<input class="input" name="label" maxlength="160" required value="' + esc(shownLabel(item?.label || "")) + '">')}${field("Описание", '<textarea class="input" name="body" maxlength="2000" rows="3">' + esc(item?.body || "") + "</textarea>")}${
      staff
        ? field(
            "Стоимость этапа, ₸ · пусто = не указана",
            `<input class="input" name="priceKzt" type="number" min="0" max="10000000" step="1" value="${item?.priceKzt ?? ""}">`
          ) +
          field(
            "Статус",
            `<select class="input" name="state">${Object.entries(states)
              .map(
                ([k, v]) =>
                  `<option value="${k}" ${item?.state === k ? "selected" : ""}>${v}</option>`
              )
              .join("")}</select>`
          ) +
          (item && item.kind !== "step"
            ? ""
            : field("Дата этапа · можно позже", `<input class="input" name="dueDate" type="date" min="2020-01-01" max="2099-12-31" value="${esc(item?.dueDate || "")}">`)) +
          (item
            ? ""
            : `<details><summary>Курс из нескольких этапов</summary><p class="small">Укажите дату первого этапа, а остальные даты посчитаются сами. Потом любую можно поправить.</p>${field("Сколько раз", '<input class="input" name="count" type="number" min="2" max="12" step="1">')}${field("Через сколько дней", '<input class="input" name="everyDays" type="number" min="1" max="366" step="1">')}</details>`)
        : '<label class="check-row"><input name="consent" type="checkbox" required><span>Сохранить мою запись в аккаунте.</span></label>'
    }<button class="button" type="submit">${item ? "Сохранить изменения" : "Добавить"}</button><p role="status"></p></form>`;
  }
  function row(i, next) {
    const editable = staff ? i.source === "doctor" : i.source === "patient",
      checked = (data.checks || []).some(c => c.itemId === i.id && c.checked);
    return `<article class="smile-item ${i.kind === "step" ? "plan-" + i.state : ""}">${i.id === next ? '<p class="plan-next">Дальше</p>' : ""}<h3>${i.tooth ? "Зуб " + i.tooth + " · " : ""}${esc(i.label)}</h3><p class="small">${i.source === "doctor" ? "Врач: " + esc(i.authorName) : "Ваша личная запись"}${i.kind === "step" ? " · " + states[i.state] + " · " + (i.priceKzt === null ? "цена не указана" : Number(i.priceKzt).toLocaleString("ru-RU") + " ₸") : ""}</p>${i.dueDate ? `<p class="plan-date">${day(i.dueDate)}</p>` : ""}<p class="clinical-text">${esc(i.body)}</p>${!staff && i.kind === "routine" ? `<label class="check-row"><input type="checkbox" data-smile-check="${esc(i.id)}" ${checked ? "checked" : ""}><span>Выполнено сегодня</span></label>` : ""}${editable ? `<details><summary>Изменить запись</summary>${form(i.kind, i)}<button class="text-button" data-smile-delete="${esc(i.id)}">Удалить эту запись</button></details>` : ""}</article>`;
  }
  // The plan of any clinic: the doctor's stages by date, then the patient's own notes.
  function plan() {
    const list = items(),
      steps = list
        .filter(i => i.kind === "step")
        .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || String(a.createdAt).localeCompare(String(b.createdAt)) || a.label.localeCompare(b.label, "ru", { numeric: true })),
      done = steps.filter(i => i.state === "done").length,
      next = steps.find(i => i.state !== "done")?.id,
      known = steps.filter(i => i.priceKzt !== null),
      unknown = steps.length - known.length,
      sum = l => l.reduce((n, i) => n + i.priceKzt, 0).toLocaleString("ru-RU") + " ₸",
      notes = list.filter(i => i.kind === "note");
    return `${
      steps.length
        ? `<div class="smile-total"><strong>Этапы: ${done} из ${steps.length} завершено</strong><progress max="${steps.length}" value="${done}" aria-label="Завершённые этапы"></progress>${known.length ? `<p>Указанные цены: ${sum(known)}. Осталось по известным ценам: ${sum(known.filter(i => i.state !== "done"))}.</p>${unknown ? `<p>Этапов без цены: ${unknown}. Сумма неполная.</p>` : ""}<p class="small">Уточните итоговую стоимость у клиники. Оплата здесь не принимается.</p>` : ""}</div>${steps.map(i => row(i, next)).join("")}<p class="small">Даты ставит врач. Это план, а не запись на приём: время согласуйте с клиникой.</p>`
        : staff
          ? "<p>Этапов пока нет. Добавьте первый этап: пациент увидит его в своём плане.</p>"
          : "<p>Этапы добавляет врач подключённой клиники, когда вы открыли ему доступ к визиту. Пока здесь можно вести свои заметки.</p>"
    }${notes.length ? `<h3>Личные заметки</h3>${notes.map(i => row(i)).join("")}` : ""}<details><summary>${staff ? "Добавить этап или рекомендацию" : "Добавить личную заметку"}</summary>${form("note")}</details>`;
  }
  function map() {
    const rows = child
      ? [
          [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
          [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
        ]
      : [
          [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
          [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
        ];
    const list = items();
    return `<p class="small">Для стоматологии. Схема FDI · вид со стороны врача. Выберите зуб или оставьте «Не знаю». Подсветка показывает записи, а не результат анализа снимка.</p><button class="text-button" data-smile-child>${child ? "Постоянные зубы" : "Молочные зубы"}</button><div class="smile-map">${rows
      .map(
        (r, index) =>
          `<div class="smile-jaw" style="--teeth:${r.length}" aria-label="${index ? "Нижняя" : "Верхняя"} челюсть">${r
            .map(n => {
              const notes = list.filter(i => i.tooth === n),
                cls = notes.some(
                  i => i.source === "doctor" && i.state === "done"
                )
                  ? "done"
                  : notes.some(i => i.source === "doctor")
                    ? "clinical"
                    : notes.length
                      ? "noted"
                      : "";
              return `<button class="smile-tooth ${cls}" data-smile-tooth="${n}" aria-label="Зуб ${n}${notes.length ? ", записей " + notes.length : ""}" aria-pressed="${tooth === n}">${n}</button>`;
            })
            .join("")}</div>`
      )
      .join(
        ""
      )}</div><p class="small">Оранжевый: личная заметка · Синий: запись врача · Зелёный: есть завершённый этап.</p><button class="text-button" data-smile-tooth="">${tooth ? "Выбран зуб " + tooth + " · Сбросить" : "Не знаю, какой зуб"}</button>${
      list
        .filter(i => i.kind !== "routine" && i.tooth && (!tooth || i.tooth === tooth))
        .map(i => row(i))
        .join("") ||
      "<p>Записей по зубам пока нет.</p>"
    }<details><summary>${staff ? "Добавить этап или рекомендацию" : "Добавить личную заметку"}</summary>${form("note")}</details>`;
  }
  const terms = {
    "Курс лечения":
      "Несколько процедур или приёмов лекарства с перерывами. Сколько их будет и какие перерывы, решает врач.",
    "Анализы перед курсом":
      "Проверка, можно ли начинать следующий этап. Спросите, какие анализы нужны, за сколько дней и где их сдать.",
    "Контрольный осмотр":
      "Врач смотрит, как прошёл этап, и при необходимости меняет план.",
    Восстановление:
      "Занятия и процедуры после травмы, операции или болезни. Нагрузку подбирает врач.",
    Кариес:
      "Повреждение твёрдых тканей зуба. Глубину и способ лечения определяет стоматолог после обследования.",
    Реставрация:
      "Восстановление формы и функции зуба. Материал и объём зависят от состояния зуба.",
    Эндодонтия:
      "Лечение внутри зуба, в том числе корневых каналов. Уточните количество этапов и необходимость последующей реставрации.",
    Имплантация:
      "Установка опоры для будущей конструкции. План может включать несколько процедур и период заживления.",
    "Профессиональная гигиена":
      "Удаление налёта и отложений в клинике. Периодичность подбирают индивидуально.",
  };
  function explain() {
    return `<p>Разберитесь в терминах перед разговором с врачом. Ответы ИИ не меняют ваш план лечения.</p>${Object.entries(
      terms
    )
      .map(([t, d]) => `<details><summary>${t}</summary><p>${d}</p></details>`)
      .join(
        ""
      )}<p class="small">Что спросить врача: зачем нужен этап, какие есть варианты, что входит в цену и как долго займёт лечение?</p><form data-smile-explain>${field("Какой термин объяснить?", '<input class="input" name="term" maxlength="160" required placeholder="Например, реставрация">')}<button class="button secondary">Подготовить вопрос в ИИ-чат</button></form><p class="small">В чат попадёт только введённый вами термин. Отправку и согласие вы подтверждаете сами.</p>`;
  }
  function routine() {
    const list = items().filter(i => i.kind === "routine"),
      done = list.filter(i =>
        (data.checks || []).some(c => c.itemId === i.id && c.checked)
      ).length;
    return `<p>Сегодня · ${esc(data.today)}${!staff ? " · Выполнено " + done + " из " + list.length : ""}</p><p class="small">Добавьте удобные напоминания о привычках. Индивидуальные назначения вносит врач; личные задачи не заменяют его рекомендации.</p>${list.map(i => row(i)).join("") || "<p>Задач пока нет. Можно начать с собственной привычки, например «Вечерний уход».</p>"}<details><summary>Добавить задачу ухода</summary>${form("routine")}</details>`;
  }
  function render() {
    dialog.innerHTML = `<button class="control account-close" data-smile-close aria-label="Закрыть">×</button><h2 id="smile-title">${staff ? "План и этапы пациента" : "План лечения"}</h2>${staff ? '<p class="small">Записи доступны пациенту и проверенным врачам его клиники при действующем согласии.</p>' : `<label>План<select class="input" data-smile-visit><option value="">Личные заметки и уход</option>${(data.appointments || []).map(a => `<option value="${esc(a.id)}" ${visit === a.id ? "selected" : ""}>${esc(a.clinicName)} · ${esc(a.confirmedDate||a.requestedDate||"")} ${esc(a.confirmedTime||a.requestedTime||"")} · ${esc(a.name)}</option>`).join("")}</select></label>`}<nav class="smile-tabs" aria-label="Разделы плана">${[
      ["plan", "Этапы"],
      ["explain", "Понятно про план"],
      ["routine", "Ежедневный уход"],
      ["map", "Карта зубов"],
    ]
      .map(
        ([k, l]) =>
          `<button class="button secondary" data-smile-tab="${k}" aria-pressed="${tab === k}">${l}</button>`
      )
      .join(
        ""
      )}</nav><section>${tab === "plan" ? plan() : tab === "map" ? map() : tab === "explain" ? explain() : routine()}</section><p role="status" data-smile-status></p>`;
    dialog.setAttribute("aria-labelledby", "smile-title");
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-smile-open")) {
      document.getElementById("patient-ai-dialog")?.close();
      open(b.dataset.smileOpen || "plan");
    } else if (b.hasAttribute("data-smile-staff")) {
      open("plan", b.dataset.smileStaff);
    } else if (b.hasAttribute("data-smile-close")) close();
    else if (b.hasAttribute("data-smile-retry")) load();
    else if (b.hasAttribute("data-smile-tab")) {
      tab = b.dataset.smileTab;
      tooth = null;
      render();
    } else if (b.hasAttribute("data-smile-child")) {
      child = !child;
      tooth = null;
      render();
    } else if (b.hasAttribute("data-smile-tooth")) {
      tooth = Number(b.dataset.smileTooth) || null;
      render();
    } else if (b.hasAttribute("data-smile-delete")) {
      if (!confirm(window.CarevigateI18n?.tr("Удалить только эту запись?") || "Удалить только эту запись?")) return;
      b.disabled = true;
      try {
        await api("/items/" + b.dataset.smileDelete, "DELETE");
        await load();
      } catch (err) {
        dialog.querySelector("[data-smile-status]").textContent = err.message;
        b.disabled = false;
      }
    }
  });
  document.addEventListener("change", async e => {
    const t = e.target;
    if (t.hasAttribute("data-smile-pick")) {
      const label = t.form.elements.label;
      if (t.value) label.value = t.selectedOptions[0].textContent;
      label.focus();
    }
    if (t.hasAttribute("data-smile-visit")) {
      visit = t.value;
      tooth = null;
      render();
    }
    if (t.hasAttribute("data-smile-check")) {
      t.disabled = true;
      try {
        await api("/routines/" + t.dataset.smileCheck + "/check", "PUT", {
          checked: t.checked,
        });
        await load();
      } catch (err) {
        t.checked = !t.checked;
        t.disabled = false;
        dialog.querySelector("[data-smile-status]").textContent = err.message;
      }
    }
  });
  document.addEventListener("submit", async e => {
    const f = e.target;
    if (f.matches("[data-smile-explain]")) {
      e.preventDefault();
      const text = new FormData(f).get("term");
      close();
      window.DentalPatientAI?.openDraft(
        "Объясни простыми словами медицинский термин «" +
          text +
          "». Какие вопросы стоит задать моему врачу?"
      );
      return;
    }
    if (!f.matches("[data-smile-form]")) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)),
      button = f.querySelector("button"),
      item = (data.items || []).find(i => i.id === f.dataset.id);
    button.disabled = true;
    try {
      let payload = { label: savedLabel(v.label), body: v.body };
      if (item) {
        payload = {
          ...payload,
          version: Number(f.dataset.version),
          priceKzt:
            staff && item.kind === "step" && v.priceKzt !== ""
              ? Number(v.priceKzt)
              : null,
          state: staff ? v.state : "planned",
          ...(staff && item.kind === "step" ? { dueDate: v.dueDate || null } : {}),
        };
        await api("/items/" + item.id, "PATCH", payload);
      } else if (staff) {
        await api("/appointments/" + visit + "/staff", "POST", {
          ...payload,
          tooth,
          kind: v.kind,
          priceKzt:
            v.kind === "step" && v.priceKzt !== "" ? Number(v.priceKzt) : null,
          state: v.kind === "step" ? v.state : "planned",
          ...(v.kind === "step" && v.dueDate ? { dueDate: v.dueDate } : {}),
          ...(v.kind === "step" && (v.count || v.everyDays) ? { repeat: { count: Number(v.count), everyDays: Number(v.everyDays) } } : {}),
        });
      } else {
        await api("/personal", "POST", {
          ...payload,
          tooth,
          kind: v.kind,
          appointmentId: visit || null,
          consent: v.consent === "on",
        });
      }
      await load();
    } catch (err) {
      f.querySelector("[role=status]").textContent = err.message;
      button.disabled = false;
    }
  });
  function mount() {
    const main = document.getElementById("main"),
      host = main && window.DentalWorkspaceTools?.(main, "patient");
    if (host && !host.querySelector("[data-smile-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.smileOpen = "plan";
      b.dataset.workspaceRole = "patient";
      b.textContent = "План лечения и уход";
      host.append(b);
    }
  }
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  document.addEventListener("dental-account-logout", close);
  mount();
  window.DentalSmile = { open };
})();
