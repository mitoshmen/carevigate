// Health readings diary. The patient records numbers for themselves or a family
// profile; a doctor sees them only while the patient keeps the visit switched on.
// It records and draws what was entered: no norms, no colours of "good" or "bad".
(() => {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const TEXT = {
    ru: {
      title: "Дневник показателей", lead: "Записывайте, как вы себя чувствуете, и покажите врачу на приёме. Дневник только хранит цифры и не ставит диагноз. Если стало плохо, звоните 103.",
      person: "Чей дневник", me: "Мой", child: "ребёнок", relative: "близкий", addPerson: "Добавить ребёнка или близкого",
      kinds: { therapy: "Терапевт", oncology: "Онколог", pediatrics: "Педиатр" },
      date: "Дата", note: "Заметка", noteHint: "Что беспокоило, что изменилось", optional: "можно не всё", save: "Записать", saved: "Записано.",
      need: "Впишите хотя бы одно число или заметку.", bad: "Проверьте число:", badDate: "Дата не может быть в будущем.", charts: "Как менялось", history: "Записи", empty: "Записей пока нет. Заполните поля выше и нажмите «Записать».",
      remove: "Удалить", removeAsk: "Удалить эту запись?", share: "Показать врачу", shareLead: "Включите для визита, и подтверждённый врач этой клиники увидит дневник выбранного человека целиком. Выключить можно в любой момент.",
      noVisits: "Нет визитов для этого человека. Сначала отправьте заявку на приём.", shared: "Врач видит дневник.", unshared: "Доступ врача закрыт.",
      login: "Войдите в аккаунт, чтобы вести дневник.", signIn: "Войти", loading: "Загружаем…", close: "Закрыть", offline: "Нет связи. Попробуйте ещё раз.",
      doctorTitle: "Дневники пациентов", doctorLead: "Здесь только те, кто сам открыл вам дневник. Цифры записаны пациентом и не проверены.", nobody: "Пока никто не открыл вам дневник.", back: "К списку",
      m: { systolic: ["Давление верхнее", "мм рт. ст."], diastolic: ["Давление нижнее", "мм рт. ст."], pulse: ["Пульс", "уд/мин"], weight: ["Вес", "кг"], sugar: ["Сахар", "ммоль/л"],
        pain: ["Боль, 0–10", ""], weakness: ["Слабость, 0–10", ""], nausea: ["Тошнота, 0–10", ""], temperature: ["Температура", "°C"], height: ["Рост", "см"], sleep: ["Сон", "ч"] },
    },
    kk: {
      title: "Көрсеткіштер күнделігі", lead: "Өзіңізді қалай сезінетініңізді жазып, қабылдауда дәрігерге көрсетіңіз. Күнделік тек сандарды сақтайды, диагноз қоймайды. Жағдайыңыз нашарласа, 103-ке қоңырау шалыңыз.",
      person: "Кімнің күнделігі", me: "Менікі", child: "бала", relative: "жақын адам", addPerson: "Бала немесе жақын адам қосу",
      kinds: { therapy: "Терапевт", oncology: "Онколог", pediatrics: "Педиатр" },
      date: "Күні", note: "Жазба", noteHint: "Не мазалады, не өзгерді", optional: "бәрін толтыру міндетті емес", save: "Жазу", saved: "Жазылды.",
      need: "Кемінде бір сан немесе жазба енгізіңіз.", bad: "Санды тексеріңіз:", badDate: "Күні болашақта болмауы керек.", charts: "Қалай өзгерді", history: "Жазбалар", empty: "Әзірге жазба жоқ. Жоғарыдағы өрістерді толтырып, «Жазу» түймесін басыңыз.",
      remove: "Жою", removeAsk: "Бұл жазбаны жою керек пе?", share: "Дәрігерге көрсету", shareLead: "Визит үшін қоссаңыз, осы клиниканың расталған дәрігері таңдалған адамның күнделігін толық көреді. Кез келген уақытта өшіруге болады.",
      noVisits: "Бұл адамға визит жоқ. Алдымен қабылдауға өтінім жіберіңіз.", shared: "Дәрігер күнделікті көреді.", unshared: "Дәрігердің рұқсаты жабылды.",
      login: "Күнделік жүргізу үшін аккаунтқа кіріңіз.", signIn: "Кіру", loading: "Жүктелуде…", close: "Жабу", offline: "Байланыс жоқ. Қайталап көріңіз.",
      doctorTitle: "Пациенттердің күнделіктері", doctorLead: "Мұнда күнделігін өзі ашқандар ғана. Сандарды пациент жазған, тексерілмеген.", nobody: "Әзірге ешкім күнделігін ашпаған.", back: "Тізімге",
      m: { systolic: ["Жоғарғы қысым", "мм с.б."], diastolic: ["Төменгі қысым", "мм с.б."], pulse: ["Пульс", "соққы/мин"], weight: ["Салмақ", "кг"], sugar: ["Қант", "ммоль/л"],
        pain: ["Ауырсыну, 0–10", ""], weakness: ["Әлсіздік, 0–10", ""], nausea: ["Жүрек айну, 0–10", ""], temperature: ["Дене қызуы", "°C"], height: ["Бойы", "см"], sleep: ["Ұйқы", "сағ"] },
    },
    en: {
      title: "Health readings diary", lead: "Write down how you feel and show your doctor at the visit. The diary only keeps numbers and does not diagnose. If you feel unwell, call 103.",
      person: "Whose diary", me: "Mine", child: "child", relative: "relative", addPerson: "Add a child or relative",
      kinds: { therapy: "GP", oncology: "Oncology", pediatrics: "Children" },
      date: "Date", note: "Note", noteHint: "What bothered you, what changed", optional: "fill in what you have", save: "Save entry", saved: "Saved.",
      need: "Enter at least one number or a note.", bad: "Check this number:", badDate: "The date cannot be in the future.", charts: "How it changed", history: "Entries", empty: "No entries yet. Fill in the fields above and press “Save entry”.",
      remove: "Delete", removeAsk: "Delete this entry?", share: "Show to a doctor", shareLead: "Switch a visit on and a verified doctor of that clinic sees this person's whole diary. You can switch it off at any time.",
      noVisits: "No visits for this person. Send a visit request first.", shared: "The doctor can see the diary.", unshared: "The doctor's access is closed.",
      login: "Sign in to keep a diary.", signIn: "Sign in", loading: "Loading…", close: "Close", offline: "No connection. Try again.",
      doctorTitle: "Patient diaries", doctorLead: "Only patients who opened their diary to you. The numbers were entered by the patient and are not verified.", nobody: "Nobody has opened a diary to you yet.", back: "Back to the list",
      m: { systolic: ["Upper pressure", "mmHg"], diastolic: ["Lower pressure", "mmHg"], pulse: ["Pulse", "bpm"], weight: ["Weight", "kg"], sugar: ["Blood sugar", "mmol/L"],
        pain: ["Pain, 0–10", ""], weakness: ["Weakness, 0–10", ""], nausea: ["Nausea, 0–10", ""], temperature: ["Temperature", "°C"], height: ["Height", "cm"], sleep: ["Sleep", "h"] },
    },
  };
  const METRICS = {
    therapy: ["systolic", "diastolic", "pulse", "weight", "sugar"],
    oncology: ["pain", "weakness", "nausea", "temperature", "weight"],
    pediatrics: ["temperature", "weight", "height", "sleep"],
  };
  const lang = () => (TEXT[document.documentElement.lang] ? document.documentElement.lang : "ru");
  const t = () => TEXT[lang()];
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
  const day = iso => String(iso).split("-").reverse().join(".");
  const num = v => new Intl.NumberFormat(lang() === "en" ? "en" : "ru", { maximumFractionDigits: 1 }).format(v);
  const unit = key => (t().m[key][1] ? " " + t().m[key][1] : "");

  let dialog, data = null, person = "", kind = "therapy", mode = "patient", patient = "", epoch = 0, watch = null;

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
      <div class="auth-tabs diary-tabs" role="tablist">${Object.keys(METRICS).map(k => `<button type="button" role="tab" data-diary-kind="${k}" aria-selected="${k === kind}">${c.kinds[k]}</button>`).join("")}</div>
      <form data-diary-form novalidate>
        <label class="af"><span>${c.date}</span><input class="input" type="date" name="date" value="${today()}" max="${today()}" required></label>
        <div class="diary-grid">${METRICS[kind].map(k => `<label class="af"><span>${esc(c.m[k][0])}${c.m[k][1] ? ` <em>${esc(c.m[k][1])}</em>` : ""}</span><input class="input" name="${k}" inputmode="decimal" autocomplete="off" maxlength="6"></label>`).join("")}</div>
        <label class="af"><span>${c.note} <em>${c.optional}</em></span><textarea class="input" name="note" maxlength="500" rows="2" placeholder="${esc(c.noteHint)}"></textarea></label>
        <button type="submit" class="button full">${c.save}</button>
        <p class="diary-msg" data-diary-msg role="status"></p>
      </form>
      ${drawn ? `<h3>${c.charts}</h3>${drawn}` : ""}
      <h3>${c.history}</h3><p class="diary-msg" data-diary-list-msg role="status"></p>${mine.length ? `<ul class="diary-list">${rows(mine, true)}</ul>` : `<p class="diary-lead">${c.empty}</p>`}
      <h3>${c.share}</h3><p class="diary-lead">${c.shareLead}</p><p class="diary-msg" data-diary-share-msg role="status"></p>
      ${visits.length ? visits.map(v => `<label class="diary-share"><input type="checkbox" data-diary-share="${esc(v.id)}" ${v.shared ? "checked" : ""}><span><strong>${esc(v.clinicName)}</strong><small>${esc(v.name)} · ${day(v.date)}</small></span></label>`).join("") : `<p class="diary-lead">${c.noVisits}</p>`}`;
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
      if (mode === "patient" && person && !data.members.some(m => m.id === person)) person = "";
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
      if (at("data-diary-kind")) { kind = at("data-diary-kind").dataset.diaryKind; return paint(); }
      if (at("data-diary-patient")) { patient = at("data-diary-patient").dataset.diaryPatient; data = null; return load(); }
      if (at("data-diary-back")) { patient = ""; data = null; return load(); }
      const remove = at("data-diary-delete");
      if (remove && confirm(t().removeAsk)) api("/entries/" + encodeURIComponent(remove.dataset.diaryDelete), "DELETE").then(() => load()).catch(err => message(err.message, "list"));
    });
    dialog.addEventListener("change", e => {
      const who = e.target.closest("[data-diary-person]");
      if (who) {
        person = who.value;
        if (data.members.find(m => m.id === person)?.relationship === "child") kind = "pediatrics";
        return paint();
      }
      const share = e.target.closest("[data-diary-share]");
      if (share) {
        const allow = share.checked;
        share.disabled = true;
        api("/share/" + encodeURIComponent(share.dataset.diaryShare), "PUT", { allow, familyId: person || null })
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
