(() => {
  "use strict";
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
  const lang = () => window.DentalDemo?.getState().lang || "ru";
  const text = (ru, en, kk) => ({ ru, en, kk })[lang()] || ru;
  const today = () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  let generation = 0,
    tab = "visit",
    polling,
    chosen = "",
    hospitals = [],
    mapData = null,
    preview = false;
  let mapEpoch = 0,
    routeDraft = null;
  const labels = {
    waiting: "Ожидайте приглашения",
    called: "Вас пригласили",
    completed: "Талон завершён",
    skipped: "Вы не подошли — обратитесь в регистратуру",
    cancelled: "Талон отменён",
  };
  const kinds = {
    entrance: "Вход",
    reception: "Регистратура",
    room: "Кабинет",
    lift: "Лифт",
    stairs: "Лестница",
    corridor: "Коридор",
  };
  const sample = window.CarevigateRoute.exampleMap;
  async function api(url, options = {}) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error("Для данных аккаунта откройте сайт с сервером.");
    const r = await fetch(url, {
      cache: "no-store",
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    let d;
    try {
      d = await r.json();
    } catch {
      throw Error("Сервер временно недоступен. Попробуйте ещё раз.");
    }
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  const post = (url, body, method = "POST") =>
    api(url, { method, body: JSON.stringify(body) });
  function render() {
    return `<section class="eq-page" data-eq-page><div class="eq-intro"><span class="eyebrow">Carevigate</span><h1>${text("Ваш путь к приёму", "Your path to care", "Қабылдауға апарар жол")}</h1><p>${text("Запись, подготовка и маршрут — в одном месте.", "Appointments, preparation and directions in one place.", "Жазылу, дайындық және бағыт — бір жерде.")}</p></div><div class="eq-tabs" role="tablist" aria-label="Carevigate">${[
      ["visit", text("Запись", "Appointments", "Жазылу")],
      [
        "route",
        text("Маршрут внутри", "Indoor directions", "Ғимарат ішіндегі бағыт"),
      ],
      ["queue", text("Мой талон", "My ticket", "Менің талоным")],
      [
        "prepare",
        text("До и после приёма", "Before and after", "Қабылдауға дайындық"),
      ],
    ]
      .map(
        ([id, title]) =>
          `<button type="button" class="button secondary" role="tab" aria-controls="eq-content" id="eq-tab-${id}" data-eq-tab="${id}" aria-selected="${tab === id}" tabindex="${tab === id ? 0 : -1}">${title}</button>`
      )
      .join(
        ""
      )}</div><div id="eq-content" role="tabpanel" tabindex="0" aria-labelledby="eq-tab-${tab}"></div></section>`;
  }
  function status(host, message) {
    const p = host.querySelector("[data-eq-status]");
    if (p) p.textContent = message;
  }
  function open(action) {
    window.DentalDemo.navigate("hospitals");
    if (action) {
      tab = action;
      window.CarevigatePages.push("hospitals",tab);
      mountContent();
    }
  }
  function actionButton(label, action) {
    return `<button type="button" class="button secondary" data-eq-action="${action}">${label}</button>`;
  }
  function visits(host) {
    host.innerHTML = `<div class="eq-grid"><article class="panel"><h2>${text("Записаться на приём", "Book an appointment", "Қабылдауға жазылу")}</h2><p>${text("Отправьте пожелания по времени. Запись появится после подтверждения клиникой.", "Request a time. Your appointment is booked after the clinic confirms it.", "Қалаған уақытыңызды жіберіңіз. Клиника растағаннан кейін қабылдау бекітіледі.")}</p><button class="button" data-eq-action="book">${text("Запись и мои заявки", "Book and view requests", "Жазылу және өтініштерім")}</button></article><article class="panel"><h2>${text("Освободилось время?", "An earlier opening?", "Бос уақыт пайда болды ма?")}</h2><p>${text("Оставьте удобные даты в листе ожидания. Предложение клиники ещё нужно принять и подтвердить.", "Join a waiting list for your preferred dates. A clinic offer still needs acceptance and confirmation.", "Күту тізіміне ыңғайлы күндерді қалдырыңыз. Ұсынысты қабылдап, уақытты растау қажет.")}</p>${actionButton(text("Лист ожидания", "Waiting list", "Күту тізімі"), "care")}</article></div><p class="notice">${text("Carevigate не заменяет экстренную помощь. Срочность и порядок приёма определяет медперсонал.", "Carevigate is not an emergency service. Clinical staff determine urgency and order of care.", "Carevigate жедел жәрдемді алмастырмайды. Қабылдау кезегін медицина қызметкерлері анықтайды.")}</p>`;
    host.insertAdjacentHTML("beforeend", `<article class="panel cv-care-connect"><h2>${text("Подготовка к стоматологу", "Prepare for a dental visit", "Стоматологқа дайындық")}</h2><p>${text("Снимки, вопросы врачу и ежедневный уход — в Dental X AI. Запись и визиты доступны в общих разделах Carevigate.", "Images, questions for your clinician and daily care are in Dental X AI. Appointments and visits are shared Carevigate sections.", "Суреттер, дәрігерге сұрақтар және күнделікті күтім — Dental X AI бөлімінде. Жазылу мен қабылдаулар Carevigate бөлімдерінде.")}</p><button type="button" class="button secondary" data-eq-action="dentistry">${text("Открыть стоматологию", "Open dentistry", "Стоматологияны ашу")}</button></article>`);
    window.EmQadamVisit?.mount(host);
  }
  function prepare(host) {
    host.innerHTML = `<div class="eq-grid"><article class="panel"><h2>${text("Подготовка и близкие", "Preparation and family", "Дайындық және жақындар")}</h2><p>${text("Анкета, запись близкого с согласием, лист ожидания и заметки после визита.", "Intake, family appointments with consent, waiting list and after-visit notes.", "Сауалнама, келісіммен жақыныңызды жазу, күту тізімі және қабылдаудан кейінгі жазбалар.")}</p>${actionButton(text("Открыть", "Open", "Ашу"), "care")}</article><article class="panel"><h2>${text("Документы и план врача", "Documents and clinician plan", "Құжаттар және дәрігер жоспары")}</h2><p>${text("Прикрепите документ к записи и дайте доступ проверенному врачу своей клиники. Решение о достаточности документов принимает сотрудник.", "Attach documents and grant access to a verified clinician at your clinic. Staff confirm document requirements.", "Құжат тіркеп, өз клиникаңыздың расталған дәрігеріне қолжетімділік беріңіз. Құжаттың жеткіліктілігін қызметкер тексереді.")}</p>${actionButton(text("Документы и план", "Documents and plan", "Құжаттар және жоспар"), "clinical")}</article></div><p class="small">${text("Напоминания отправляются автоматически после согласия, если больница подключила email или Telegram. Способ входа Telegram сам по себе не включает уведомления бота.", "Automatic reminders require consent and a configured email or Telegram provider. Telegram sign-in alone does not enable bot notifications.", "Еске салулар келісім берілгенде және email немесе Telegram қосылғанда автоматты жіберіледі.")}</p>`;
  }
  function routeShell(host) {
    host.innerHTML = `<section class="panel"><h2>${text("От входа до кабинета", "From entrance to room", "Кіреберістен кабинетке дейін")}</h2><p>${text("Начальную точку можно выбрать или открыть по QR-коду у входа. Это схема, а не отслеживание GPS.", "Choose a starting point or scan an entrance QR code. This is a route map, not GPS tracking.", "Бастапқы нүктені таңдаңыз немесе кіреберістегі QR-кодты ашыңыз. Бұл GPS бақылауы емес.")}</p><form class="eq-form" data-eq-map-form><label>${text("Больница", "Hospital", "Аурухана")}<select class="input" name="hospital"><option value="">${text("Загружаем…", "Loading…", "Жүктелуде…")}</option></select></label><div data-eq-route-fields></div></form><p data-eq-status class="eq-status" role="status"></p><div data-eq-route-result aria-live="polite"></div><button class="button secondary" data-eq-action="sample">${text("Посмотреть пример маршрута", "Try an example route", "Бағыт үлгісін көру")}</button><button type="button" class="button secondary" data-eq-action="source">Пример по опубликованному плану NHS</button><p class="small">${text("План реальной больницы появится после проверки её сотрудником. Для онкологии направление и медицинский приоритет определяются отдельно.", "Real hospital maps require staff verification. Oncology referrals and clinical priority are managed separately.", "Нақты аурухана жоспары қызметкер тексергеннен кейін жарияланады.")}</p></section>`;
  }
  async function routes(host, g) {
    preview = false;
    const startingMapEpoch = ++mapEpoch;
    routeShell(host);
    try {
      ({ hospitals } = await api("/api/hospitals"));
      if (g !== generation || !host.isConnected) return;
      const f = host.querySelector("[data-eq-map-form]");
      f.elements.hospital.innerHTML =
        `<option value="">${hospitals.length ? text("Выберите больницу", "Choose hospital", "Аурухананы таңдаңыз") : text("Подключённых больниц пока нет", "No hospitals connected yet", "Ауруханалар әлі қосылмаған")}</option>` +
        hospitals
          .map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`)
          .join("");
      f.elements.hospital.value = preview ? "" : chosen;
      f.elements.hospital.onchange = () => {
        chosen = f.elements.hospital.value;
        routeDraft = null;
        loadMap(host, g);
      };
      if (!chosen && !hospitals.length && !preview) host.querySelector('[data-eq-action="sample"]').click();
      if (chosen && mapEpoch === startingMapEpoch && !preview)
        await loadMap(host, g);
    } catch (e) {
      if (g === generation && host.isConnected) {
        host.querySelector("[data-eq-map-form] select").innerHTML =
          '<option value="">Не удалось загрузить больницы</option>';
        status(host, e.message);
      }
    }
  }
  async function loadMap(host, g) {
    const fields = host.querySelector("[data-eq-route-fields]"),
      result = host.querySelector("[data-eq-route-result]");
    fields.replaceChildren();
    result.replaceChildren();
    mapData = null;
    preview = false;
    if (!chosen) return;
    const request = chosen,
      requestEpoch = ++mapEpoch;
    status(host, "Загружаем проверенную схему…");
    try {
      const d = await api(
        "/api/hospitals/" + encodeURIComponent(request) + "/map"
      );
      if (
        g !== generation ||
        request !== chosen ||
        requestEpoch !== mapEpoch ||
        !host.isConnected
      )
        return;
      mapData = d.map;
      status(
        host,
        "Схема проверена: " +
          new Date(d.verifiedAt).toLocaleDateString("ru-RU") +
          ". Ориентируйтесь также на указатели и инструкции сотрудников."
      );
      routeFields(host);
    } catch (e) {
      if (g === generation && request === chosen && requestEpoch === mapEpoch)
        status(host, e.message);
    }
  }
  function routeFields(host) {
    const f = host.querySelector("[data-eq-map-form]"),
      area = host.querySelector("[data-eq-route-fields]");
    const options = mapData.nodes
      .map(
        n =>
          `<option value="${esc(n.id)}">${esc(n.label)} · ${n.floor} этаж</option>`
      )
      .join("");
    area.innerHTML = `<div class="form-grid"><label>Откуда<select class="input" name="from">${options}</select></label><label>Куда<select class="input" name="to">${options}</select></label></div><label class="check-row"><input type="checkbox" name="stepFree"><span>Без лестниц · путь через лифт, если доступен</span></label><button class="button" type="submit">Построить маршрут</button>`;
    const params = new URLSearchParams(location.search),
      useLink = params.get("hospital") === chosen && !preview;
    if (useLink && mapData.nodes.some(n => n.id === params.get("from")))
      f.elements.from.value = params.get("from");
    else
      f.elements.from.value =
        mapData.nodes.find(n => n.kind === "entrance")?.id ||
        mapData.nodes[0].id;
    if (useLink && mapData.nodes.some(n => n.id === params.get("to")))
      f.elements.to.value = params.get("to");
    else
      f.elements.to.value =
        mapData.nodes.find(n => n.kind === "room")?.id ||
        mapData.nodes.at(-1).id;
    if (routeDraft?.from && mapData.nodes.some(n => n.id === routeDraft.from))
      f.elements.from.value = routeDraft.from;
    if (routeDraft?.to && mapData.nodes.some(n => n.id === routeDraft.to))
      f.elements.to.value = routeDraft.to;
    f.elements.stepFree.checked =
      routeDraft?.stepFree ??
      (useLink && params.has("stepFree")
        ? params.get("stepFree") === "1"
        : (window.EmQadamComfort?.get().stepFree ?? false));
    f.onchange = () => {
      routeDraft = {
        from: f.elements.from.value,
        to: f.elements.to.value,
        stepFree: f.elements.stepFree.checked,
      };
    };
    f.onsubmit = e => {
      e.preventDefault();
      drawRoute(host);
    };
  }
  function drawRoute(host) {
    const f = host.querySelector("[data-eq-map-form]"),
      result = host.querySelector("[data-eq-route-result]");
    routeDraft = {
      from: f.elements.from.value,
      to: f.elements.to.value,
      stepFree: f.elements.stepFree.checked,
    };
    const route = window.EmQadamModel.findHospitalRoute(
      mapData,
      routeDraft.from,
      routeDraft.to,
      routeDraft.stepFree
    );
    if (!route) {
      result.innerHTML =
        '<p class="notice">Подходящий путь не найден. Проход может быть закрыт или отсутствует путь без лестниц. Уточните маршрут в регистратуре.</p>';
      return;
    }
    const path = route.nodes.map(n => n.id),
      floors = [...new Set(route.nodes.map(n => n.floor))];
    const diagrams = floors
      .map(
        floor =>
          `<section><h3 class="eq-floor">${floor} этаж</h3><svg class="eq-map" viewBox="0 0 100 100" role="group" aria-label="Схема маршрута, этаж ${floor}">${mapData.edges
            .map(e => {
              const a = mapData.nodes.find(n => n.id === e.from),
                b = mapData.nodes.find(n => n.id === e.to);
              if (a.floor !== floor || b.floor !== floor) return "";
              const selected = path.some(
                (id, i) =>
                  (id === a.id && path[i + 1] === b.id) ||
                  (id === b.id && path[i + 1] === a.id)
              );
              return `<line class="${e.closed ? "eq-closed" : selected ? "eq-path" : "eq-edge"}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
            })
            .join("")}${mapData.nodes
            .filter(n => n.floor === floor)
            .map(
              n =>
                `<g role="button" tabindex="0" data-eq-map-dest="${esc(n.id)}" aria-label="Маршрут к точке: ${esc(n.label)}"><title>${esc(n.label)}</title><circle class="eq-map-hit" cx="${n.x}" cy="${n.y}" r="7"/><circle cx="${n.x}" cy="${n.y}" r="${path.includes(n.id) ? 2 : 1.2}"/><text x="${n.x > 50 ? n.x - 3 : n.x + 3}" text-anchor="${n.x > 50 ? "end" : "start"}" y="${n.y > 88 || ["lift", "stairs"].includes(n.kind) ? n.y - 5 : n.y + 7}">${esc(n.label.length > 19 ? n.label.slice(0, 18) + "…" : n.label)}</text></g>`
            )
            .join("")}</svg></section>`
      )
      .join("");
    result.innerHTML = `${preview ? (mapData.source ? '<p class="notice">Адаптация открытой схемы: '+esc(mapData.source.name)+'. Не проверено на месте. Это не больница Алматы. <a href="'+esc(mapData.source.url)+'" target="_blank" rel="noopener noreferrer">Оригинальный план NHS</a></p>' : '<p class="notice">Условная схема для знакомства. Это не план действующей больницы.</p>') : ""}<p class="eq-route-summary">${esc(route.nodes[0].label)} → ${esc(route.nodes.at(-1).label)} ·${mapData.source ? "по опубликованной схеме" : "около " + route.meters + " м по условной схеме"}</p><p class="small">Выберите точку на схеме, чтобы построить путь к ней. Пунктиром отмечены закрытые проходы.</p>${window.CarevigateRoute.navigatorShell()}<details class="cv-flat-details"><summary>Схемы этажей и все шаги</summary><div class="eq-route-layout"><div>${diagrams}</div><aside><h3>Шаги маршрута</h3><ol class="eq-steps">${route.nodes.map((n, i) => `<li>${i === 0 ? "Начните: " : route.nodes[i - 1].floor !== n.floor ? (n.kind === "lift" ? "На лифте перейдите: " : "По лестнице перейдите: ") : "Пройдите к точке: "}<strong>${esc(n.label)}</strong> · ${n.floor} этаж</li>`).join("")}</ol><p class="small">Доступность лифта и проходов уточните у сотрудников. Маршрут не предназначен для эвакуации.</p><div class="eq-actions"><button class="button secondary" data-eq-action="print">Распечатать</button>${!preview ? '<button class="button secondary" data-eq-action="link">Скопировать ссылку</button><button class="button secondary" data-eq-action="map-refresh">Обновить схему</button>' : ""}</div></aside></div></details>`;
    window.CarevigateRoute.mountNavigator(host,mapData,route,preview);
    result.querySelectorAll("[data-eq-map-dest]").forEach(point => {
      const select = () => {
        const id = point.dataset.eqMapDest;
        f.elements.to.value = id;
        drawRoute(host);
        result
          .querySelector('[data-eq-map-dest="' + CSS.escape(id) + '"]')
          ?.focus({ preventScroll: true });
      };
      point.onclick = select;
      point.onkeydown = e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      };
    });
  }
  async function queue(host, g) {
    host.innerHTML = '<p role="status">Загружаем ваши талоны…</p>';
    try {
      const [a, q, h] = await Promise.all([
        api("/api/booking/appointments"),
        api("/api/hospitals/my/queue"),
        api("/api/hospitals"),
      ]);
      if (g !== generation || !host.isConnected) return;
      const eligible = a.appointments.filter(
        a =>
          a.status === "confirmed" &&
          a.confirmedDate === today() &&
          h.hospitals.some(h => h.id === a.clinicId && h.queueEnabled)
      );
      host.innerHTML = `<p class="notice">Отметьте прибытие, когда вы уже в больнице. Талон не подтверждает медицинский приоритет. При резком ухудшении самочувствия сразу обратитесь к сотруднику.</p><div class="eq-grid">${q.tickets.map(t => `<article class="panel eq-ticket ${esc(t.status)}"><strong>${esc(t.ticket)}</strong><h2>${esc(labels[t.status])}</h2><p>${esc(a.appointments.find(a => a.id === t.appointmentId)?.clinicName || "Больница")} · запись ${esc(t.visitTime)}</p>${t.ahead !== null ? `<p>Перед вами в общем списке: ${t.ahead}. Это не очередь к конкретному врачу: порядок приёма определяет медперсонал.</p>` : ""}${t.destination ? `<p>Куда пройти: ${esc(t.destinationLabel || "уточните кабинет у сотрудника")}</p><button class="button" data-eq-ticket-route="${esc(t.clinicId)}" data-destination="${esc(t.destination)}">Маршрут к кабинету</button>` : ""}${["waiting", "called"].includes(t.status) ? `<button class="button secondary" data-eq-cancel="${esc(t.id)}">Отменить талон</button>` : ""}</article>`).join("")}</div>${eligible
        .filter(a => !q.tickets.some(t => t.appointmentId === a.id))
        .map(a => {
          const clinic = h.hospitals.find(h => h.id === a.clinicId),
            w = window.EmQadamModel.checkInWindow(
              a,
              clinic.checkInBefore,
              clinic.checkInAfter
            ),
            opens = new Intl.DateTimeFormat("ru-RU", {
              timeZone: "Asia/Almaty",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(w.opensAt));
          return `<article class="panel"><h2>${esc(a.clinicName)}</h2><p>Сегодня · ${esc(a.confirmedTime)} (Алматы)</p>${w.state === "early" ? `<p>Отметка прибытия откроется в ${opens} по Алматы.</p>` : w.state === "late" ? "<p>Окно электронной отметки закончилось. Обратитесь в регистратуру.</p>" : ""}<button class="button" data-eq-checkin="${esc(a.id)}" ${w.state === "open" ? "" : "disabled"}>Я в больнице · получить талон</button></article>`;
        })
        .join(
          ""
        )}${!eligible.length && !q.tickets.length ? '<div class="panel eq-empty"><h2>На сегодня талонов нет</h2><p>Электронный талон доступен по подтверждённой записи на сегодня, если больница включила эту функцию.</p><button class="button secondary" data-eq-action="book">Открыть мои записи</button></div>' : ""}<p data-eq-status class="eq-status" role="status"></p><p class="small">Статус обновляется каждые 30 секунд, пока раздел открыт. При приглашении также придёт сообщение, если подключён выбранный вами email или Telegram. Точное время ожидания не гарантируется.</p><button class="button secondary" data-eq-action="refresh">Обновить</button>`;
      polling = setTimeout(() => {
        if (
          !document.hidden &&
          host.isConnected &&
          tab === "queue" &&
          !host.contains(document.activeElement)
        )
          queue(host, g);
        else if (host.isConnected && tab === "queue")
          polling = setTimeout(() => mountContent(), 30000);
      }, 30000);
    } catch (e) {
      if (g === generation && host.isConnected)
        host.innerHTML = `<div class="panel eq-empty"><h2>Ваши талоны</h2><p role="status">${esc(e.message)}</p>${!window.DentalAccount?.current() ? '<button class="button" data-eq-action="login">Войти в аккаунт</button>' : ""}<button class="button secondary" data-eq-action="refresh">Повторить</button></div>`;
    }
  }
  function mountContent() {
    clearTimeout(polling);
    const host = document.querySelector("#eq-content");
    if (!host) return;
    generation++;
    const g = generation;
    host.setAttribute("aria-labelledby", "eq-tab-" + tab);
    document.querySelectorAll("[data-eq-tab]").forEach(b => {
      b.setAttribute("aria-selected", String(b.dataset.eqTab === tab));
      b.tabIndex = b.dataset.eqTab === tab ? 0 : -1;
    });
    if (tab === "visit") visits(host);
    if (tab === "prepare") prepare(host);
    if (tab === "route") routes(host, g);
    if (tab === "queue") queue(host, g);
  }
  document.addEventListener("click", async e => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button.dataset.eqTab) {
      tab = button.dataset.eqTab;
      window.CarevigatePages.push("hospitals",tab);
      mountContent();
      return;
    }
    const host = button.closest("#eq-content");
    if (!host) return;
    if (!button.dataset.eqAction && !button.dataset.eqCheckin && !button.dataset.eqCancel && !button.dataset.eqTicketRoute) return;
    try {
      const action = button.dataset.eqAction;
      if (action === "dentistry") window.DentalDemo.navigate("services");
      if (action === "book") window.DentalLiveServices.open();
      if (action === "care") window.DentalCare.open();
      if (action === "clinical") window.DentalClinical.open();
      if (action === "login") window.DentalAccount.open();
      if (action === "refresh") mountContent();
      if (action === "print") window.print();
      if (action === "map-refresh" && !preview && chosen)
        loadMap(host, generation);
      if (action === "sample" || action === "source") {
        mapEpoch++;
        routeDraft = null;
        mapData = structuredClone(action === "source" ? window.CarevigateRoute.referenceMap : sample);
        host.querySelector("[data-eq-map-form]").elements.hospital.value = "";
        preview = true;
        routeFields(host);
        drawRoute(host);
        status(
          host,
          mapData.source ? "Открытый план NHS: проверка актуальности и проходов на месте не выполнена." : "Пример: вымышленная схема. Не используйте для поиска реального кабинета."
        );
      }
      if (action === "link") {
        const f = host.querySelector("[data-eq-map-form]"),
          url = new URL(location.href);
        url.search = "";
        url.searchParams.set("hospital", chosen);
        url.searchParams.set("from", f.elements.from.value);
        url.searchParams.set("to", f.elements.to.value);
        url.searchParams.set(
          "stepFree",
          f.elements.stepFree.checked ? "1" : "0"
        );
        url.hash = "hospitals";
        await navigator.clipboard.writeText(url.href);
        status(host, "Ссылка скопирована.");
      }
      if (button.dataset.eqCheckin) {
        button.disabled = true;
        await post("/api/hospitals/check-in", {
          appointmentId: button.dataset.eqCheckin,
          consent: true,
        });
        mountContent();
      }
      if (button.dataset.eqCancel) {
        button.disabled = true;
        await post(
          "/api/hospitals/queue/" +
            encodeURIComponent(button.dataset.eqCancel) +
            "/cancel",
          {}
        );
        mountContent();
      }
      if (button.dataset.eqTicketRoute) {
        chosen = button.dataset.eqTicketRoute;
        const url = new URL(location.href);
        url.searchParams.set("hospital", chosen);
        url.searchParams.set("to", button.dataset.destination);
        history.replaceState(null, "", url);
        tab = "route";
        window.CarevigatePages.push("hospitals",tab);
        mountContent();
      }
    } catch (error) {
      status(host, error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  document.addEventListener("keydown", e => {
    const b = e.target.closest("[data-eq-tab]");
    if (!b || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key))
      return;
    e.preventDefault();
    const all = [...document.querySelectorAll("[data-eq-tab]")],
      i = all.indexOf(b);
    const target =
      e.key === "Home"
        ? all[0]
        : e.key === "End"
          ? all.at(-1)
          : all[
              (i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length
            ];
    target.click();
    target.focus();
  });
  document.addEventListener("dental-account-logout", () => {
    generation++;
    clearTimeout(polling);
    if (document.querySelector("[data-eq-page]")) mountContent();
  });
  document.addEventListener("emqadam-comfort-change", event => {
    const host = document.querySelector("#eq-content"),
      f = host?.querySelector("[data-eq-map-form]");
    if (!f?.elements.stepFree) return;
    f.elements.stepFree.checked = event.detail.stepFree;
    routeDraft = {
      from: f.elements.from.value,
      to: f.elements.to.value,
      stepFree: event.detail.stepFree,
    };
    if (
      mapData &&
      host.querySelector("[data-eq-route-result]")?.childElementCount
    )
      drawRoute(host);
  });
  document.addEventListener("dental-account-profile", () => {
    if (document.querySelector("[data-eq-page]")) mountContent();
  });
  function mount() {
    const page = document.querySelector(
      "[data-eq-page]:not([data-eq-mounted])"
    );
    if (page) {
      page.dataset.eqMounted = "true";
      mountContent();
    }
    if (!page && !document.querySelector("[data-eq-page]")) {
      clearTimeout(polling);
      generation++;
    }
  }
  new MutationObserver(mount).observe(document.getElementById("app"), {
    childList: true,
    subtree: true,
  });
  const initial = new URLSearchParams(location.search);
  const initialPage=window.CarevigatePages?.read();
  if(initialPage?.tab)tab=initialPage.tab;
  chosen = initial.get("hospital") || "";
  if (chosen) tab = "route";
  else if (initial.get("view") === "queue") tab = "queue";
  window.EmQadam = Object.freeze({
    render,
    currentTab: () => tab,
    setTab: value => { if (["visit","route","queue","prepare"].includes(value)) tab=value; },
    open,
    sample,
    openRoute: id => {
      if (chosen !== id) routeDraft = null;
      chosen = id;
      tab = "route";
      window.DentalDemo.navigate("hospitals");
    },
  });
  mount();
})();
