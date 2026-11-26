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
  const tr = (ru, en, kk) =>
    ({ ru, en, kk })[window.DentalDemo?.getState().lang || "ru"] || ru;
  const names = () => ({
    documents: tr("Документы собраны", "Documents are ready", "Құжаттар дайын"),
    referral: tr(
      "Требования к направлению уточнены",
      "Referral requirements checked",
      "Жолдама талаптары нақтыланды"
    ),
    medications: tr(
      "Список лекарств и аллергий готов",
      "Medication and allergy list ready",
      "Дәрілер мен аллергиялар тізімі дайын"
    ),
    questions: tr(
      "Вопросы врачу записаны",
      "Questions for the clinician prepared",
      "Дәрігерге сұрақтар дайын"
    ),
    arrival: tr(
      "Адрес и время проверены",
      "Address and time checked",
      "Мекенжай мен уақыт тексерілді"
    ),
  });
  const statusName = s =>
    ({
      requested: tr(
        "Заявка — ждём подтверждения",
        "Request awaiting confirmation",
        "Өтініш — растауды күтеміз"
      ),
      confirmed: tr(
        "Приём подтверждён",
        "Appointment confirmed",
        "Қабылдау расталды"
      ),
      cancelled: tr("Отменено", "Cancelled", "Бас тартылды"),
      completed: tr(
        "Приём отмечен завершённым",
        "Visit marked completed",
        "Қабылдау аяқталған деп белгіленді"
      ),
    })[s] || s;
  let accountEpoch = 0;
  const drafts = new Map();
  async function api(url, options = {}) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error(
        tr(
          "Откройте сайт и войдите, чтобы увидеть свои записи.",
          "Open the website and sign in to see your visits.",
          "Жазбаларыңызды көру үшін сайтқа кіріңіз."
        )
      );
    const r = await fetch(url, {
      cache: "no-store",
      ...options,
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    let d;
    try {
      d = await r.json();
    } catch {
      throw Error(
        tr(
          "Не удалось связаться с сервером. Повторите позже.",
          "Cannot reach the server. Try again later.",
          "Серверге қосылу мүмкін болмады. Кейін қайталаңыз."
        )
      );
    }
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  function note(host, message) {
    const el = host.querySelector("[data-eq-visit-status]");
    if (el) el.textContent = message;
  }
  function format(a) {
    const n = window.EmQadamModel.visitMoment(a);
    if (!Number.isFinite(n))
      return tr(
        "Время уточняется",
        "Time to be confirmed",
        "Уақыт нақтылануда"
      );
    return (
      new Intl.DateTimeFormat(
        { ru: "ru-RU", en: "en-GB", kk: "kk-KZ" }[
          window.DentalDemo?.getState().lang || "ru"
        ],
        {
          timeZone: "Asia/Almaty",
          day: "numeric",
          month: "long",
          hour: "2-digit",
          minute: "2-digit",
        }
      ).format(new Date(n)) + " · UTC+5"
    );
  }
  function when(a) {
    if (a.status !== "confirmed")
      return tr(
        "Желаемые дата и время — до подтверждения это не запись.",
        "Requested time: it is not booked until confirmed.",
        "Бұл қалаған уақыт: расталғанға дейін қабылдау бекітілмеген."
      );
    const mins = Math.ceil(
      (window.EmQadamModel.visitMoment(a) - Date.now()) / 60000
    );
    if (mins < 0)
      return tr(
        "Время уже наступило. Уточните статус у регистратуры.",
        "The appointment time has arrived. Check with reception.",
        "Қабылдау уақыты келді. Тіркеу бөлімінен нақтылаңыз."
      );
    if (mins < 60)
      return tr(
        `До приёма около ${mins} мин`,
        `About ${mins} min until your visit`,
        `Қабылдауға шамамен ${mins} мин`
      );
    if (mins < 1440)
      return tr(
        `До приёма около ${Math.floor(mins / 60)} ч ${mins % 60} мин`,
        `About ${Math.floor(mins / 60)} h ${mins % 60} min until your visit`,
        `Қабылдауға шамамен ${Math.floor(mins / 60)} сағ ${mins % 60} мин`
      );
    return tr(
      "Приём впереди — подготовьтесь без спешки.",
      "Your appointment is ahead — prepare at your own pace.",
      "Қабылдауға асықпай дайындалыңыз."
    );
  }
  async function mount(parent) {
    const host = document.createElement("section");
    host.className = "eq-companion panel";
    host.dataset.eqCompanion = "";
    host.innerHTML = `<h2>${tr("Мой ближайший шаг", "My next step", "Менің келесі қадамым")}</h2><p role="status">${tr("Проверяем записи…", "Checking appointments…", "Жазбалар тексерілуде…")}</p>`;
    parent.prepend(host);
    const epoch = accountEpoch;
    try {
      const [{ appointments }, { notes }, { hospitals }] = await Promise.all([
        api("/api/booking/appointments"),
        api("/api/hospitals/visits/notes"),
        api("/api/hospitals"),
      ]);
      if (!host.isConnected || epoch !== accountEpoch) return;
      if (
        !Array.isArray(appointments) ||
        !Array.isArray(notes) ||
        !Array.isArray(hospitals)
      )
        throw Error(
          tr(
            "Не удалось загрузить записи.",
            "Could not load appointments.",
            "Жазбалар жүктелмеді."
          )
        );
      const current =
        window.EmQadamModel.nextVisit(appointments) ||
        appointments.find(a => a.status === "completed") ||
        appointments[0];
      if (!current) {
        host.innerHTML = `<h2>${tr("Начните с записи", "Start with an appointment", "Қабылдауға жазылудан бастаңыз")}</h2><p>${tr("Здесь появятся подтверждённый визит, подготовка и нужные действия.", "Your visit, preparation and next actions will appear here.", "Мұнда қабылдау, дайындық және келесі әрекеттер пайда болады.")}</p><button class="button" data-eq-action="book">${tr("Выбрать клинику", "Choose a clinic", "Клиниканы таңдау")}</button>`;
        return;
      }
      let selected = current.id;
      function draw() {
        const a = appointments.find(a => a.id === selected),
          saved = notes.find(n => n.appointmentId === a.id) || {},
          active = ["requested", "confirmed"].includes(a.status),
          h = hospitals.find(h => h.id === a.clinicId),
          n = names(),
          draft = drafts.get(a.id),
          checks = draft?.checklist || saved.checklist || [];
        host.innerHTML = `<div class="eq-companion-head"><div><span class="eyebrow">${tr("Мой ближайший шаг", "My next step", "Менің келесі қадамым")}</span><h2>${esc(a.clinicName)}</h2></div><span class="eq-visit-state ${esc(a.status)}">${esc(statusName(a.status))}</span></div><label class="eq-visit-picker">${tr("Выбранный визит", "Selected visit", "Таңдалған қабылдау")}<select class="input" data-eq-select-visit>${appointments.map(x => `<option value="${esc(x.id)}" ${x.id === a.id ? "selected" : ""}>${esc(x.clinicName)} · ${esc(format(x))} · ${esc(statusName(x.status))}</option>`).join("")}</select></label><div class="eq-companion-grid"><section><p class="eq-visit-time">${esc(format(a))}</p>${active ? `<p class="eq-visit-countdown">${esc(when(a))}</p>` : ""}${a.clinicAddress ? `<p>${esc(a.clinicAddress)}</p>` : ""}<div class="eq-actions"><button class="button" data-eq-action="book">${tr("Мои записи · перенос", "My visits · reschedule", "Қабылдауларым · ауыстыру")}</button>${h?.mapPublished ? `<button class="button secondary" data-eq-visit-map="${esc(a.clinicId)}">${tr("Маршрут до кабинета", "Directions to the room", "Кабинетке бағыт")}</button>` : ""}${h?.queueEnabled && a.status === "confirmed" && a.confirmedDate === new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) ? `<button class="button secondary" data-eq-visit-queue>${tr("Мой талон · отметка прибытия", "My ticket · arrival check-in", "Талоным · келгенімді белгілеу")}</button>` : ""}${a.clinicPhone ? `<a class="button secondary" href="tel:${esc(String(a.clinicPhone).replace(/[^+0-9]/g, ""))}">${tr("Позвонить", "Call", "Қоңырау шалу")}</a>` : ""}<button class="button secondary" data-eq-visit-export>${tr("Сохранить карточку", "Save visit card", "Қабылдау картасын сақтау")}</button></div><p class="small">${tr("Перенос подтверждается клиникой. Медицинские указания и необходимые документы уточните у сотрудника.", "The clinic confirms reschedules. Ask staff about medical instructions and required documents.", "Уақытты ауыстыруды клиника растайды. Медициналық нұсқаулар мен құжаттарды қызметкерден нақтылаңыз.")}</p></section><section class="eq-preparation"><h3>${tr("Готовность к визиту", "Visit preparation", "Қабылдауға дайындық")}</h3>${
          active
            ? `<form data-eq-preparation><p class="small">${tr("Ваш личный список; отметки не означают, что больница проверила документы.", "Your own checklist; marks do not mean hospital document verification.", "Бұл жеке тізім; белгілер аурухананың құжаттарды тексергенін білдірмейді.")}</p><progress max="5" value="${checks.length}" aria-label="${tr("Готовность", "Preparation", "Дайындық")}"></progress><p class="small" data-eq-progress>${checks.length} / 5</p><fieldset><legend class="sr-only">${tr("Чек-лист", "Checklist", "Дайындық тізімі")}</legend>${Object.entries(
                n
              )
                .map(
                  ([key, label]) =>
                    `<label class="eq-check-item"><input type="checkbox" name="${key}" ${checks.includes(key) ? "checked" : ""}><span>${esc(label)}</span></label>`
                )
                .join(
                  ""
                )}</fieldset><label class="eq-check-item"><input type="checkbox" name="consent" required ${draft?.consent ? "checked" : ""}><span class="small">${tr("Разрешаю сохранить эти отметки в моём аккаунте.", "I agree to save these marks in my account.", "Бұл белгілерді аккаунтымда сақтауға келісемін.")}</span></label><button class="button secondary" type="submit">${tr("Сохранить подготовку", "Save preparation", "Дайындықты сақтау")}</button><p class="small" data-eq-draft-status role="status">${draft ? tr("Есть несохранённые изменения.", "You have unsaved changes.", "Сақталмаған өзгерістер бар.") : saved.checklist ? tr("Загружены сохранённые отметки.", "Saved marks loaded.", "Сақталған белгілер жүктелді.") : tr("Отметки пока не сохранены.", "No marks saved yet.", "Белгілер әлі сақталмаған.")}</p></form>`
            : `<p>${tr("Чек-лист доступен для активной записи.", "The checklist is available for active appointments.", "Тізім белсенді жазба үшін қолжетімді.")}</p>`
        }</section></div>${a.status === "completed" ? feedbackForm(saved) : ""}<p class="eq-status" role="status" data-eq-visit-status></p>`;
        host.querySelector("[data-eq-select-visit]").onchange = e => {
          selected = e.target.value;
          draw();
        };
        const prep = host.querySelector("[data-eq-preparation]");
        if (prep) {
          prep.oninput = () => {
            drafts.set(a.id, {
              checklist: window.EmQadamModel.preparationItems.filter(
                id => prep.elements[id].checked
              ),
              consent: prep.elements.consent.checked,
            });
            const total = window.EmQadamModel.preparationItems.filter(
              id => prep.elements[id].checked
            ).length;
            prep.querySelector("progress").value = total;
            prep.querySelector("[data-eq-progress]").textContent =
              total + " / 5";
            prep.querySelector("[data-eq-draft-status]").textContent = tr(
              "Есть несохранённые изменения.",
              "You have unsaved changes.",
              "Сақталмаған өзгерістер бар."
            );
          };
          prep.onsubmit = async e => {
            e.preventDefault();
            if (!prep.reportValidity()) return;
            const checklist = window.EmQadamModel.preparationItems.filter(
                id => prep.elements[id].checked
              ),
              button = prep.querySelector("button");
            prep
              .querySelectorAll("input,button")
              .forEach(el => (el.disabled = true));
            try {
              await api(
                "/api/hospitals/visits/" +
                  encodeURIComponent(a.id) +
                  "/preparation",
                {
                  method: "PUT",
                  body: JSON.stringify({ checklist, consent: true }),
                }
              );
              if (epoch !== accountEpoch || !host.isConnected) return;
              drafts.delete(a.id);
              Object.assign(saved, { appointmentId: a.id, checklist });
              if (!notes.includes(saved)) notes.push(saved);
              prep.querySelector("[data-eq-draft-status]").textContent = tr(
                "Подготовка сохранена в аккаунте.",
                "Preparation saved to your account.",
                "Дайындық аккаунтта сақталды."
              );
              note(host, "");
            } catch (e) {
              note(host, e.message);
            } finally {
              prep
                .querySelectorAll("input,button")
                .forEach(el => (el.disabled = false));
            }
          };
        }
        host
          .querySelector("[data-eq-visit-map]")
          ?.addEventListener("click", () =>
            window.EmQadam.openRoute(a.clinicId)
          );
        host
          .querySelector("[data-eq-visit-queue]")
          ?.addEventListener("click", () => window.EmQadam.open("queue"));
        host.querySelector("[data-eq-visit-export]").onclick = () => {
          const text = [
            "Carevigate",
            a.clinicName,
            format(a),
            statusName(a.status),
            a.clinicAddress || "",
            tr("Подготовка", "Preparation", "Дайындық"),
            ...Object.entries(n).map(
              ([k, v]) =>
                ((saved.checklist || []).includes(k) ? "✓ " : "□ ") + v
            ),
            tr(
              "Отметки личные. Требования уточняйте у клиники.",
              "Personal marks only. Confirm requirements with the clinic.",
              "Белгілер жеке. Талаптарды клиникадан нақтылаңыз."
            ),
          ].join("\n");
          const url = URL.createObjectURL(
              new Blob([text], { type: "text/plain;charset=utf-8" })
            ),
            link = document.createElement("a");
          link.href = url;
          link.download = "Carevigate-visit.txt";
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        const feedback = host.querySelector("[data-eq-feedback]");
        if (feedback)
          feedback.onsubmit = async e => {
            e.preventDefault();
            if (!feedback.reportValidity()) return;
            const button = feedback.querySelector("button[type=submit]");
            button.disabled = true;
            try {
              const body = {
                rating: Number(feedback.elements.rating.value),
                feedback: feedback.elements.feedback.value.trim(),
                consent: true,
              };
              await api(
                "/api/hospitals/visits/" +
                  encodeURIComponent(a.id) +
                  "/feedback",
                { method: "PUT", body: JSON.stringify(body) }
              );
              if (epoch !== accountEpoch || !host.isConnected) return;
              Object.assign(saved, { appointmentId: a.id, ...body });
              if (!notes.includes(saved)) notes.push(saved);
              note(
                host,
                tr(
                  "Спасибо! Оценка организации визита сохранена.",
                  "Thank you! Your visit experience feedback was saved.",
                  "Рақмет! Қабылдауды ұйымдастыру бағасы сақталды."
                )
              );
              drawFeedbackState();
            } catch (e) {
              note(host, e.message);
            } finally {
              button.disabled = false;
            }
          };
        function drawFeedbackState() {
          const remove = host.querySelector("[data-eq-feedback-remove]");
          if (remove) remove.hidden = !saved.rating;
        }
        host
          .querySelector("[data-eq-feedback-remove]")
          ?.addEventListener("click", async e => {
            e.target.disabled = true;
            try {
              await api(
                "/api/hospitals/visits/" +
                  encodeURIComponent(a.id) +
                  "/feedback",
                { method: "DELETE" }
              );
              if (epoch !== accountEpoch || !host.isConnected) return;
              saved.rating = null;
              saved.feedback = null;
              draw();
              note(
                host,
                tr("Отзыв удалён.", "Feedback deleted.", "Пікір жойылды.")
              );
            } catch (error) {
              note(host, error.message);
            } finally {
              if (e.target.isConnected) e.target.disabled = false;
            }
          });
      }
      draw();
    } catch (error) {
      if (host.isConnected && epoch === accountEpoch)
        host.innerHTML = `<h2>${tr("Ваши записи под рукой", "Your appointments at hand", "Қабылдауларыңыз қолжетімді")}</h2><p role="status">${esc(error.message)}</p><div class="eq-actions"><button class="button secondary" data-eq-action="login">${tr("Войти", "Sign in", "Кіру")}</button><button class="button secondary" data-eq-visit-retry>${tr("Обновить", "Refresh", "Жаңарту")}</button></div>`;
      host
        .querySelector("[data-eq-visit-retry]")
        ?.addEventListener("click", () => {
          host.remove();
          mount(parent);
        });
    }
  }
  function feedbackForm(saved) {
    return `<section class="eq-feedback"><h3>${tr("Как прошла организация визита?", "How was your visit organised?", "Қабылдау қалай ұйымдастырылды?")}</h3><p class="small">${tr("Оцените запись, ожидание и навигацию. Это не оценка лечения. Не указывайте диагнозы, имена и другие персональные данные. Отзыв увидит владелец платформы.", "Rate booking, waiting and directions, not treatment. Do not include diagnoses or personal data. Feedback is visible to the platform owner.", "Жазылу, күту және бағытты бағалаңыз, емді емес. Диагноз бен жеке деректерді жазбаңыз. Пікірді платформа иесі көреді.")}</p><form class="eq-form" data-eq-feedback><label>${tr("Оценка от 1 до 5", "Rating from 1 to 5", "1-ден 5-ке дейінгі баға")}<select class="input" name="rating" required><option value="">${tr("Выберите", "Choose", "Таңдаңыз")}</option>${[1, 2, 3, 4, 5].map(x => `<option value="${x}" ${saved.rating === x ? "selected" : ""}>${x} / 5</option>`).join("")}</select></label><label>${tr("Что улучшить — необязательно", "What could improve — optional", "Нені жақсарту керек — міндетті емес")}<textarea class="input" name="feedback" rows="3" maxlength="500">${esc(saved.feedback || "")}</textarea></label><label class="eq-check-item"><input name="consent" type="checkbox" required><span>${tr("Согласен сохранить отзыв для улучшения сервиса.", "I agree to save feedback to improve the service.", "Қызметті жақсарту үшін пікірді сақтауға келісемін.")}</span></label><div class="eq-actions"><button class="button secondary" type="submit">${tr("Отправить отзыв", "Send feedback", "Пікір жіберу")}</button><button class="button secondary" type="button" data-eq-feedback-remove ${saved.rating ? "" : "hidden"}>${tr("Удалить отзыв", "Delete feedback", "Пікірді жою")}</button></div></form></section>`;
  }
  document.addEventListener(
    "dental-account-logout",
    () => {
      accountEpoch++;
      drafts.clear();
      document
        .querySelectorAll("[data-eq-companion]")
        .forEach(h => h.replaceChildren());
    },
    true
  );
  document.addEventListener(
    "dental-account-profile",
    event => {
      if (event.detail?.authenticated) {
        accountEpoch++;
        drafts.clear();
      }
    },
    true
  );
  window.EmQadamVisit = Object.freeze({ mount });
})();
