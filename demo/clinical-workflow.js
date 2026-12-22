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
    mode = "patient",
    epoch = 0,
    view = null,
    accessTimer = null;
  async function api(path, method = "GET", body) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error("Откройте опубликованный сайт для работы с аккаунтом.");
    const r = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await r.json().catch(() => ({ error: "Сервис недоступен." }));
    if (!r.ok) throw Error(value.error || "Запрос не выполнен.");
    return value;
  }
  const label = (t, c) => `<label>${t}${c}</label>`,
    input = (n, v = "", type = "text") =>
      `<input class="input" name="${n}" type="${type}" value="${esc(v)}" required>`,
    area = (n, max, v = "") =>
      `<textarea class="input" name="${n}" maxlength="${max}" rows="5" required>${esc(v)}</textarea>`,
    check = (n, t) =>
      `<label class="check-row"><input name="${n}" type="checkbox" required>${t}</label>`,
    submit = t =>
      `<button type="submit" class="button">${t}</button><p role="status"></p>`;
  const statuses = {
    requested: "Ожидает согласования",
    confirmed: "Подтверждено",
    cancelled: "Отменено",
    completed: "Завершено",
    pending: "Ожидает решения",
    approved: "Перенос подтверждён",
    declined: "Перенос отклонён",
  };
  function moveDecision(r, owner) {
    return `<form data-clinical-form="decision" data-id="${esc(r.id)}" data-owner="${owner ? "yes" : "no"}"><h3>${esc(r.patientName || "Запрос переноса")} · ${esc(r.clinicName || "")}</h3><p>С ${esc(r.previousDate)} ${esc(r.previousTime)} → ${esc(r.date)} ${esc(r.time)} (Алматы)</p>${label("Решение", '<select class="input" name="decision"><option value="approved">Подтвердить перенос</option><option value="declined">Отклонить</option></select>')}${check("availabilityConfirmed", "Проверил запрос и согласовал решение с клиникой. До подтверждения остаётся прежнее время.")}${submit("Сохранить решение")}</form>`;
  }
  function plansMarkup(plans, messages, doctor = false) {
    return plans
      .map(
        p =>
          `<article class="clinical-card"><h3>${esc(p.title)}</h3><p class="small">Врач: ${esc(p.authorName)} · ${esc(new Date(p.createdAt).toLocaleString("ru-RU"))}</p>${p.status === "retracted" ? "<p>Врач снял этот план с публикации.</p>" : `<p class="clinical-text">${esc(p.body)}</p>`}<details><summary>Вопросы и ответы</summary>${
            messages
              .filter(m => m.planId === p.id)
              .map(
                m =>
                  `<p class="clinical-text"><strong>${m.authorRole === "doctor" ? "Врач клиники" : "Пациент / представитель"}:</strong> ${esc(m.body)}</p>`
              )
              .join("") || "<p>Сообщений пока нет.</p>"
          }${p.status === "published" ? `<form data-clinical-form="message" data-id="${esc(p.id)}">${label(doctor ? "Ответ пациенту" : "Вопрос по этому плану", area("body", 2000))}${submit("Отправить")}</form><p class="small">Это сообщение человеку, не ИИ-чат. Не используйте для экстренной помощи. При отзыве доступа клиники отправка сообщений прекращается.</p>` : ""}</details>${doctor && p.status === "published" && p.authorId === window.DentalAccount?.current()?.id ? `<button class="text-button" type="button" data-clinical-retract="${esc(p.id)}">Снять публикацию</button>` : ""}${!doctor ? `<button class="text-button" type="button" data-clinical-plan-delete="${esc(p.id)}">Удалить этот план и переписку</button>` : ""}</article>`
      )
      .join("");
  }
  function documentsMarkup(docs, patient = false) {
    return (
      docs
        .map(
          d =>
            `<article class="clinical-card"><strong>${esc(d.title)}</strong><p class="small">${esc(new Date(d.createdAt).toLocaleString("ru-RU"))}</p><button class="button secondary" type="button" data-clinical-image="${esc(d.id)}">Показать снимок</button><a class="button secondary" href="/api/clinical/documents/${encodeURIComponent(d.id)}/content" download="Dental-X-document.jpg">Скачать</a><div data-image-host="${esc(d.id)}"></div>${patient ? `<button class="text-button" type="button" data-clinical-document-delete="${esc(d.id)}">Удалить этот снимок</button>` : ""}</article>`
        )
        .join("") || "<p>Сохранённых снимков пока нет.</p>"
    );
  }
  function historyMarkup(d) {
    return `<p>История реальных заявок и материалов аккаунта. Данные не отправляются ИИ. Показаны последние 100 записей каждого вида.</p>${
      (d.appointments || [])
        .map(a => {
          const g = (d.grants || []).find(g => g.appointmentId === a.id),
            allowed = g && !g.revokedAt,
            requests = (d.reschedules || []).filter(
              r => r.appointmentId === a.id
            ),
            docs = (d.documents || []).filter(r => r.appointmentId === a.id),
            plans = (d.plans || []).filter(r => r.appointmentId === a.id),
            rec = (d.records || []).find(
              r => r.appointmentId === a.id
            )?.aftercare;
          return `<details class="clinical-card"><summary>${esc(a.clinicName)} · ${esc(a.name)} · ${statuses[a.status] || esc(a.status)}</summary><p>Текущее время: ${esc(a.confirmedDate || a.requestedDate)} ${esc(a.confirmedTime || a.requestedTime)} (Алматы)</p><p class="small">${a.status === "requested" ? "Это пожелание, не подтверждённый приём." : ""}</p><section><h3>Доступ клиники</h3><p>${allowed ? "Вы разрешили доступ подтверждённым врачам этой клиники." : "Медицинские материалы закрыты от врачей клиники."}</p>${allowed ? `<button class="button secondary" type="button" data-clinical-revoke="${esc(a.id)}">Отозвать доступ клиники</button>` : `<form data-clinical-form="grant" data-id="${esc(a.id)}">${check("consent", "Разрешаю подтверждённым администратором врачам этой клиники видеть данные этого визита, сохранённую анкету, снимки и планы, а также отвечать на вопросы. Для близкого имею полномочия/согласие.")}${submit("Разрешить доступ")}</form>`}<p class="small">Отзыв закрывает последующие запросы через сайт, но не отзывает уже просмотренные или скачанные врачом копии.</p></section><section><h3>Перенос приёма</h3>${requests.map(r => `<p>${esc(r.date)} ${esc(r.time)} — ${statuses[r.status] || esc(r.status)} ${r.status === "pending" ? `<button type="button" class="text-button" data-move-cancel="${esc(r.id)}">Отозвать запрос</button>` : ""}</p>`).join("")}${a.status === "confirmed" && !requests.some(r => r.status === "pending") ? `<form data-clinical-form="move" data-id="${esc(a.id)}"><div class="form-grid">${label("Желаемая дата", input("date", "", "date"))}${label("Время по Алматы", input("time", "", "time"))}</div>${check("consent", "Прошу перенести запись. До подтверждения клиникой остаётся прежнее время.")}${submit("Запросить перенос")}</form>` : ""}</section><section><h3>Планы и объяснения врача</h3>${plansMarkup(plans, d.messages || [])}${plans.length ? "" : "<p>План ещё не отправлен врачом.</p>"}</section><section><h3>Снимки и фотографии документов</h3>${documentsMarkup(docs, true)}<form data-clinical-form="document" data-id="${esc(a.id)}">${label("Название", input("title"))}${label("Фото / снимок", '<input class="input" type="file" name="image" accept="image/jpeg,image/png,image/webp" required>')}${check("consent", "Разрешаю хранить это изображение в аккаунте. Загрузил свой файл или имею разрешение представляемого человека. Доступ клиники определяется настройкой выше.")}${submit("Добавить снимок")}</form><p class="small">JPG, PNG, WebP до 12 МБ / 16 Мп. Создаётся JPEG-копия до 1600 px и 650 КБ; метаданные удаляются, надписи внутри снимка остаются. Уберите ФИО и лишние сведения. Сохраните исходник для клиники — сжатая копия не заменяет оригинал. До 20 файлов в аккаунте.</p></section>${rec ? `<section><h3>После визита</h3><p>Источник: ${esc(rec.clinician)}; внесено администратором.</p><p class="clinical-text">${esc(rec.recommendations)}</p><p class="clinical-text">${esc(rec.followUp || "")}</p></section>` : ""}${a.clinicPhone ? `<a class="button secondary" href="tel:${esc(a.clinicPhone.replace(/[^+\d]/g, ""))}">Связаться с клиникой</a>` : ""}</details>`;
        })
        .join("") ||
      "<p>История пока пуста. Сначала отправьте заявку в подключённую клинику.</p>"
    }`;
  }
  function staffMarkup(d) {
    return `<p>Доступ выдаётся после проверки администратором квалификации и связи с клиникой. Выбор роли врача в профиле сам по себе прав не даёт.</p>${(d.memberships || []).some(m => m.status === "verified") ? '<button class="button secondary" type="button" data-diary-doctor>Дневники пациентов</button>' : ""}${(d.memberships || []).map(m => `<article class="clinical-card"><strong>${esc(m.clinicName)}</strong><p>${{ pending: "На проверке", verified: "Подтверждено администратором", revoked: "Доступ отозван" }[m.status]}</p>${m.status === "verified" ? `<button class="button" type="button" data-clinic-patients="${esc(m.clinicId)}">Пациенты этой клиники</button>` : ""}</article>`).join("") || "<p>Подтверждённых клиник пока нет.</p>"}${d.clinics?.length ? `<details><summary>Заявка на подтверждение врача</summary><form data-clinical-form="apply">${label("Клиника", '<select class="input" name="clinicId">' + d.clinics.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("") + "</select>")}${label("Сведения для проверки квалификации и работы в клинике", area("qualification", 500))}<p class="small">Укажите специальность и ссылку/номер в открытом реестре, контакт клиники для проверки. Не отправляйте паспорт, ИИН или данные пациентов.</p>${check("consent", "Согласен на проверку этих сведений администратором и подтверждение связи с выбранной клиникой.")}${submit("Отправить на проверку")}</form></details>` : "<p>Клиники ещё не подключены владельцем.</p>"}`;
  }
  function caseMarkup(d) {
    return `<button class="text-button" type="button" data-clinical-home>← К моим клиникам</button><button class="button secondary" type="button" data-smile-staff="${esc(d.appointment.id)}">Карта, этапы лечения и уход</button><button class="button secondary" type="button" data-life-staff="${esc(d.appointment.id)}">План под жизнь пациента</button><h3>${esc(d.appointment.name)} · ${esc(d.appointment.clinicName)}</h3><p>Медицинские материалы доступны по согласию владельца аккаунта. Не передавайте их в ИИ или третьим лицам.</p>${(
      d.records || []
    )
      .filter(r => r.intake)
      .map(
        r =>
          `<details><summary>Анкета со слов пациента</summary><p class="clinical-text">Аллергии: ${esc(r.intake.allergies || "Не указано")}</p><p class="clinical-text">Лекарства: ${esc(r.intake.medications || "Не указано")}</p><p class="clinical-text">Жалобы: ${esc(r.intake.concerns || "Не указано")}</p></details>`
      )
      .join(
        ""
      )}${documentsMarkup(d.documents || [])}<form data-clinical-form="plan" data-id="${esc(d.appointment.id)}"><h3>Новое объяснение пациенту</h3>${label("Название", input("title"))}${label("Понятное объяснение и следующий шаг", area("body", 5000))}<p class="small">Публикуйте объяснение по этому реальному визиту. Не переносите учебные примеры из локальных случаев. После публикации текст не перезаписывается: при изменении снимите публикацию и отправьте новый план.</p>${submit("Отправить в аккаунт пациента")}</form>${plansMarkup(d.plans || [], d.messages || [], true)}`;
  }
  function ownerMarkup(d) {
    return `<p>Проверка ручная. До подтверждения проверьте квалификацию по официальным источникам и получите согласие подключённой клиники. Статус на сайте не является государственной аккредитацией.</p>${(d.applications || []).map(m => `<article class="clinical-card"><h3>${esc(m.doctorName || "Врач")} · ${esc(m.clinicName)}</h3><p class="clinical-text">${esc(m.qualification)}</p><p>${esc(m.status)}</p>${m.status !== "verified" ? `<form data-clinical-form="verify" data-id="${esc(m.id)}">${label("Проверенное имя врача", input("verifiedName", m.verifiedName || m.doctorName || ""))}${check("qualificationChecked", "Проверил квалификацию и имя врача по официальным данным.")}${check("clinicApproval", "Получил подтверждение от клиники о работе этого врача и разрешении доступа.")}${submit("Подтвердить связь")}</form>` : ""}<button class="text-button" type="button" data-staff-revoke="${esc(m.id)}">Отозвать связь с клиникой</button></article>`).join("") || "<p>Заявок от врачей пока нет.</p>"}<h3>Запросы переноса</h3>${(d.reschedules || []).map(r => moveDecision(r, true)).join("") || "<p>Запросов нет.</p>"}`;
  }
  async function render(message = "") {
    if (!dialog?.open) return;
    const n = ++epoch;
    clearInterval(accessTimer);
    dialog.querySelector("[data-clinical-body]").innerHTML =
      "<p>Загружаем…</p>";
    try {
      let data, html;
      if (mode === "owner") {
        data = await api("/api/owner/clinical");
        html = ownerMarkup(data);
      } else if (mode === "patient") {
        data = await api("/api/clinical/history");
        html = historyMarkup(data);
      } else if (view?.appointmentId) {
        data = await api("/api/clinical/appointments/" + view.appointmentId);
        html = caseMarkup(data);
      } else if (view?.clinicId) {
        data = await api("/api/clinical/clinic/" + view.clinicId);
        html =
          '<button class="text-button" type="button" data-clinical-home>← К моим клиникам</button><h3>Пациенты, разрешившие доступ</h3>' +
          (data.patients
            .map(
              a =>
                `<button class="button secondary" type="button" data-clinical-case="${esc(a.id)}">${esc(a.name)} · ${esc(a.confirmedDate || a.requestedDate)}</button>`
            )
            .join("") ||
            "<p>Пациенты ещё не предоставили согласие. Другие аккаунты недоступны.</p>") +
          "<h3>Запросы переноса</h3>" +
          data.reschedules.map(r => moveDecision(r, false)).join("");
      } else {
        data = await api("/api/clinical/me");
        html = staffMarkup(data);
      }
      if (n !== epoch || !dialog.open) return;
      dialog.querySelector("[data-clinical-body]").innerHTML = html;
      dialog.querySelector("[data-clinical-status]").textContent = message;
      bind(data);
      if (mode === "doctor" && view?.appointmentId) {
        const id = view.appointmentId;
        accessTimer = setInterval(async () => {
          try {
            await api("/api/clinical/appointments/" + id + "/access");
          } catch {
            if (n === epoch && dialog.open) {
              epoch++;
              clearInterval(accessTimer);
              dialog.querySelector("[data-clinical-body]").textContent =
                "Доступ отозван. Обновите список клиник.";
            }
          }
        }, 30000);
      }
    } catch (e) {
      if (n === epoch && dialog.open)
        dialog.querySelector("[data-clinical-body]").textContent = e.message;
    }
  }
  async function prepareImage(file) {
    if (
      !file ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error("Выберите JPG, PNG или WebP до 12 МБ.");
    const url = URL.createObjectURL(file),
      img = new Image();
    try {
      img.src = url;
      await img.decode();
      if (img.width * img.height > 16000000)
        throw Error("Изображение больше 16 Мп.");
      const c = document.createElement("canvas"),
        scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let result = c.toDataURL("image/jpeg", 0.85);
      if (result.length > 866000) result = c.toDataURL("image/jpeg", 0.6);
      if (result.length > 866000)
        throw Error("Копия больше 650 КБ. Уменьшите изображение.");
      return result;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function action(button, path, method = "POST", body = {}, question) {
    if (question && !confirm(question)) return;
    button.disabled = true;
    const n = epoch;
    try {
      await api(path, method, body);
      if (n === epoch && dialog.open) await render("Готово.");
    } catch (e) {
      if (n === epoch && dialog.open)
        dialog.querySelector("[data-clinical-status]").textContent = e.message;
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  function bind(data) {
    const host = dialog.querySelector("[data-clinical-body]");
    host.querySelectorAll("[data-clinical-form]").forEach(
      f =>
        (f.onsubmit = async e => {
          e.preventDefault();
          if (!f.reportValidity()) return;
          const p = Object.fromEntries(new FormData(f)),
            id = f.dataset.id,
            kind = f.dataset.clinicalForm,
            b = f.querySelector("[type=submit]");
          b.disabled = true;
          let path,
            method = "POST",
            body;
          const n = epoch;
          try {
            if (kind === "apply") {
              path = "/api/clinical/apply";
              body = { ...p, consent: p.consent === "on" };
            }
            if (kind === "verify") {
              path = "/api/owner/clinical/staff/" + id;
              body = {
                status: "verified",
                verifiedName: p.verifiedName,
                qualificationChecked: p.qualificationChecked === "on",
                clinicApproval: p.clinicApproval === "on",
              };
            }
            if (kind === "grant") {
              path = "/api/clinical/appointments/" + id + "/access";
              method = "PUT";
              body = { allow: true, consent: true };
            }
            if (kind === "move") {
              path = "/api/clinical/appointments/" + id + "/reschedule";
              body = {
                date: p.date,
                time: p.time,
                consent: p.consent === "on",
              };
            }
            if (kind === "decision") {
              path =
                (f.dataset.owner === "yes"
                  ? "/api/owner/clinical"
                  : "/api/clinical") +
                "/reschedules/" +
                id +
                "/decide";
              body = {
                decision: p.decision,
                availabilityConfirmed: p.availabilityConfirmed === "on",
              };
            }
            if (kind === "plan") {
              path = "/api/clinical/appointments/" + id + "/plans";
              body = p;
            }
            if (kind === "message") {
              path = "/api/clinical/plans/" + id + "/messages";
              body = p;
            }
            if (kind === "document") {
              path = "/api/clinical/appointments/" + id + "/documents";
              body = {
                title: p.title,
                image: await prepareImage(f.elements.image.files[0]),
                consent: p.consent === "on",
              };
            }
            if (n !== epoch || !dialog.open) return;
            await api(path, method, body);
            if (n === epoch && dialog.open) await render("Сохранено.");
          } catch (e) {
            if (f.isConnected)
              f.querySelector("[role=status]").textContent = e.message;
          } finally {
            if (b.isConnected) b.disabled = false;
          }
        })
    );
    host
      .querySelectorAll("[data-clinical-revoke]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/clinical/appointments/" +
                b.dataset.clinicalRevoke +
                "/access",
              "PUT",
              { allow: false, consent: true },
              "Отозвать доступ врачей этой клиники к данным визита?"
            ))
      );
    host
      .querySelectorAll("[data-move-cancel]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/clinical/reschedules/" + b.dataset.moveCancel + "/cancel"
            ))
      );
    host
      .querySelectorAll("[data-staff-revoke]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/owner/clinical/staff/" + b.dataset.staffRevoke,
              "POST",
              { status: "revoked" },
              "Отозвать подтверждённую связь врача с этой клиникой?"
            ))
      );
    host
      .querySelectorAll("[data-clinical-plan-delete]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/clinical/plans/" + b.dataset.clinicalPlanDelete,
              "DELETE",
              undefined,
              "Удалить этот план и переписку из Carevigate? Копии, сохранённые клиникой, это не удалит."
            ))
      );
    host
      .querySelectorAll("[data-clinical-document-delete]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/clinical/documents/" + b.dataset.clinicalDocumentDelete,
              "DELETE",
              undefined,
              "Удалить этот снимок из аккаунта?"
            ))
      );
    host
      .querySelectorAll("[data-clinical-retract]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/clinical/plans/" + b.dataset.clinicalRetract + "/retract",
              "POST",
              {},
              "Снять публикацию этого плана? Пациент увидит отметку об отзыве."
            ))
      );
    host.querySelectorAll("[data-clinic-patients]").forEach(
      b =>
        (b.onclick = () => {
          view = { clinicId: b.dataset.clinicPatients };
          render();
        })
    );
    host.querySelectorAll("[data-clinical-case]").forEach(
      b =>
        (b.onclick = () => {
          view = { appointmentId: b.dataset.clinicalCase };
          render();
        })
    );
    host
      .querySelector("[data-clinical-home]")
      ?.addEventListener("click", () => {
        view = null;
        render();
      });
    host.querySelectorAll("[data-clinical-image]").forEach(
      b =>
        (b.onclick = () => {
          const target = [...host.querySelectorAll("[data-image-host]")].find(
            h => h.dataset.imageHost === b.dataset.clinicalImage
          );
          if (target.childElementCount) return;
          const img = document.createElement("img");
          img.alt = "Сохранённое изображение";
          img.src =
            "/api/clinical/documents/" +
            encodeURIComponent(b.dataset.clinicalImage) +
            "/content";
          img.className = "clinical-image";
          img.onerror = () => {
            target.textContent = "Изображение недоступно или доступ отозван.";
          };
          target.append(img);
        })
    );
  }
  function open(owner = false) {
    if (dialog?.open) return;
    mode = owner
      ? "owner"
      : window.DentalDemo?.getState()?.profile === "doctor"
        ? "doctor"
        : "patient";
    view = null;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "clinical-dialog";
      dialog.className = "account-dialog clinical-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => {
        if (dialog.open) return;
        epoch++;
        clearInterval(accessTimer);
        dialog.replaceChildren();
        document.body.classList.remove("section-menu-open");
      });
    }
    dialog.innerHTML = `<button class="control account-close" aria-label="Закрыть">×</button><h2>${mode === "owner" ? "Проверка врачей и переносы" : mode === "doctor" ? "Пациенты моей клиники" : "История и связь с клиникой"}</h2><button class="text-button" type="button" data-clinical-refresh>Обновить</button><p role="status" data-clinical-status></p><div data-clinical-body></div>`;
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.querySelector("[data-clinical-refresh]").onclick = () => render();
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    render();
  }
  function mount() {
    const main = document.querySelector("#main"),
      tools = main && window.DentalWorkspaceTools?.(main);
    if (tools && tools.dataset.workspaceRole === "doctor" && !tools.querySelector("[data-clinical-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.clinicalOpen = "";
      b.textContent =
        tools.dataset.workspaceRole === "doctor"
          ? "Пациенты моей клиники"
          : "История и связь с клиникой";
      tools.append(b);
    }
    const owner = document.querySelector(
      "#account-content [data-owner-panel]"
    )?.parentElement;
    if (owner && !owner.querySelector("[data-clinical-owner]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary full";
      b.dataset.clinicalOwner = "";
      b.textContent = "Проверка врачей · Переносы";
      owner.append(b);
    }
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-clinical-open]")) open();
    if (e.target.closest("[data-clinical-owner]")) open(true);
  });
  document.addEventListener("dental-account-logout", () => dialog?.close());
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  function followLink() {
    if (
      location.hash === "#clinical" &&
      window.DentalAccount?.current()?.profile
    ) {
      history.replaceState(null, "", location.pathname + location.search);
      queueMicrotask(() => {
        window.DentalDemo?.navigate("services");
        open();
      });
    }
  }
  document.addEventListener("dental-account-profile", followLink);
  window.addEventListener("hashchange", followLink);
  queueMicrotask(followLink);
  window.DentalClinical = { open, prepareImage };
  mount();
})();
