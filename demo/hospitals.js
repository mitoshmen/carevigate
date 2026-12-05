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
    tab = "route",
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
      signal:AbortSignal.timeout(12000),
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
  function render(){return `<section class="eq-page eq-navigation-page" data-eq-page><div class="eq-intro"><span class="eyebrow">Carevigate</span><h1>${tab==='queue'?text('Мой электронный талон','My queue ticket','Электронды талоным'):text('Найти кабинет','Find your room','Кабинетті табу')}</h1><p>${tab==='queue'?text('Талон, прибытие в клинику и приглашение к кабинету.','Your arrival status and invitation to the room.','Келу күйі және кабинетке шақыру.'):text('Выберите схему, точку старта и кабинет. Затем следуйте подсказкам на карте.','Choose a map, starting point and room, then follow the directions.','Сызбаны, бастапқы нүктені және кабинетті таңдап, нұсқауларды орындаңыз.')}</p></div><div id="eq-content"></div></section>`;}
  function status(host, message) {
    const p = host.querySelector("[data-eq-status]");
    if (p) p.textContent = message;
  }
  function open(action){if(action==='visit'){window.DentalDemo.navigate('booking');return;}if(action==='prepare'){window.DentalDemo.navigate('visits');return;}tab=action==='queue'?'queue':'route';window.DentalDemo.navigate('hospitals');}
  function routeShell(host){host.innerHTML=`<div class="cv-route-planner"><form class="eq-form cv-route-form" data-eq-map-form><label>${text('План клиники','Building map','Ғимарат сызбасы')}<select class="input" name="hospital"><optgroup label="Примеры"><option value="__example">Макет частной клиники · 2 этажа</option><option value="__source">Forth Valley Royal · Шотландия · пример по плану NHS</option></optgroup></select></label><div data-eq-route-fields></div></form><button type="button" class="button secondary cv-getthere" data-eq-getthere hidden>${text('Как добраться до здания','Getting to the building','Ғимаратқа қалай жетуге болады')}</button><p class="eq-status cv-map-status" data-eq-status role="status"></p><div data-eq-route-result></div><details class="cv-map-info"><summary>${text('О схемах и ограничениях','About maps and limitations','Сызбалар мен шектеулер туралы')}</summary><p>${text('Учебная схема не является планом клиники Алматы. Реальные маршруты появляются после проверки плана сотрудником клиники. Это не GPS и не схема эвакуации.','The example is not an Almaty hospital map. Real routes need a hospital-verified plan. This is not GPS or an evacuation map.','Үлгі Алматы ауруханасының жоспары емес. Нақты бағыт қызметкер тексергеннен кейін жарияланады. Бұл GPS немесе эвакуация сызбасы емес.')}</p><a href="https://nhsforthvalley.com/hospitals/forth-valley-royal-hospital/about-the-hospital/floor-plans/" target="_blank" rel="noopener noreferrer">Источник открытого плана NHS</a></details></div>`;}
  function showExample(host,source=false){mapEpoch++;preview=true;chosen=source?'__source':'__example';mapData=structuredClone(source?window.CarevigateRoute.referenceMap:sample);host.querySelector('[data-eq-map-form]').elements.hospital.value=chosen;routeFields(host);drawRoute(host);status(host,source?mapData.source.name+': актуальность проходов на месте не подтверждена.':'Учебная схема. Не используйте её для поиска реального кабинета.');}
  async function routes(host,g){
    preview=false;routeShell(host);const f=host.querySelector('[data-eq-map-form]');
    const there=host.querySelector('[data-eq-getthere]'),syncThere=()=>{const h=hospitals.find(x=>x.id===chosen);there.hidden=!h||!window.CvClinicRoute;if(h)there.onclick=()=>window.CvClinicRoute.open({clinicId:h.id,name:h.name,address:h.address});};
    f.elements.hospital.onchange=()=>{routeDraft=null;chosen=f.elements.hospital.value;syncThere();if(chosen==='__example'||chosen==='__source')showExample(host,chosen==='__source');else loadMap(host,g);};
    if(!chosen||chosen.startsWith('__'))showExample(host,chosen==='__source');else{const waiting=document.createElement('option');waiting.value='';waiting.disabled=true;waiting.textContent='Загружаем проверенную схему…';f.elements.hospital.prepend(waiting);f.elements.hospital.value='';}
    try{const response=await api('/api/hospitals');if(g!==generation||!host.isConnected)return;hospitals=(response.hospitals||[]).filter(h=>h.mapPublished);if(hospitals.length){const group=document.createElement('optgroup');group.label='Проверенные схемы';for(const h of hospitals){const option=document.createElement('option');option.value=h.id;option.textContent=h.name;group.append(option);}f.elements.hospital.prepend(group);}syncThere();if(chosen&&!chosen.startsWith('__')){if(hospitals.some(h=>h.id===chosen)){f.elements.hospital.value=chosen;await loadMap(host,g);}else status(host,'Проверенная схема этой клиники пока не опубликована. Выберите пример или другую больницу.');}}
    catch(error){if(g===generation&&host.isConnected&&!preview)status(host,error.message);}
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
      drawRoute(host);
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
          `<option value="${esc(n.id)}">${esc(n.label.replace(/\s*·\s*\d+\s*этаж$/u,""))} · этаж ${n.floor}</option>`
      )
      .join("");
    const destinations=mapData.nodes.filter(n=>n.kind!=='corridor'||n.id===new URLSearchParams(location.search).get('to')).sort((a,b)=>a.floor-b.floor||a.label.localeCompare(b.label,'ru',{numeric:true})).map(n=>`<option value="${esc(n.id)}">${esc(n.label)} · этаж ${n.floor}</option>`).join('');
    area.innerHTML = `<div class="form-grid"><label>Откуда<select class="input" name="from">${options}</select></label><label>Куда<select class="input" name="to"><option value="">Выберите кабинет или ориентир</option>${destinations}</select></label></div><label class="check-row"><input type="checkbox" name="stepFree"><span>Без лестниц · путь через лифт, если доступен</span></label><button class="button" type="submit">Показать путь</button>`;
    const params = new URLSearchParams(location.search),
      useLink = params.get("hospital") === chosen;
    if (useLink && mapData.nodes.some(n => n.id === params.get("from")))
      f.elements.from.value = params.get("from");
    else
      f.elements.from.value =
        mapData.nodes.find(n => n.kind === "entrance")?.id ||
        mapData.nodes[0].id;
    if (useLink && mapData.nodes.some(n => n.id === params.get("to")))
      f.elements.to.value = params.get("to");
    else
      f.elements.to.value = preview ? (mapData.nodes.find(n=>n.kind==='room')?.id||mapData.nodes.at(-1).id) : '';
    if (routeDraft?.from && mapData.nodes.some(n => n.id === routeDraft.from))
      f.elements.from.value = routeDraft.from;
    if (routeDraft?.to && mapData.nodes.some(n => n.id === routeDraft.to))
      f.elements.to.value = routeDraft.to;
    f.elements.stepFree.checked =
      routeDraft?.stepFree ??
      (useLink && params.has("stepFree")
        ? params.get("stepFree") === "1"
        : (window.EmQadamComfort?.get().stepFree ?? false));
    f.onchange = event => {
      if(event.target.name==='hospital'||!f.elements.from||!f.elements.to)return;
      routeDraft = {
        from: f.elements.from.value,
        to: f.elements.to.value,
        stepFree: f.elements.stepFree.checked,
      };
      if(mapData)drawRoute(host);
    };
    f.onsubmit = e => {
      e.preventDefault();
      drawRoute(host);
      const result = host.querySelector("[data-eq-route-result]");
      if (!result) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => {
        const top = result.getBoundingClientRect().top + scrollY - (document.querySelector(".app-header")?.offsetHeight || 0) - 12;
        scrollTo({ top, behavior: still ? "auto" : "smooth" });
        result.classList.remove("eq-route-flash"); void result.offsetWidth; result.classList.add("eq-route-flash");
      });
    };
  }
  function drawRoute(host){
    if(!mapData)return;
    const f=host.querySelector('[data-eq-map-form]'),result=host.querySelector('[data-eq-route-result]');routeDraft={from:f.elements.from.value,to:f.elements.to.value,stepFree:f.elements.stepFree.checked};window.CarevigatePages.replace('hospitals','route',{hospital:chosen,from:routeDraft.from,to:routeDraft.to,stepFree:routeDraft.stepFree?'1':'0'});
    if(!routeDraft.to){result.innerHTML='<p class="notice">Выберите кабинет или ориентир из списка, чтобы увидеть путь. Номер кабинета уточните в записи или у сотрудника.</p>';return;}
    const route=window.EmQadamModel.findHospitalRoute(mapData,routeDraft.from,routeDraft.to,routeDraft.stepFree);
    if(!route){result.innerHTML='<p class="notice">Путь не найден. Проход может быть закрыт или на схеме нет доступного лифта. Обратитесь в регистратуру.</p>';return;}
    const floors=[...new Set(route.nodes.map(n=>n.floor))];
    result.innerHTML=`<p class="eq-route-summary">${esc(route.nodes[0].label)} → ${esc(route.nodes.at(-1).label)} <span>· ${floors.length} ${text('эт.','floors','қабат')}</span></p>${window.CarevigateRoute.navigatorShell()}<details class="cv-flat-details"><summary>${text('Все шаги и печать','All steps and print','Барлық қадамдар және басып шығару')}</summary><ol class="eq-steps">${route.nodes.map(n=>`<li>${esc(n.label)} · этаж ${n.floor}</li>`).join('')}</ol><p class="small">${mapData.source?'Масштаб открытого плана неизвестен; расстояние не вычисляется.':preview?'Расстояния в учебном примере не являются измерениями здания.':'Следуйте указателям и инструкциям сотрудников.'}</p><div class="eq-actions"><button type="button" class="button secondary" data-eq-action="print">Распечатать</button>${preview?'':'<button type="button" class="button secondary" data-eq-action="link">Скопировать ссылку</button><button type="button" class="button secondary" data-eq-action="map-refresh">Обновить схему</button>'}</div></details>`;
    window.CarevigateRoute.mountNavigator(host,mapData,route,preview);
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
      host.innerHTML=`<ol class="cv-ticket-progress" aria-label="Как работает очередь"><li>Подтверждённая запись</li><li>Талон онлайн</li><li>Прибытие в клинику</li><li>Приглашение</li></ol><p class="small">Талон привязан к записи на сегодня. Получение онлайн не отмечает вас прибывшим и не гарантирует приём раньше назначенного времени.</p><div class="eq-grid">${q.tickets.map(t=>`<article class="panel cv-patient-ticket ${esc(t.status)}"><span class="eyebrow">ЭЛЕКТРОННЫЙ ТАЛОН</span><strong class="cv-ticket-number">${esc(t.ticket)}</strong><h2>${esc(t.status==='waiting'&&!t.arrivedAt?'Талон получен · вы ещё в пути':labels[t.status])}</h2><p>${esc(a.appointments.find(a=>a.id===t.appointmentId)?.clinicName||'Клиника')} · ${esc(t.visitTime)}</p>${t.status==='waiting'&&!t.arrivedAt?'<p>Когда придёте, подтвердите прибытие. После этого сотрудник увидит вас среди ожидающих.</p><button class="button" data-eq-checkin="'+esc(t.appointmentId)+'" data-mode="arrival">Я в клинике · подтвердить прибытие</button>':''}${t.ahead!==null&&t.arrivedAt?`<div class="cv-ticket-ahead"><strong>${t.ahead}</strong><span>перед вами в общем списке. Порядок определяет сотрудник; это не точное время ожидания.</span></div>`:''}${t.destination?`<p>Куда пройти: ${esc(t.destinationLabel||'уточните кабинет у сотрудника')}</p><button class="button" data-eq-ticket-route="${esc(t.clinicId)}" data-destination="${esc(t.destination)}">Открыть путь к кабинету</button>`:''}${['waiting','called'].includes(t.status)?`<button class="text-button" data-eq-cancel="${esc(t.id)}">Отменить талон</button>`:''}</article>`).join('')}</div>${eligible.filter(a=>!q.tickets.some(t=>t.appointmentId===a.id)).map(a=>{const clinic=h.hospitals.find(h=>h.id===a.clinicId),w=window.EmQadamModel.checkInWindow(a,clinic.checkInBefore,clinic.checkInAfter),opens=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'}).format(new Date(w.opensAt));return `<article class="panel"><h2>${esc(a.clinicName)}</h2><p>Сегодня · ${esc(a.confirmedTime)} · Казахстан, UTC+5</p>${clinic.remoteQueueEnabled&&w.state!=='late'?`<button class="button" data-eq-checkin="${esc(a.id)}" data-mode="online">Получить талон онлайн</button>`:''}<button class="button secondary" data-eq-checkin="${esc(a.id)}" data-mode="arrival" ${w.state==='open'?'':'disabled'}>Я в клинике · получить талон</button><p class="small">${w.state==='early'?'Подтвердить прибытие можно с '+opens:w.state==='late'?'Окно отметки закончилось. Обратитесь в регистратуру.':'Отмечайте прибытие, когда вы уже на месте.'}</p></article>`;}).join('')}${!eligible.length&&!q.tickets.length?'<section class="panel eq-empty"><h2>На сегодня талонов нет</h2><p>Нужна подтверждённая запись и включённая очередь в выбранной клинике.</p><button class="button secondary" data-eq-action="book">Открыть мои визиты</button></section>':''}<p data-eq-status class="eq-status" role="status"></p><div class="cv-queue-update"><button class="button secondary" data-eq-action="refresh">Обновить статус</button><span class="small">Обновлено в ${new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'}).format(new Date())} · автообновление раз в 30 секунд</span></div><p class="small">Талон не определяет медицинский приоритет. При ухудшении самочувствия сразу обратитесь к сотруднику.</p>`;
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

    document.querySelectorAll("[data-eq-tab]").forEach(b => {
      b.setAttribute("aria-selected", String(b.dataset.eqTab === tab));
      b.tabIndex = b.dataset.eqTab === tab ? 0 : -1;
    });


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
      if (action === "book") window.DentalDemo.navigate("visits");
      if (action === "care") window.DentalCare.open();
      if (action === "clinical") window.DentalClinical.open();
      if (action === "login") window.DentalAccount.open();
      if (action === "refresh") mountContent();
      if (action === "print") window.print();
      if (action === "map-refresh" && !preview && chosen)
        loadMap(host, generation);
      if(action==='sample'||action==='source'){routeDraft=null;showExample(host,action==='source');}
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
          mode:button.dataset.mode||"arrival",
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
        routeDraft=null;chosen=button.dataset.eqTicketRoute;tab='route';
        window.DentalDemo.navigate('hospitals',{query:{hospital:chosen,to:button.dataset.destination}});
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
  if (chosen && initialPage?.tab!=="queue") tab = "route";
  else if (initial.get("view") === "queue") tab = "queue";
  window.EmQadam = Object.freeze({
    render,
    currentTab: () => tab,
    applyLocation: () => {routeDraft=null;chosen=new URLSearchParams(location.search).get("hospital")||"";},
    setTab: value => { tab=value==='queue'?'queue':'route'; },
    open,
    sample,
    openRoute: id => {
      routeDraft = null;
      chosen = id;
      tab = "route";
      window.DentalDemo.navigate("hospitals",{query:{hospital:id}});
    },
  });
  mount();
})();
