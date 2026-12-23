// Health readings diary. The patient records numbers for themselves or a family
// profile; a doctor sees only the sections the patient has opened for that visit.
// It records and draws what was entered: no norms, no colours of "good" or "bad".
(() => {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const TEXT = {
    ru: {
      title: "Дневник показателей", lead: "Записывайте, как вы себя чувствуете, и покажите врачу на приёме. Дневник только хранит цифры и не ставит диагноз. Если стало плохо, звоните 103.",
      person: "Чей дневник", me: "Мой", child: "ребёнок", relative: "близкий", addPerson: "Добавить ребёнка или близкого",
      section: "Раздел", kinds: { therapy: "Терапевт и кардиолог", oncology: "Онколог", pediatrics: "Педиатр", pregnancy: "Беременность", endocrinology: "Эндокринолог", neurology: "Невролог", pulmonology: "Лёгкие и аллергия", rehab: "Восстановление после травмы", wellbeing: "Сон и настроение" },
      date: "Дата", note: "Заметка", noteHint: "Что беспокоило, что изменилось", optional: "можно не всё", save: "Записать", saved: "Записано.",
      need: "Впишите хотя бы одно число или заметку.", bad: "Проверьте число:", badDate: "Дата не может быть в будущем.", charts: "Как менялось", history: "Записи", empty: "Записей пока нет. Заполните поля выше и нажмите «Записать».",
      remove: "Удалить", removeAsk: "Удалить эту запись?", share: "Показать врачу", shareLead: "Включите для визита, и подтверждённый врач этой клиники увидит раздел «{k}». Другие разделы останутся закрыты. Выключить можно в любой момент.", openNow: "Открыто",
      noVisits: "Нет визитов для этого человека. Сначала отправьте заявку на приём.", shared: "Врач видит этот раздел.", unshared: "Этот раздел закрыт для врача.",
      login: "Войдите в аккаунт, чтобы вести дневник.", signIn: "Войти", loading: "Загружаем…", close: "Закрыть", offline: "Нет связи. Попробуйте ещё раз.",
      doctorTitle: "Дневники пациентов", doctorLead: "Здесь только те, кто сам открыл вам дневник. Цифры записаны пациентом и не проверены.", nobody: "Пока никто не открыл вам дневник.", back: "К списку",
      m: { systolic: ["Давление верхнее", "мм рт. ст."], diastolic: ["Давление нижнее", "мм рт. ст."], pulse: ["Пульс", "уд/мин"], weight: ["Вес", "кг"], sugar: ["Сахар", "ммоль/л"],
        pain: ["Боль, 0–10", ""], weakness: ["Слабость, 0–10", ""], nausea: ["Тошнота, 0–10", ""], temperature: ["Температура", "°C"], height: ["Рост", "см"], sleep: ["Сон", "ч"],
        week: ["Неделя беременности", ""], sugarAfter: ["Сахар после еды", "ммоль/л"], hba1c: ["Гликированный гемоглобин", "%"], waist: ["Талия", "см"], headache: ["Головная боль, 0–10", ""], duration: ["Сколько длилась", "ч"], dizziness: ["Головокружение, 0–10", ""],
        saturation: ["Кислород в крови", "%"], peakFlow: ["Пикфлоуметр", "л/мин"], breathless: ["Одышка, 0–10", ""], cough: ["Кашель, 0–10", ""], stiffness: ["Скованность, 0–10", ""], exercise: ["Упражнения", "мин"], steps: ["Шаги", ""],
        mood: ["Настроение: 0 плохое, 10 хорошее", ""], anxiety: ["Тревога, 0–10", ""], energy: ["Силы: 0 нет, 10 много", ""] },
    },
    kk: {
      title: "Көрсеткіштер күнделігі", lead: "Өзіңізді қалай сезінетініңізді жазып, қабылдауда дәрігерге көрсетіңіз. Күнделік тек сандарды сақтайды, диагноз қоймайды. Жағдайыңыз нашарласа, 103-ке қоңырау шалыңыз.",
      person: "Кімнің күнделігі", me: "Менікі", child: "бала", relative: "жақын адам", addPerson: "Бала немесе жақын адам қосу",
      section: "Бөлім", kinds: { therapy: "Терапевт және кардиолог", oncology: "Онколог", pediatrics: "Педиатр", pregnancy: "Жүктілік", endocrinology: "Эндокринолог", neurology: "Невролог", pulmonology: "Өкпе және аллергия", rehab: "Жарақаттан кейін қалпына келу", wellbeing: "Ұйқы және көңіл күй" },
      date: "Күні", note: "Жазба", noteHint: "Не мазалады, не өзгерді", optional: "бәрін толтыру міндетті емес", save: "Жазу", saved: "Жазылды.",
      need: "Кемінде бір сан немесе жазба енгізіңіз.", bad: "Санды тексеріңіз:", badDate: "Күні болашақта болмауы керек.", charts: "Қалай өзгерді", history: "Жазбалар", empty: "Әзірге жазба жоқ. Жоғарыдағы өрістерді толтырып, «Жазу» түймесін басыңыз.",
      remove: "Жою", removeAsk: "Бұл жазбаны жою керек пе?", share: "Дәрігерге көрсету", shareLead: "Визит үшін қоссаңыз, осы клиниканың расталған дәрігері «{k}» бөлімін көреді. Басқа бөлімдер жабық қалады. Кез келген уақытта өшіруге болады.", openNow: "Ашық",
      noVisits: "Бұл адамға визит жоқ. Алдымен қабылдауға өтінім жіберіңіз.", shared: "Дәрігер бұл бөлімді көреді.", unshared: "Бұл бөлім дәрігерге жабылды.",
      login: "Күнделік жүргізу үшін аккаунтқа кіріңіз.", signIn: "Кіру", loading: "Жүктелуде…", close: "Жабу", offline: "Байланыс жоқ. Қайталап көріңіз.",
      doctorTitle: "Пациенттердің күнделіктері", doctorLead: "Мұнда күнделігін өзі ашқандар ғана. Сандарды пациент жазған, тексерілмеген.", nobody: "Әзірге ешкім күнделігін ашпаған.", back: "Тізімге",
      m: { systolic: ["Жоғарғы қысым", "мм с.б."], diastolic: ["Төменгі қысым", "мм с.б."], pulse: ["Пульс", "соққы/мин"], weight: ["Салмақ", "кг"], sugar: ["Қант", "ммоль/л"],
        pain: ["Ауырсыну, 0–10", ""], weakness: ["Әлсіздік, 0–10", ""], nausea: ["Жүрек айну, 0–10", ""], temperature: ["Дене қызуы", "°C"], height: ["Бойы", "см"], sleep: ["Ұйқы", "сағ"],
        week: ["Жүктілік аптасы", ""], sugarAfter: ["Тамақтан кейінгі қант", "ммоль/л"], hba1c: ["Гликирленген гемоглобин", "%"], waist: ["Бел", "см"], headache: ["Бас ауруы, 0–10", ""], duration: ["Қанша уақытқа созылды", "сағ"], dizziness: ["Бас айналу, 0–10", ""],
        saturation: ["Қандағы оттегі", "%"], peakFlow: ["Пикфлоуметр", "л/мин"], breathless: ["Ентігу, 0–10", ""], cough: ["Жөтел, 0–10", ""], stiffness: ["Буынның сіресуі, 0–10", ""], exercise: ["Жаттығу", "мин"], steps: ["Қадам саны", ""],
        mood: ["Көңіл күй: 0 нашар, 10 жақсы", ""], anxiety: ["Мазасыздық, 0–10", ""], energy: ["Күш-қуат: 0 жоқ, 10 көп", ""] },
    },
    en: {
      title: "Health readings diary", lead: "Write down how you feel and show your doctor at the visit. The diary only keeps numbers and does not diagnose. If you feel unwell, call 103.",
      person: "Whose diary", me: "Mine", child: "child", relative: "relative", addPerson: "Add a child or relative",
      section: "Section", kinds: { therapy: "GP and heart", oncology: "Oncology", pediatrics: "Children", pregnancy: "Pregnancy", endocrinology: "Endocrinology", neurology: "Neurology", pulmonology: "Lungs and allergy", rehab: "Recovery after an injury", wellbeing: "Sleep and mood" },
      date: "Date", note: "Note", noteHint: "What bothered you, what changed", optional: "fill in what you have", save: "Save entry", saved: "Saved.",
      need: "Enter at least one number or a note.", bad: "Check this number:", badDate: "The date cannot be in the future.", charts: "How it changed", history: "Entries", empty: "No entries yet. Fill in the fields above and press “Save entry”.",
      remove: "Delete", removeAsk: "Delete this entry?", share: "Show to a doctor", shareLead: "Switch a visit on and a verified doctor of that clinic sees the “{k}” section. Other sections stay closed. You can switch it off at any time.", openNow: "Open",
      noVisits: "No visits for this person. Send a visit request first.", shared: "The doctor can see this section.", unshared: "This section is closed to the doctor.",
      login: "Sign in to keep a diary.", signIn: "Sign in", loading: "Loading…", close: "Close", offline: "No connection. Try again.",
      doctorTitle: "Patient diaries", doctorLead: "Only patients who opened their diary to you. The numbers were entered by the patient and are not verified.", nobody: "Nobody has opened a diary to you yet.", back: "Back to the list",
      m: { systolic: ["Upper pressure", "mmHg"], diastolic: ["Lower pressure", "mmHg"], pulse: ["Pulse", "bpm"], weight: ["Weight", "kg"], sugar: ["Blood sugar", "mmol/L"],
        pain: ["Pain, 0–10", ""], weakness: ["Weakness, 0–10", ""], nausea: ["Nausea, 0–10", ""], temperature: ["Temperature", "°C"], height: ["Height", "cm"], sleep: ["Sleep", "h"],
        week: ["Week of pregnancy", ""], sugarAfter: ["Sugar after a meal", "mmol/L"], hba1c: ["HbA1c", "%"], waist: ["Waist", "cm"], headache: ["Headache, 0–10", ""], duration: ["How long it lasted", "h"], dizziness: ["Dizziness, 0–10", ""],
        saturation: ["Blood oxygen", "%"], peakFlow: ["Peak flow", "L/min"], breathless: ["Shortness of breath, 0–10", ""], cough: ["Cough, 0–10", ""], stiffness: ["Stiffness, 0–10", ""], exercise: ["Exercise", "min"], steps: ["Steps", ""],
        mood: ["Mood: 0 bad, 10 good", ""], anxiety: ["Anxiety, 0–10", ""], energy: ["Energy: 0 none, 10 a lot", ""] },
    },
  };
  const METRICS = {
    therapy: ["systolic", "diastolic", "pulse", "weight", "sugar"],
    oncology: ["pain", "weakness", "nausea", "temperature", "weight"],
    pediatrics: ["temperature", "weight", "height", "sleep"],
    pregnancy: ["week", "weight", "systolic", "diastolic", "pulse", "sugar"],
    endocrinology: ["sugar", "sugarAfter", "hba1c", "weight", "waist"],
    neurology: ["headache", "duration", "dizziness", "sleep"],
    pulmonology: ["saturation", "peakFlow", "breathless", "cough", "temperature"],
    rehab: ["pain", "stiffness", "exercise", "steps"],
    wellbeing: ["mood", "anxiety", "energy", "sleep"],
  };
  const lang = () => (TEXT[document.documentElement.lang] ? document.documentElement.lang : "ru");
  const t = () => TEXT[lang()];
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
  const day = iso => String(iso).split("-").reverse().join(".");
  const num = v => new Intl.NumberFormat(lang() === "en" ? "en" : "ru", { maximumFractionDigits: 1 }).format(v);
  const unit = key => (t().m[key][1] ? " " + t().m[key][1] : "");

  let dialog, data = null, person = "", kind = "", mode = "patient", patient = "", epoch = 0, watch = null;

  async function api(path, method = "GET", body) {
    let r;
    try {
      r = await fetch("/api/diary" + path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch {
      throw Error(t().offline);
    }
    const value = await r.json().catch(() => ({ error: t().offline }));
    if (!r.ok) throw Object.assign(Error(value.error || t().offline), { status: r.status, code: value.code, field: value.field });
    return value;
  }

  // One small line per metric, drawn from the last 30 entries that have it.
  function chart(entries, key) {
    const points = entries.filter(e => Number.isFinite(e.values[key])).slice(0, 30).reverse();
    if (!points.length) return "";
    const values = points.map(e => e.values[key]), min = Math.min(...values), max = Math.max(...values);
    const x = i => (points.length === 1 ? 160 : 8 + (i * 304) / (points.length - 1));
    const y = v => (max === min ? 32 : 56 - ((v - min) * 48) / (max - min));
    const last = points[points.length - 1];
    return `<figure class="diary-chart"><figcaption><span>${esc(t().m[key][0])}</span><strong>${num(last.values[key])}<small>${esc(unit(key))}</small></strong></figcaption>
      <svg viewBox="0 0 320 64" role="img" aria-label="${esc(t().m[key][0])}: ${points.map(p => `${day(p.date)} ${num(p.values[key])}`).join(", ")}">
      ${points.length > 1 ? `<polyline points="${points.map((p, i) => `${x(i)},${y(p.values[key])}`).join(" ")}"/>` : ""}
      ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.values[key])}" r="${i === points.length - 1 ? 5 : 3}"><title>${day(p.date)}: ${num(p.values[key])}</title></circle>`).join("")}</svg>
      <p class="diary-axis"><span>${day(points[0].date)}</span><span>${points.length > 1 ? `${num(min)} – ${num(max)}` : ""}</span><span>${day(last.date)}</span></p></figure>`;
  }
  const charts = (entries, k) => METRICS[k].map(key => chart(entries, key)).join("");
  function rows(entries, canDelete) {
    return entries.slice(0, 60).map(e => `<li><div><strong>${day(e.date)}</strong>
      <p>${METRICS[e.kind].filter(k => Number.isFinite(e.values[k])).map(k => `${esc(t().m[k][0])}: ${num(e.values[k])}${esc(unit(k))}`).join(" · ")}</p>
      ${e.note ? `<p class="diary-note">${esc(e.note)}</p>` : ""}</div>${canDelete ? `<button type="button" class="text-button" data-diary-delete="${esc(e.id)}">${t().remove}</button>` : ""}</li>`).join("");
  }

  function patientMarkup() {
    const c = t();
    const mine = data.entries.filter(e => (e.familyId || "") === person && e.kind === kind);
    const visits = data.visits.filter(v => (v.familyId || "") === person);
    const drawn = charts(mine, kind);
    return `<p class="diary-lead">${c.lead}</p>
      <label class="af"><span>${c.person}</span><select class="input" data-diary-person><option value="">${c.me}</option>${data.members.map(m => `<option value="${esc(m.id)}" ${m.id === person ? "selected" : ""}>${esc(m.name)} · ${m.relationship === "child" ? c.child : c.relative}</option>`).join("")}</select></label>
      <button type="button" class="text-button" data-diary-family>${c.addPerson}</button>
      <label class="af"><span>${c.section}</span><select class="input" data-diary-kind>${Object.keys(METRICS).map(k => `<option value="${k}" ${k === kind ? "selected" : ""}>${c.kinds[k]}</option>`).join("")}</select></label>
      <form data-diary-form novalidate>
        <label class="af"><span>${c.date}</span><input class="input" type="date" name="date" value="${today()}" max="${today()}" required></label>
        <div class="diary-grid">${METRICS[kind].map(k => `<label class="af"><span>${esc(c.m[k][0])}${c.m[k][1] ? ` <em>${esc(c.m[k][1])}</em>` : ""}</span><input class="input" name="${k}" inputmode="decimal" autocomplete="off" maxlength="6"></label>`).join("")}</div>
        <label class="af"><span>${c.note} <em>${c.optional}</em></span><textarea class="input" name="note" maxlength="500" rows="2" placeholder="${esc(c.noteHint)}"></textarea></label>
        <button type="submit" class="button full">${c.save}</button>
        <p class="diary-msg" data-diary-msg role="status"></p>
      </form>
      ${drawn ? `<h3>${c.charts}</h3>${drawn}` : ""}
      <h3>${c.history}</h3><p class="diary-msg" data-diary-list-msg role="status"></p>${mine.length ? `<ul class="diary-list">${rows(mine, true)}</ul>` : `<p class="diary-lead">${c.empty}</p>`}
      <h3>${c.share}</h3><p class="diary-lead">${c.shareLead.replace("{k}", c.kinds[kind])}</p><p class="diary-msg" data-diary-share-msg role="status"></p>
      ${visits.length ? visits.map(v => `<label class="diary-share"><input type="checkbox" data-diary-share="${esc(v.id)}" ${v.kinds.includes(kind) ? "checked" : ""}><span><strong>${esc(v.clinicName)}</strong><small>${esc(v.name)} · ${day(v.date)}</small>${v.kinds.length ? `<small>${c.openNow}: ${v.kinds.map(k => c.kinds[k]).join(", ")}</small>` : ""}</span></label>`).join("") : `<p class="diary-lead">${c.noVisits}</p>`}`;
  }

  function doctorMarkup() {
    const c = t();
    if (patient) {
      return `<button type="button" class="text-button" data-diary-back>${c.back}</button><h3>${esc(data.name)}</h3>${Object.keys(METRICS).map(k => {
        const list = data.entries.filter(e => e.kind === k);
        return list.length ? `<h3>${c.kinds[k]}</h3>${charts(list, k)}<ul class="diary-list">${rows(list, false)}</ul>` : "";
      }).join("") || `<p class="diary-lead">${c.empty}</p>`}`;
    }
    return `<p class="diary-lead">${c.doctorLead}</p>${data.patients.map(p => `<button type="button" class="button secondary full" data-diary-patient="${esc(p.appointmentId)}">${esc(p.name)}${p.personName ? ` (${esc(p.personName)})` : ""} · ${esc(p.clinicName)} · ${day(p.date)}</button>`).join("") || `<p class="diary-lead">${c.nobody}</p>`}`;
  }

  // The section this person wrote in last; a child without entries starts with the children's one.
  const usualKind = () => data.entries.find(e => (e.familyId || "") === person)?.kind
    || (data.members.find(m => m.id === person)?.relationship === "child" ? "pediatrics" : "therapy");
  const body = () => dialog.querySelector("[data-diary-body]");
  // Each part of the page has its own status line, so the answer shows where the person tapped.
  const message = (text, at = "form") => { const el = dialog?.querySelector(at === "form" ? "[data-diary-msg]" : `[data-diary-${at}-msg]`); if (el) el.textContent = text; };

  async function load(note = "", at = "form") {
    if (!dialog?.open) return;
    const n = ++epoch;
    if (!data) body().innerHTML = `<p role="status">${t().loading}</p>`;
    try {
      const next = mode === "doctor" ? await api(patient ? "/doctor/" + encodeURIComponent(patient) : "/doctor") : await api("");
      if (n !== epoch || !dialog.open) return;
      data = next;
      if (mode === "patient" && person && !data.members.some(m => m.id === person)) { person = ""; kind = ""; }
      if (mode === "patient" && !kind) kind = usualKind();
      paint(note, at);
    } catch (e) {
      if (n !== epoch || !dialog.open) return;
      data = null;
      body().innerHTML = e.status === 401
        ? `<p>${t().login}</p><button type="button" class="button full" data-diary-login>${t().signIn}</button>`
        : `<p role="alert">${esc(e.message)}</p>${patient ? `<button type="button" class="text-button" data-diary-back>${t().back}</button>` : ""}`;
    }
  }
  function paint(note = "", at = "form") {
    const top = dialog.scrollTop;
    body().innerHTML = mode === "doctor" ? doctorMarkup() : patientMarkup();
    dialog.scrollTop = top;
    message(note, at);
  }

  async function saveEntry(form) {
    const c = t(), values = {};
    for (const key of METRICS[kind]) {
      const raw = form.elements[key].value.trim().replace(",", ".");
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) { message(`${c.bad} ${c.m[key][0]}`); form.elements[key].focus(); return; }
      values[key] = value;
    }
    const note = form.elements.note.value.trim();
    if (!Object.keys(values).length && !note) { message(c.need); return; }
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try {
      await api("/entries", "POST", { familyId: person || null, kind, date: form.elements.date.value, values, note });
      await load(c.saved);
    } catch (e) {
      if (e.code === "value" && c.m[e.field]) message(`${c.bad} ${c.m[e.field][0]}`);
      else message(e.code === "date" ? c.badDate : e.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  function build() {
    dialog = document.createElement("dialog");
    dialog.id = "diary-dialog";
    dialog.className = "account-dialog clinical-dialog diary-dialog";
    dialog.setAttribute("aria-labelledby", "diary-heading");
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      epoch++; clearInterval(watch); data = null; patient = ""; dialog.replaceChildren();
      document.body.classList.remove("section-menu-open");
    });
    dialog.addEventListener("click", e => {
      const at = name => e.target.closest(`[${name}]`);
      if (at("data-diary-close")) return dialog.close();
      if (at("data-diary-login")) { dialog.close(); return window.DentalAccount?.open(); }
      if (at("data-diary-family")) { dialog.close(); return window.DentalCare?.open(); }
      if (at("data-diary-patient")) { patient = at("data-diary-patient").dataset.diaryPatient; data = null; return load(); }
      if (at("data-diary-back")) { patient = ""; data = null; return load(); }
      const remove = at("data-diary-delete");
      if (remove && confirm(t().removeAsk)) api("/entries/" + encodeURIComponent(remove.dataset.diaryDelete), "DELETE").then(() => load()).catch(err => message(err.message, "list"));
    });
    dialog.addEventListener("change", e => {
      const who = e.target.closest("[data-diary-person]");
      if (who) {
        person = who.value;
        kind = usualKind();
        return paint();
      }
      const section = e.target.closest("[data-diary-kind]");
      if (section) { kind = section.value; return paint(); }
      const share = e.target.closest("[data-diary-share]");
      if (share) {
        const allow = share.checked;
        share.disabled = true;
        api("/share/" + encodeURIComponent(share.dataset.diaryShare), "PUT", { allow, familyId: person || null, kind })
          .then(() => load(allow ? t().shared : t().unshared, "share"))
          .catch(err => { share.checked = !allow; share.disabled = false; message(err.message, "share"); });
      }
    });
    dialog.addEventListener("submit", e => {
      e.preventDefault();
      saveEntry(e.target);
    });
  }

  function open(as = "patient") {
    if (!dialog) build();
    kind = "";
    if (dialog.open) dialog.close();
    mode = as; patient = ""; data = null;
    dialog.innerHTML = `<button type="button" class="control account-close" data-diary-close aria-label="${t().close}">×</button><h2 id="diary-heading" tabindex="-1">${mode === "doctor" ? t().doctorTitle : t().title}</h2><div data-diary-body></div>`;
    dialog.showModal();
    dialog.querySelector("#diary-heading").focus();
    document.body.classList.add("section-menu-open");
    // A doctor's open page must empty itself once the patient closes access.
    if (mode === "doctor") watch = setInterval(() => load(), 30000);
    load();
  }

  document.addEventListener("click", e => {
    if (e.target.closest("[data-diary-open]")) open();
    const doctor = e.target.closest("[data-diary-doctor]");
    if (doctor) { doctor.closest("dialog")?.close(); open("doctor"); }
  });
  document.addEventListener("dental-account-logout", () => dialog?.open && dialog.close());
  window.CarevigateDiary = { open };
})();
