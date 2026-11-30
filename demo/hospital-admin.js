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
  let dialog,
    epoch = 0,
    config = null,
    clinicId = "",
    owner = false,
    data = null, queuePoll;
  const kinds = {
    entrance: "Вход",
    reception: "Регистратура",
    room: "Кабинет",
    lift: "Лифт",
    stairs: "Лестница",
    corridor: "Коридор",
  };
  const states = {
    waiting: "Ожидает",
    called: "Приглашён",
    completed: "Завершён",
    skipped: "Не подошёл",
    cancelled: "Отменён",
  };
  const defaults = () => ({
    kind: "clinic",
    queueEnabled: false,
    remoteQueueEnabled:false,
    published: false,
    map: { nodes: [], edges: [] },
    verifiedByStaff: false,
  });
  async function api(url, options = {}) {
    const r = await fetch(url, {
      cache: "no-store",
      ...options,
      headers: { "Content-Type": "application/json" },
    });
    let d;
    try {
      d = await r.json();
    } catch {
      throw Error("Сервер недоступен.");
    }
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  function output(t) {
    if (dialog?.open)
      dialog.querySelector("[data-eq-admin-status]").textContent = t;
  }
  const host = () => dialog.querySelector("[data-eq-admin-body]");
  const base = () => (owner ? "/api/owner/hospitals/" : "/api/hospitals/");
  async function open(asOwner = true) {
    clearTimeout(queuePoll);
    owner = asOwner;
    epoch++;
    const g = epoch;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "account-dialog";
      dialog.style.cssText =
        "width:min(960px,calc(100% - 24px));max-height:90dvh;overflow:auto;padding:24px";
      dialog.setAttribute("aria-labelledby", "eq-admin-title");
      dialog.addEventListener("close", () => {
        epoch++;clearTimeout(queuePoll);
        config = null;
        data = null;
        dialog.replaceChildren();
      });
      document.body.append(dialog);
    }
    dialog.innerHTML =
      '<div class="card-head"><h2 id="eq-admin-title">Carevigate · клиники</h2><button type="button" class="control" data-eq-admin-close aria-label="Закрыть">×</button></div><p class="eq-status" data-eq-admin-status role="status"></p><div data-eq-admin-body>Загружаем…</div>';
    dialog.querySelector("[data-eq-admin-close]").onclick = () =>
      dialog.close();
    if (!dialog.open) dialog.showModal();
    try {
      data = owner
        ? await api("/api/owner/hospitals")
        : await api("/api/clinical/me");
      if (g !== epoch || !dialog.open) return;
      const clinics = owner
        ? data.clinics
        : (data.memberships || [])
            .filter(m => m.status === "verified")
            .map(m => ({ id: m.clinicId, name: m.clinicName }));
      if (!clinics.length) {
        host().innerHTML =
          "<p>Нет подключённых клиник с доступом к управлению. Владелец подключает клинику и подтверждает сотрудников.</p>";
        return;
      }
      clinicId = clinics.some(c => c.id === clinicId)
        ? clinicId
        : clinics[0].id;
      host().innerHTML = `<label>Клиника<select class="input" data-eq-admin-clinic>${clinics.map(c => `<option value="${esc(c.id)}" ${c.id === clinicId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label><div class="eq-actions">${owner ? '<button class="button secondary" data-eq-admin-view="map">Схема и подключение</button>' : ""}<button class="button secondary" data-eq-admin-view="queue">Очередь и загрузка</button>${owner ? '<button class="button secondary" data-eq-admin-view="feedback">Отзывы об организации</button>' : ""}</div><div data-eq-editor class="eq-admin"></div>`;
      host().querySelector("select").onchange = e => {
        clinicId = e.target.value;
        output("");
        if (owner) edit();
        else loadQueue();
      };
      host()
        .querySelectorAll("[data-eq-admin-view]")
        .forEach(
          b =>
            (b.onclick = () =>
              b.dataset.eqAdminView === "map"
                ? edit()
                : b.dataset.eqAdminView === "feedback"
                  ? loadFeedback()
                  : loadQueue())
        );
      if (owner) edit();
      else loadQueue();
    } catch (e) {
      if (g === epoch) host().textContent = e.message;
    }
  }
  function editor() {
    return dialog.querySelector("[data-eq-editor]");
  }
  function invalidate() {
    config.published = false;
    config.verifiedByStaff = false;
    const f = editor().querySelector("[data-eq-profile]");
    if (f) {
      f.elements.published.checked = false;
      f.elements.verified.checked = false;
    }
  }
  function saveDraft() {
    const f = editor().querySelector("[data-eq-profile]");
    if (f) {
      config.kind = f.elements.kind.value;
      config.queueEnabled = f.elements.queue.checked;
      config.remoteQueueEnabled=f.elements.remote.checked;
      config.checkInBefore = Number(f.elements.checkInBefore.value);
      config.checkInAfter = Number(f.elements.checkInAfter.value);
      config.published = f.elements.published.checked;
      config.verifiedByStaff = f.elements.verified.checked;
    }
  }
  function edit() {
    config = structuredClone(
      data.profiles.find(p => p.clinicId === clinicId) || defaults()
    );
    config.map ||= { nodes: [], edges: [] };
    config.verifiedByStaff = Boolean(config.verifiedAt);
    drawEditor();
  }
  function drawEditor() {
    editor().innerHTML = `<p>Сначала добавьте клинику через «Клиники и заявки пациентов». Здесь включается очередь и публикуется её проверенная схема.</p><form data-eq-profile class="eq-form"><label>Направление<select class="input" name="kind"><option value="hospital">Больница</option><option value="clinic">Клиника</option><option value="oncology">Онкология</option></select></label><label class="check-row"><input type="checkbox" name="queue" ${config.queueEnabled ? "checked" : ""}><span>Включить талоны по подтверждённым записям на сегодня</span></label><label class="check-row"><input type="checkbox" name="remote" ${config.remoteQueueEnabled?"checked":""}><span>Разрешить получать талон онлайн до прибытия в клинику</span></label><div class="form-grid"><label>Отметка прибытия: за сколько минут до приёма<input class="input" name="checkInBefore" type="number" min="0" max="240" value="${config.checkInBefore ?? 60}" required></label><label>Сколько минут после времени приёма<input class="input" name="checkInAfter" type="number" min="15" max="360" value="${config.checkInAfter ?? 120}" required></label></div><p class="small">Окно действует только в день записи. Прибытие вне окна оформляется через регистратуру; это организационное правило, не оценка срочности.</p><label class="check-row"><input type="checkbox" name="verified" ${config.verifiedByStaff ? "checked" : ""}><span>Сотрудник больницы проверил точки, проходы, этажи и доступность маршрутов</span></label><label class="check-row"><input type="checkbox" name="published" ${config.published ? "checked" : ""}><span>Опубликовать проверенную схему для пациентов</span></label><button class="button" type="submit">Сохранить настройки и схему</button></form><section><h3>1. Точки на схеме</h3><p class="small">Координаты X и Y — положение на схеме этажа от 0 до 100. Название кабинета должно совпадать с указателями. Эта схема не является эвакуационной.</p><div class="eq-editor-list" data-eq-nodes>${config.map.nodes.map(n => `<div class="eq-editor-row"><span><strong>${esc(n.label)}</strong> · ${n.floor} этаж · ${kinds[n.kind]}<small>${esc(n.id)} · X ${n.x}, Y ${n.y}</small></span><button class="button secondary" data-eq-remove-node="${esc(n.id)}" aria-label="Удалить ${esc(n.label)}">×</button></div>`).join("") || "<p>Точек пока нет.</p>"}</div><form class="eq-form" data-eq-node><label>Название<input class="input" name="label" required maxlength="100" placeholder="Кабинет 201"></label><div class="form-grid"><label>Тип<select class="input" name="kind">${Object.entries(
      kinds
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        ""
      )}</select></label><label>Этаж<input class="input" type="number" name="floor" min="-5" max="100" value="1" required></label><label>X<input class="input" type="number" name="x" min="0" max="100" step="any" value="50" required></label><label>Y<input class="input" type="number" name="y" min="0" max="100" step="any" value="50" required></label></div><button class="button secondary">Добавить точку</button></form></section><section><h3>2. Проходы между точками</h3><div class="eq-editor-list">${config.map.edges.map((e, i) => `<div class="eq-editor-row"><span>${esc(config.map.nodes.find(n => n.id === e.from)?.label)} ↔ ${esc(config.map.nodes.find(n => n.id === e.to)?.label)} · ${e.meters} м ${e.stairs ? "· лестница" : ""} ${e.closed ? "· закрыт" : ""}</span><button class="button secondary" data-eq-toggle-edge="${i}" type="button">${e.closed ? "Открыть" : "Закрыть"}</button><button class="button secondary" data-eq-remove-edge="${i}" aria-label="Удалить проход">×</button></div>`).join("") || "<p>Проходов пока нет.</p>"}</div><form class="eq-form" data-eq-edge><div class="form-grid"><label>Откуда<select class="input" name="from" required>${nodeOptions()}</select></label><label>Куда<select class="input" name="to" required>${nodeOptions()}</select></label><label>Расстояние, м<input class="input" name="meters" type="number" min="0.1" max="5000" step="any" required></label></div><label class="check-row"><input type="checkbox" name="stairs"><span>Проход по лестнице</span></label><button class="button secondary">Добавить проход</button></form></section><section><h3>3. QR-коды и ссылки</h3><p class="small">Сохраните и опубликуйте проверенную схему, затем создайте QR-код для точки у входа или лифта. Код не содержит данных пациента.</p><label>Точка начала<select class="input" data-eq-qr-node>${nodeOptions()}</select></label><div class="eq-actions"><button class="button secondary" data-eq-make-qr>Создать QR-код</button></div><div data-eq-qr-result></div></section><details><summary>Импорт / экспорт схемы</summary><p>Можно перенести согласованную схему между средами. После импорта снова требуется проверка сотрудником.</p><textarea class="input" data-eq-json aria-label="JSON схемы">${esc(JSON.stringify(config.map, null, 2))}</textarea><button class="button secondary" data-eq-import>Импортировать в черновик</button></details>`;
    const f = editor().querySelector("[data-eq-profile]");
    f.elements.kind.value = config.kind;
    f.onchange = saveDraft;
    f.onsubmit = async e => {
      e.preventDefault();
      saveDraft();
      const button = f.querySelector("button");
      button.disabled = true;
      try {
        const map = config.map.nodes.length ? config.map : null;
        await api("/api/owner/hospitals/" + encodeURIComponent(clinicId), {
          method: "PUT",
          body: JSON.stringify({
            kind: config.kind,
            queueEnabled: config.queueEnabled,
            remoteQueueEnabled:config.queueEnabled&&config.remoteQueueEnabled,
            checkInBefore: config.checkInBefore,
            checkInAfter: config.checkInAfter,
            published: config.published,
            map,
            verifiedByStaff: config.verifiedByStaff,
          }),
        });
        const latest = await api("/api/owner/hospitals");
        data = latest;
        output(
          "Настройки сохранены. " +
            (config.published
              ? "Схема опубликована."
              : "Схема скрыта от пациентов.")
        );
      } catch (e) {
        output(e.message);
      } finally {
        button.disabled = false;
      }
    };
    editor().querySelector("[data-eq-node]").onsubmit = e => {
      e.preventDefault();
      saveDraft();
      const f = e.target;
      if (!f.reportValidity()) return;
      config.map.nodes.push({
        id: "n-" + crypto.randomUUID().slice(0, 12),
        label: f.elements.label.value.trim(),
        kind: f.elements.kind.value,
        floor: Number(f.elements.floor.value),
        x: Number(f.elements.x.value),
        y: Number(f.elements.y.value),
      });
      invalidate();
      drawEditor();
      output(
        "Точка добавлена в черновик. После изменений повторно проверьте схему."
      );
    };
    editor().querySelector("[data-eq-edge]").onsubmit = e => {
      e.preventDefault();
      saveDraft();
      const f = e.target;
      if (!f.reportValidity()) return;
      const from = f.elements.from.value,
        to = f.elements.to.value;
      if (from === to) {
        output("Выберите две разные точки.");
        return;
      }
      if (
        config.map.edges.some(
          e =>
            (e.from === from && e.to === to) || (e.from === to && e.to === from)
        )
      ) {
        output("Этот проход уже добавлен.");
        return;
      }
      config.map.edges.push({
        from,
        to,
        meters: Number(f.elements.meters.value),
        stairs: f.elements.stairs.checked,
      });
      invalidate();
      drawEditor();
    };
    editor()
      .querySelectorAll("[data-eq-remove-node]")
      .forEach(
        b =>
          (b.onclick = () => {
            saveDraft();
            const id = b.dataset.eqRemoveNode;
            config.map.nodes = config.map.nodes.filter(n => n.id !== id);
            config.map.edges = config.map.edges.filter(
              e => e.from !== id && e.to !== id
            );
            invalidate();
            drawEditor();
          })
      );
    editor()
      .querySelectorAll("[data-eq-remove-edge]")
      .forEach(
        b =>
          (b.onclick = () => {
            saveDraft();
            config.map.edges.splice(Number(b.dataset.eqRemoveEdge), 1);
            invalidate();
            drawEditor();
          })
      );
    editor()
      .querySelectorAll("[data-eq-toggle-edge]")
      .forEach(
        b =>
          (b.onclick = () => {
            saveDraft();
            const edge = config.map.edges[Number(b.dataset.eqToggleEdge)];
            edge.closed = !edge.closed;
            invalidate();
            drawEditor();
            output(
              "Проход изменён в черновике. Проверьте и опубликуйте схему, чтобы пациенты получили новый маршрут."
            );
          })
      );
    editor().querySelector("[data-eq-import]").onclick = () => {
      try {
        const m = JSON.parse(editor().querySelector("[data-eq-json]").value);
        if (!validMapShape(m)) throw Error("Проверьте формат и границы схемы.");
        saveDraft();
        config.map = m;
        invalidate();
        drawEditor();
        output("Импортировано в черновик. Проверьте и сохраните.");
      } catch (e) {
        output(e.message);
      }
    };
    editor().querySelector("[data-eq-make-qr]").onclick = () => {
      if (!data.profiles.find(p => p.clinicId === clinicId && p.published)) {
        output("Сначала сохраните опубликованную схему.");
        return;
      }
      const id = editor().querySelector("[data-eq-qr-node]").value;
      if (!id) return;
      if (
        !data.profiles
          .find(p => p.clinicId === clinicId)
          ?.map?.nodes.some(n => n.id === id)
      ) {
        output("Сначала сохраните эту точку в опубликованной схеме.");
        return;
      }
      const url = new URL("/demo/", location.origin);
      url.searchParams.set("hospital", clinicId);
      url.searchParams.set("from", id);
      url.hash = "hospitals";
      const qr = window.qrcode(0, "M");
      qr.addData(url.href);
      qr.make();
      const result = editor().querySelector("[data-eq-qr-result]");
      result.innerHTML = qr.createSvgTag({
        cellSize: 4,
        margin: 4,
        scalable: true,
      });
      const svg = result.querySelector("svg");
      svg.classList.add("eq-print-qr");
      const a = document.createElement("a");
      a.className = "button secondary";
      a.textContent = "Скачать QR-код · SVG";
      a.download = "Carevigate-" + id + ".svg";
      a.href =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      result.append(a);
      const link = document.createElement("p");
      link.textContent = url.href;
      link.style.overflowWrap = "anywhere";
      result.append(link);
    };
  }
  function nodeOptions() {
    return (
      '<option value="">Выберите точку</option>' +
      config.map.nodes
        .map(
          n =>
            `<option value="${esc(n.id)}">${esc(n.label)} · ${n.floor} этаж</option>`
        )
        .join("")
    );
  }
  function validMapShape(m) {
    return (
      m &&
      Array.isArray(m.nodes) &&
      m.nodes.length <= 200 &&
      Array.isArray(m.edges) &&
      m.edges.length <= 600 &&
      m.nodes.every(
        n =>
          n &&
          typeof n.id === "string" &&
          /^[a-zA-Z0-9_-]{1,40}$/.test(n.id) &&
          typeof n.label === "string" &&
          n.label.length <= 100 &&
          Object.hasOwn(kinds, n.kind) &&
          Number.isInteger(n.floor) &&
          n.floor >= -5 &&
          n.floor <= 100 &&
          Number.isFinite(n.x) &&
          n.x >= 0 &&
          n.x <= 100 &&
          Number.isFinite(n.y) &&
          n.y >= 0 &&
          n.y <= 100
      ) &&
      m.edges.every(
        e =>
          e &&
          typeof e.from === "string" &&
          typeof e.to === "string" &&
          typeof e.stairs === "boolean" &&
          (e.closed === undefined || typeof e.closed === "boolean") &&
          Number.isFinite(e.meters) &&
          e.meters > 0 &&
          e.meters <= 5000
      )
    );
  }
  async function loadFeedback() {
    const g = ++epoch;
    editor().textContent = "Загружаем отзывы…";
    try {
      const d = await api("/api/owner/hospital-feedback");
      if (g !== epoch || !dialog.open) return;
      editor().innerHTML = `<h3>Организация визита глазами пациентов</h3><p class="small">${esc(d.note)}</p><div class="eq-grid">${d.summary.map(row => `<article class="panel"><h4>${esc(row.clinicName)}</h4><p><strong>${Number(row.average).toFixed(1)} / 5</strong> · ${Number(row.total)} оценок</p></article>`).join("") || "<p>Оценок пока нет. Форма появится у пациента после завершённой записи.</p>"}</div><h4>Последние отзывы</h4>${d.recent.map(row => `<article class="panel"><strong>${esc(row.clinicName)} · ${Number(row.rating)} / 5</strong><p>${esc(row.feedback || "Без комментария")}</p><small>${new Date(row.feedbackAt).toLocaleDateString("ru-RU", { timeZone: "Asia/Almaty" })}</small></article>`).join("")}<button class="button secondary" data-eq-reviews-refresh>Обновить отзывы</button>`;
      editor().querySelector("[data-eq-reviews-refresh]").onclick =
        loadFeedback;
    } catch (e) {
      if (g === epoch) editor().textContent = e.message;
    }
  }
  async function loadQueue() {
    clearTimeout(queuePoll);
    const g = ++epoch,
      selected = clinicId;
    editor().textContent = "Загружаем очередь…";
    try {
      const d = await api(
        base() +
          encodeURIComponent(selected) +
          (owner ? "/queue" : "/staff-queue")
      );
      if (g !== epoch || !dialog.open) return;
      const rank=q=>q.status==='called'?0:q.status==='waiting'?(q.arrivedAt?1:2):3;
      d.queue.sort((a,b)=>rank(a)-rank(b)||String(a.visitTime).localeCompare(String(b.visitTime)));
      const map = owner
        ? data.profiles.find(p => p.clinicId === selected && p.published)?.map
        : null;
      editor().innerHTML = `<p>Талоны подтверждённых записей на сегодня. Порядок приглашения и медицинский приоритет определяет сотрудник. Здесь не меняется статус самого приёма.</p>${
        owner
          ? `<div class="eq-kpis">${Object.entries({
              checkedIn: "Талонов",
              waiting: "Ожидают",
              completed: "Завершены",
              skipped: "Не подошли",
            })
              .map(
                ([key, label]) =>
                  `<div><strong>${d.metrics[key]}</strong>${label}</div>`
              )
              .join("")}</div>`
          : ""
      }${
        d.queue
          .map(
            q =>
              `<article class="panel"><h3>${esc(q.ticket)} · ${esc(states[q.status])}</h3><p>Запись ${esc(q.visitTime)} · ${q.arrivedAt?"Прибытие подтверждено":"Ещё не прибыл"}</p>${
                ["waiting", "called"].includes(q.status)
                  ? `<form data-eq-ticket="${esc(q.id)}" class="eq-form"><label>Точка назначения ${
                      map
                        ? `<select class="input" name="destination"><option value="">Общая регистратура</option>${map.nodes
                            .filter(
                              n => n.kind === "room" || n.kind === "reception"
                            )
                            .map(
                              n =>
                                `<option value="${esc(n.id)}">${esc(n.label)}</option>`
                            )
                            .join("")}</select>`
                        : '<input class="input" name="destination" maxlength="40" placeholder="ID кабинета на опубликованной схеме (необязательно)">'
                    }</label><label>Приоритет сотрудника (0–5)<input class="input" name="priority" type="number" min="0" max="5" value="${q.priority}"></label><div class="eq-actions">${q.status==='waiting'&&!q.arrivedAt?'<button class="button" name="state" value="arrived">Подтвердить прибытие</button>':''}${q.status === "waiting" ? `<button class="button" name="state" value="called" ${q.arrivedAt?'':'disabled'}>Пригласить</button>` : '<button class="button" name="state" value="completed">Завершить талон</button>'}<button class="button secondary" name="state" value="skipped">Не подошёл</button><button class="button secondary" name="state" value="cancelled">Отменить талон</button></div></form>`
                  : ""
              }</article>`
          )
          .join("") || "<p>Сегодня талонов пока нет.</p>"
      }<button class="button secondary" data-eq-queue-refresh>Обновить очередь</button>`;
      const overview=document.createElement('p');overview.className='small';overview.textContent=`В клинике ожидают: ${d.queue.filter(q=>q.status==='waiting'&&q.arrivedAt).length} · Ещё в пути: ${d.queue.filter(q=>q.status==='waiting'&&!q.arrivedAt).length} · Приглашены: ${d.queue.filter(q=>q.status==='called').length}`;editor().prepend(overview);
      const refreshWhenIdle=()=>{if(!dialog?.open||g!==epoch||!editor().querySelector('[data-eq-queue-refresh]'))return;if(document.hidden||editor().contains(document.activeElement)){queuePoll=setTimeout(refreshWhenIdle,30000);return;}loadQueue();};queuePoll=setTimeout(refreshWhenIdle,30000);
      editor().querySelector("[data-eq-queue-refresh]").onclick = loadQueue;
      editor()
        .querySelectorAll("[data-eq-ticket]")
        .forEach(
          f =>
            (f.onsubmit = async e => {
              e.preventDefault();
              if (!e.submitter || !f.reportValidity()) return;
              const status = e.submitter.value,
                destination = f.elements.destination.value;
              f.querySelectorAll("button").forEach(b => (b.disabled = true));
              try {
                await api(
                  base() +
                    encodeURIComponent(selected) +
                    "/queue/" +
                    encodeURIComponent(f.dataset.eqTicket) +
                    "/transition",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      status,
                      priority: Number(f.elements.priority.value),
                      ...(destination ? { destination } : {}),
                    }),
                  }
                );
                output("Статус талона обновлён.");
                await loadQueue();
              } catch (e) {
                output(e.message);
                f.querySelectorAll("button").forEach(b => (b.disabled = false));
              }
            })
        );
    } catch (e) {
      if (g === epoch) editor().textContent = e.message;
    }
  }
  function mount() {
    const target = document.querySelector(
      "[data-owner-dashboard][data-loaded]"
    );
    if (target && !target.querySelector("[data-eq-owner]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.eqOwner = "";
      b.textContent = "Carevigate · схема клиники и очередь";
      b.onclick = () => open(true);
      target.append(b);
    }
    const tools = document.querySelector(".doctor-services-tools");
    if (tools && !tools.querySelector("[data-eq-staff]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.eqStaff = "";
      b.textContent = "Электронная очередь моей клиники";
      b.onclick = () => open(false);
      tools.append(b);
    }
  }
  document.addEventListener("emqadam-owner-logout", () => {
    epoch++;
    dialog?.close();
  });
  document.addEventListener("dental-account-logout", () => {
    epoch++;
    dialog?.close();
  });
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  mount();
})();
