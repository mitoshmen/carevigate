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
    epoch = 0,
    mode = "patient";
  const today = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(
      new Date()
    );
  async function api(path, method = "GET", body) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error("Для аккаунта и записи откройте опубликованный сайт.");
    const r = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let data;
    try {
      data = await r.json();
    } catch {
      throw Error("Сервис временно недоступен.");
    }
    if (!r.ok) throw Error(data.error || "Не удалось выполнить запрос.");
    return data;
  }
  const tri = x =>
    ({ yes: "Да", no: "Нет", unknown: "Не указано" })[x] || "Не указано";
  function clinicCard(c) {
    const d = c.details || {},
      phone = String(c.phone || "").replace(/[^+\d]/g, "");
    return `<article class="care-clinic"><h3>${esc(c.name)}</h3><p>${esc(c.address)}</p><p><strong>Первичный приём: ${Number.isInteger(d.firstVisitPrice) ? new Intl.NumberFormat("ru-RU").format(d.firstVisitPrice) + " ₸" : "цену уточните у клиники"}</strong></p>${d.included ? `<p>Входит: ${esc(d.included)}</p>` : ""}${d.extras ? `<p>Отдельно оплачивается: ${esc(d.extras)}</p>` : ""}<dl><div><dt>Вход без ступенек</dt><dd>${tri(d.stepFree)}</dd></div><div><dt>Приём детей</dt><dd>${tri(d.children)}</dd></div><div><dt>Языки общения</dt><dd>${esc(d.languages || "Не указаны")}</dd></div><div><dt>Рассрочка</dt><dd>${tri(d.installments)}${d.installments === "yes" ? " · " + esc(d.installmentTerms) : ""}</dd></div></dl><p class="small">Сведения внесены администратором${c.updatedAt || c.detailsUpdatedAt ? " · " + esc(new Date(c.updatedAt || c.detailsUpdatedAt).toLocaleDateString("ru-RU")) : ""}. Уточните актуальную цену, доступность входа и условия оплаты до визита. Оплата на сайте не принимается.</p>${phone ? `<a class="button secondary" href="tel:${esc(phone)}">Позвонить в клинику</a>` : ""}</article>`;
  }
  const label = (text, control) => `<label>${text}${control}</label>`;
  const input = (name, max, value = "", type = "text", required = false) =>
    `<input class="input" name="${name}" type="${type}" maxlength="${max}" value="${esc(value)}" ${required ? "required" : ""}>`;
  const area = (name, max, value = "") =>
    `<textarea class="input" name="${name}" maxlength="${max}" rows="3">${esc(value)}</textarea>`;
  const check = (name, text) =>
    `<label class="check-row"><input type="checkbox" name="${name}" required>${text}</label>`;
  const button = text =>
    `<button class="button" type="submit">${text}</button><p role="status" class="care-form-status"></p>`;
  const membersOptions = members =>
    '<option value="">Для себя</option>' +
    members
      .map(
        m =>
          `<option value="${esc(m.id)}">${esc(m.name)} · ${m.relationship === "child" ? "ребёнок" : "близкий"}</option>`
      )
      .join("");
  const clinicOptions = clinics =>
    clinics
      .map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
      .join("");
  async function load(notice = "") {
    if (!dialog?.open) return;
    const n = ++epoch;
    dialog.querySelector("[data-care-body]").innerHTML =
      '<p role="status">Загружаем…</p>';
    try {
      const data =
        mode === "owner"
          ? await api("/api/owner/care")
          : await Promise.all([
              api("/api/care/family"),
              api("/api/care/records"),
              api("/api/care/waitlist"),
              api("/api/care/clinics"),
              api("/api/booking/appointments"),
            ]).then(([f, r, w, c, a]) => ({ ...f, ...r, ...w, ...c, ...a }));
      if (n !== epoch || !dialog.open) return;
      dialog.querySelector("[data-care-body]").innerHTML =
        mode === "owner" ? ownerMarkup(data) : patientMarkup(data);
      dialog.querySelector("[data-care-status]").textContent = notice;
      bind(data);
      if (focusWait && mode === "patient") {
        const box = dialog.querySelector("[data-care-waitlist]"),
          row = (focusWait !== "*" && dialog.querySelector(`[data-wait-entry="${CSS.escape(focusWait)}"]`)) || box?.querySelector(".care-wait-offer");
        focusWait = "";
        if (box) { box.open = true; setTimeout(() => (row || box.querySelector("summary")).scrollIntoView({ block: "start", behavior: "smooth" }), 60); }
      }
    } catch (e) {
      if (n !== epoch || !dialog.open) return;
      dialog.querySelector("[data-care-body]").textContent = e.message;
    }
  }
  function patientMarkup(d) {
    const members = d.members || [],
      appointments = d.appointments || [],
      records = d.records || [],
      clinics = d.clinics || [],
      entries = d.entries || [];
    return `<p>Данные доступны в вашем аккаунте. Анкеты и запись требуют отдельных согласий. Отметка роли врача не открывает чужие данные.</p><button type="button" class="button secondary" data-family-schedule-open>Семейное расписание</button><details open><summary>Семейные профили</summary><p class="small">Для ребёнка — если вы его законный представитель; для взрослого близкого — с его разрешения. Это не отдельный аккаунт. Не вводите ИИН.</p><button type="button" class="button secondary" data-docs-open>Документы семьи</button>${members.map(m => `<div class="care-row"><span>${esc(m.name)} · ${m.relationship === "child" ? "ребёнок" : "близкий"}${m.birthYear ? " · " + m.birthYear : ""}</span><button type="button" class="text-button" data-family-delete="${esc(m.id)}">Удалить</button></div>`).join("") || "<p>Пока нет семейных профилей.</p>"}<form data-care-form="family">${label("Имя", input("name", 80, "", "text", true))}${label("Кому помогаю", '<select class="input" name="relationship"><option value="child">Ребёнку</option><option value="relative">Взрослому близкому</option></select>')}${label("Год рождения — необязательно", input("birthYear", 4, "", "number"))}${check("consent", "Подтверждаю право представлять ребёнка или согласие взрослого на хранение данных в моём аккаунте.")}${button("Добавить профиль")}</form><p class="small">Удаление профиля не удаляет ранее отправленные заявки: в них остаётся имя получателя услуги. Для удаления всех данных используйте удаление аккаунта.</p><button type="button" class="button secondary" data-care-booking>Записать себя или близкого</button></details><details data-care-waitlist><summary>Лист ожидания</summary><p>Укажите удобные дни и часы. Как только в этой клинике кто-то отменит или перенесёт визит на подходящее время, мы сразу предложим его вам — уведомлением на телефон, в Telegram или на почту.</p><p class="small">На ответ есть до 2 часов, потом время перейдёт следующему в очереди. «Не подходит» — вы остаётесь в листе ожидания. После принятия клиника подтвердит заявку.</p>${
      entries
        .map(w => {
          const available =
              w.status === "offered" && new Date(w.expiresAt) > new Date(),
            status = {
              waiting: "Ожидаем вариант",
              offered: available ? "Есть предложение" : "Предложение истекло",
              requested: "Заявка создана — ожидает подтверждения",
              cancelled: "Отменено",
              declined: "Предложение отклонено",
            }[w.status];
          return `<article class="care-row-block${available ? " care-wait-offer" : ""}" data-wait-entry="${esc(w.id)}"><strong>${esc(w.clinicName)} · ${esc(w.name)}</strong><p>${esc(w.dateFrom)} — ${esc(w.dateTo)}, ${esc(w.timeFrom)}–${esc(w.timeTo)} (Алматы)</p><p>${status}</p>${available ? `<p class="care-wait-when">Предложено: <b>${esc(w.offerDate.split("-").reverse().join("."))} · ${esc(w.offerTime)}</b></p><p class="small">Ответьте до ${esc(new Date(w.expiresAt).toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))} (Алматы).</p><button class="button" type="button" data-wait-action="accept" data-id="${esc(w.id)}">Принять и создать заявку</button><button class="button secondary" type="button" data-wait-action="decline" data-id="${esc(w.id)}">Не подходит</button>` : ""}${["waiting", "offered"].includes(w.status) ? `<button class="text-button" type="button" data-wait-action="cancel" data-id="${esc(w.id)}">Убрать из ожидания</button>` : ""}</article>`;
        })
        .join("") || "<p>Лист ожидания пуст.</p>"
    }${clinics.length ? `<form data-care-form="wait">${label("Клиника", '<select class="input" name="clinicId">' + clinicOptions(clinics) + "</select>")}${label("Для кого", '<select class="input" name="familyId">' + membersOptions(members) + "</select>")}${label("Имя для связи", input("name", 80, window.DentalAccount?.current()?.profile?.name || "", "text", true))}${label("Телефон для связи", input("phone", 25, "", "tel", true))}<div class="form-grid">${label("С даты", input("dateFrom", 10, today(), "date", true))}${label("По дату", input("dateTo", 10, today(), "date", true))}${label("С времени (Алматы)", input("timeFrom", 5, "09:00", "time", true))}${label("До времени", input("timeTo", 5, "18:00", "time", true))}</div>${check("consent", "Согласен на хранение имени, телефона и пожеланий, обработку администратором и передачу выбранной клинике для организации приёма. При принятии предложения прошу создать заявку; дождусь её подтверждения.")}${button("Добавить в ожидание")}</form>` : "<p>Для листа ожидания пока нет подключённых клиник.</p>"}</details><details><summary>Анкета перед приёмом</summary><p>Аллергии, лекарства и жалобы можно сохранить к конкретной заявке. Это сведения с ваших слов, а не диагноз. В ИИ они не отправляются. Автоматической передачи в клинику нет.</p>${
      appointments
        .filter(
          a =>
            ["requested", "confirmed"].includes(a.status) ||
            records.some(r => r.appointmentId === a.id && r.intake)
        )
        .map(a => {
          const editable = ["requested", "confirmed"].includes(a.status);
          const r = records.find(r => r.appointmentId === a.id)?.intake || {};
          return `<form data-care-form="intake" data-id="${esc(a.id)}"><h3>${esc(a.clinicName)} · ${esc(a.name)}</h3><p>${esc(a.confirmedDate || a.requestedDate)} · ${esc(a.confirmedTime || a.requestedTime)}</p>${editable ? "" : "<p>Визит закрыт: анкету можно скачать или удалить.</p>"}<fieldset class="care-intake-fields" ${editable ? "" : "disabled"}>${label("Аллергии и реакции — если известно", area("allergies", 1200, r.allergies))}${label("Принимаемые лекарства — если известно", area("medications", 1200, r.medications))}${label("Что беспокоит и что хотите обсудить", area("concerns", 2000, r.concerns))}${check("consent", "Разрешаю хранить эту анкету и предоставить её администратору Carevigate для подготовки приёма. Для передачи клинике свяжусь с ней самостоятельно. Для близкого имею необходимое согласие/полномочия.")}${button("Сохранить анкету")}</fieldset>${r.consent ? `<button class="button secondary" type="button" data-intake-download="${esc(a.id)}">Скачать анкету для своей клиники</button><p class="small">Файл содержит медицинские сведения. Передавайте его только выбранной клинике по согласованному с ней каналу.</p><button class="text-button" type="button" data-intake-delete="${esc(a.id)}">Удалить анкету и отозвать доступ</button>` : ""}</form>`;
        })
        .join("") || "<p>Сначала отправьте заявку на приём.</p>"
    }</details><details><summary>После визита</summary><p>Здесь будут рекомендации, переданные администратором со слов/документа вашего врача. Это не ответы ИИ; проверяйте их с клиникой.</p>${
      records
        .filter(r => r.aftercare)
        .map(r => {
          const a = appointments.find(a => a.id === r.appointmentId),
            c =
              clinics.find(c => c.id === a?.clinicId) ||
              (a?.clinicPhone ? { phone: a.clinicPhone } : null),
            v = r.aftercare;
          return `<article class="care-row-block"><h3>${esc(a?.clinicName || "Рекомендации по визиту")} · ${esc(a?.name || "")}</h3><p>Указанный врач: ${esc(v.clinician)}</p><p class="care-preserve">${esc(v.recommendations)}</p>${v.followUp ? `<p class="care-preserve">Следующий шаг: ${esc(v.followUp)}</p>` : ""}<p class="small">Внесено администратором ${esc(new Date(v.publishedAt).toLocaleDateString("ru-RU"))}. Если текст непонятен или расходится с назначением, уточните у клиники.</p>${c ? clinicContact(c) : "<p>Контакт клиники посмотрите в своей заявке.</p>"}</article>`;
        })
        .join("") || "<p>Рекомендации пока не опубликованы.</p>"
    }<p class="notice">При затруднении дыхания/глотания или быстро нарастающем отёке обращайтесь за экстренной помощью; не ждите ответа сайта.</p></details><details><summary>Стоимость и условия клиник</summary>${clinics.map(clinicCard).join("") || "<p>Подключённых клиник пока нет.</p>"}</details>`;
  }
  function clinicContact(c) {
    const p = String(c.phone || "").replace(/[^+\d]/g, "");
    return p
      ? `<a class="button secondary" href="tel:${esc(p)}">Связаться с клиникой</a>`
      : "";
  }
  const triSelect = (name, value) =>
    `<select class="input" name="${name}">${["unknown", "yes", "no"].map(x => `<option value="${x}" ${value === x ? "selected" : ""}>${tri(x)}</option>`).join("")}</select>`;
  function ownerMarkup(d) {
    return `<p>Показаны последние 200 заявок/записей листа ожидания и 200 обновлённых медицинских записей. Вносите только согласованные сведения клиник. Медицинские рекомендации переписывайте из назначения врача без самостоятельного изменения. Анкеты содержат чувствительные данные: не копируйте их в ИИ или сторонние чаты.</p><details open><summary>Цены и доступность клиник</summary>${
      (d.clinics || [])
        .map(c => {
          const v = c.details || {};
          return `<form data-care-form="details" data-id="${esc(c.id)}"><h3>${esc(c.name)}</h3>${label("Первичный приём, ₸ — пусто, если неизвестно", input("firstVisitPrice", 8, v.firstVisitPrice ?? "", "number"))}${label("Что входит в цену", area("included", 600, v.included))}${label("Что оплачивается отдельно", area("extras", 600, v.extras))}${label("Вход без ступенек", triSelect("stepFree", v.stepFree))}${label("Языки общения", input("languages", 120, v.languages))}${label("Приём детей", triSelect("children", v.children))}${label("Рассрочка", triSelect("installments", v.installments))}${label("Условия рассрочки", area("installmentTerms", 400, v.installmentTerms))}${button("Сохранить условия")}</form>`;
        })
        .join("") ||
      "<p>Сначала подключите клинику в разделе «Клиники и заявки пациентов».</p>"
    }</details><details><summary>Лист ожидания</summary><p>Предложение видно только в аккаунте пациента, без SMS/push. Оно действует до 24 часов или до времени приёма. После принятия создаётся заявка: её ещё нужно подтвердить в разделе заявок.</p>${
      (d.waitlist || [])
        .filter(w => ["waiting", "offered"].includes(w.status))
        .map(
          w =>
            `<form data-care-form="offer" data-id="${esc(w.id)}"><h3>${esc(w.clinicName)} · ${esc(w.name)}</h3><p>${esc(w.phone)}</p><p>Пожелания: ${esc(w.dateFrom)}–${esc(w.dateTo)}, ${esc(w.timeFrom)}–${esc(w.timeTo)} (Алматы)</p><div class="form-grid">${label("Предложить дату", input("date", 10, w.offerDate || w.dateFrom, "date", true))}${label("Время (Алматы)", input("time", 5, w.offerTime || w.timeFrom, "time", true))}</div>${check("availabilityConfirmed", "Проверил этот вариант с клиникой. Предложение не резервирует место автоматически.")}${button("Показать предложение пациенту")}</form>`
        )
        .join("") || "<p>Нет ожидающих пациентов.</p>"
    }</details><details><summary>Анкеты и рекомендации</summary>${
      (d.appointments || [])
        .map(a => {
          const r = (d.records || []).find(x => x.appointmentId === a.id),
            v = r?.aftercare || {};
          if (!r?.intake && a.status !== "completed") return "";
          return `<article class="care-row-block"><h3>${esc(a.clinicName)} · ${esc(a.name)}</h3><p>Заявка ${esc(a.id)} · ${esc(a.status)}</p>${r?.intake ? `<details><summary>Анкета с согласия пользователя</summary><p class="care-preserve">Аллергии: ${esc(r.intake.allergies || "Не указано")}</p><p class="care-preserve">Лекарства: ${esc(r.intake.medications || "Не указано")}</p><p class="care-preserve">Жалобы: ${esc(r.intake.concerns || "Не указано")}</p><p class="small">Согласие: ${esc(r.intake.consentAt)}</p></details>` : ""}${a.status === "completed" ? `<form data-care-form="aftercare" data-id="${esc(a.id)}">${label("Имя врача — источник рекомендаций", input("clinician", 80, v.clinician, "text", true))}${label("Рекомендации из назначения", area("recommendations", 5000, v.recommendations))}${label("Следующий шаг / связь с клиникой", area("followUp", 800, v.followUp))}${check("sourceConfirmed", "Текст получен от лечащего врача/из его документа, пациент согласовал публикацию в своём аккаунте. Это не автоматически созданное назначение.")}${button("Опубликовать в аккаунте пациента")}${r?.aftercare ? `<button class="text-button" type="button" data-aftercare-delete="${esc(a.id)}">Снять публикацию</button>` : ""}</form>` : ""}</article>`;
        })
        .join("") || "<p>Нет доступных анкет и завершённых визитов.</p>"
    }</details>`;
  }
  function bind(data) {
    const body = dialog.querySelector("[data-care-body]");
    body.querySelectorAll("[data-care-form]").forEach(
      f =>
        (f.onsubmit = async e => {
          e.preventDefault();
          if (!f.reportValidity()) return;
          const p = Object.fromEntries(new FormData(f)),
            kind = f.dataset.careForm,
            id = f.dataset.id;
          let url,
            method = "POST",
            payload;
          switch (kind) {
            case "family":
              url = "/api/care/family";
              payload = {
                name: p.name,
                relationship: p.relationship,
                birthYear: p.birthYear ? Number(p.birthYear) : null,
                consent: p.consent === "on",
              };
              break;
            case "wait":
              url = "/api/care/waitlist";
              payload = {
                ...p,
                familyId: p.familyId || null,
                consent: p.consent === "on",
              };
              break;
            case "intake":
              url = "/api/care/appointments/" + id + "/intake";
              method = "PUT";
              payload = { ...p, consent: p.consent === "on" };
              break;
            case "details":
              url = "/api/owner/care/clinics/" + id;
              method = "PUT";
              payload = {
                ...p,
                firstVisitPrice:
                  p.firstVisitPrice === "" ? null : Number(p.firstVisitPrice),
              };
              break;
            case "offer":
              url = "/api/owner/care/waitlist/" + id + "/offer";
              method = "PUT";
              payload = {
                ...p,
                availabilityConfirmed: p.availabilityConfirmed === "on",
              };
              break;
            case "aftercare":
              url = "/api/owner/care/appointments/" + id + "/aftercare";
              method = "PUT";
              payload = { ...p, sourceConfirmed: p.sourceConfirmed === "on" };
              break;
          }
          const b = f.querySelector("[type=submit]"),
            out = f.querySelector("[role=status]");
          b.disabled = true;
          try {
            await api(url, method, payload);
            await load("Сохранено.");
          } catch (e) {
            out.textContent = e.message;
          } finally {
            if (b.isConnected) b.disabled = false;
          }
        })
    );
    async function action(b, path, method = "DELETE", payload, ask) {
      if (ask && !confirm(ask)) return;
      b.disabled = true;
      const n = epoch;
      try {
        await api(path, method, payload);
        if (n === epoch && dialog.open) await load("Данные обновлены.");
      } catch (e) {
        if (n === epoch)
          dialog.querySelector("[data-care-status]").textContent = e.message;
      } finally {
        if (b.isConnected) b.disabled = false;
      }
    }
    body.querySelectorAll("[data-intake-download]").forEach(
      b =>
        (b.onclick = () => {
          const id = b.dataset.intakeDownload,
            r = (data.records || []).find(r => r.appointmentId === id)?.intake,
            a = (data.appointments || []).find(a => a.id === id);
          if (!r || !a) return;
          const text = [
            "Анкета к визиту — сведения со слов пациента/представителя",
            "Получатель услуги: " + a.name,
            "Клиника: " + a.clinicName,
            "Аллергии: " + (r.allergies || "Не указано"),
            "Лекарства: " + (r.medications || "Не указано"),
            "Жалобы / вопросы: " + (r.concerns || "Не указано"),
            "Отсутствие сведений не означает отсутствие аллергий или принимаемых лекарств. Уточните данные на приёме.",
          ].join("\n\n");
          const url = URL.createObjectURL(
              new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" })
            ),
            link = document.createElement("a");
          link.href = url;
          link.download = "Carevigate-intake.txt";
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        })
    );
    body
      .querySelectorAll("[data-family-delete]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/care/family/" + b.dataset.familyDelete,
              "DELETE",
              null,
              "Удалить семейный профиль? Его документы в «Документах семьи» тоже удалятся. Ранее отправленные заявки останутся."
            ))
      );
    body
      .querySelectorAll("[data-intake-delete]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/care/appointments/" + b.dataset.intakeDelete + "/intake",
              "DELETE",
              null,
              "Удалить анкету? У администратора больше не будет к ней доступа в сервисе."
            ))
      );
    body
      .querySelectorAll("[data-aftercare-delete]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/owner/care/appointments/" +
                b.dataset.aftercareDelete +
                "/aftercare"
            ))
      );
    body
      .querySelectorAll("[data-wait-action]")
      .forEach(
        b =>
          (b.onclick = () =>
            action(
              b,
              "/api/care/waitlist/" + b.dataset.id + "/respond",
              "POST",
              { action: b.dataset.waitAction },
              b.dataset.waitAction === "accept"
                ? "Создать заявку по предложенному времени? Дождитесь её подтверждения."
                : undefined
            ))
      );
    body.querySelector("[data-care-booking]")?.addEventListener("click", () => {
      dialog.close();
      window.DentalDemo.navigate("visits");
    });
  }
  function open(owner = false) {
    if (dialog?.open) return;
    mode = owner ? "owner" : "patient";
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "care-dialog";
      dialog.className = "account-dialog care-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => {
        if (dialog.open) return;
        epoch++;
        dialog.replaceChildren();
        document.body.classList.remove("section-menu-open");
      });
    }
    dialog.innerHTML = `<button class="control account-close" aria-label="Закрыть">×</button><p><a class="text-button" href="/downloads/Dental-X-AI-care-guide.html" target="_blank" rel="noopener">Как пользоваться разделом</a></p><h2>${owner ? "Забота о пациентах · управление" : "Семья и забота о визите"}</h2><button type="button" class="text-button" data-care-refresh>Обновить</button><p role="status" data-care-status></p><div data-care-body></div>`;
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.querySelector("[data-care-refresh]").onclick = () => load();
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    load();
  }
  function mount() {
    const main = document.querySelector("#main"),
      tools = main && window.DentalWorkspaceTools?.(main, "patient");
    if (tools && !["services","home"].includes(main.dataset.route) && !tools.querySelector("[data-care-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.careOpen = "";
      b.textContent = "Семья и забота о визите";
      tools.append(b);
    }
    const owner = document.querySelector(
      "#account-content [data-owner-panel]"
    )?.parentElement;
    if (owner && !owner.querySelector("[data-care-owner]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary full";
      b.dataset.careOwner = "";
      b.textContent = "Цены · Лист ожидания · Анкеты · После визита";
      owner.append(b);
    }
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-care-open]")) open();
    if (e.target.closest("[data-care-owner]")) open(true);
  });
  document.addEventListener("dental-account-logout", () => dialog?.close());
  new MutationObserver(mount).observe(document.getElementById("app"), {
    subtree: true,
    childList: true,
  });
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  async function enhanceBooking(form) {
    const host = form.querySelector("[data-care-booking-extra]");
    if (!host) return;
    host.textContent = "Загружаем семейные профили и условия клиники…";
    try {
      const [f, c] = await Promise.all([
        api("/api/care/family"),
        api("/api/care/clinics"),
      ]);
      if (!host.isConnected) return;
      const members = f.members || [],
        clinics = c.clinics || [];
      host.innerHTML =
        label(
          "Для кого записываем",
          '<select class="input" name="familyId">' +
            membersOptions(members) +
            "</select>"
        ) + "<div data-booking-clinic-details></div>";
      host.querySelector("[name=familyId]").onchange = e => {
        const m = members.find(m => m.id === e.target.value);
        form.elements.name.value =
          m?.name || window.DentalAccount?.current()?.profile?.name || "";
        form.elements.name.readOnly = !!m;
      };
      function update() {
        const clinic = clinics.find(c => c.id === form.elements.clinicId.value);
        host.querySelector("[data-booking-clinic-details]").innerHTML = clinic
          ? `<details class="booking-clinic-summary"><summary>${Number.isInteger(clinic.details?.firstVisitPrice)?'Первичный приём: '+new Intl.NumberFormat('ru-RU').format(clinic.details.firstVisitPrice)+' ₸':'Стоимость и условия — уточнить у клиники'}</summary>${clinicCard(clinic)}</details>`
          : "<p>Условия и цену уточните у клиники.</p>";
      }
      form.elements.clinicId.addEventListener("change", update);
      update();
    } catch {
      if (host.isConnected)
        host.textContent =
          "Семейные профили и условия сейчас недоступны. Запись для себя остаётся доступной; сведения о клинике уточните по телефону.";
    }
  }
  // Straight to the waiting list: from the "time opened up" notification or the booking form.
  let focusWait = "";
  function openWaitlist(id) { focusWait = String(id || "*"); if (dialog?.open) load(); else open(); }
  try {
    const qp = new URLSearchParams(location.search), id = qp.get("waitlist");
    if (id) {
      qp.delete("waitlist");
      history.replaceState(history.state, "", location.pathname + (qp.size ? "?" + qp : "") + location.hash);
      if (/^[A-Za-z0-9-]{1,36}$/.test(id)) {
        const go = () => setTimeout(() => window.DentalAccount?.current?.() ? openWaitlist(id) : document.addEventListener("dental-account-profile", () => openWaitlist(id), { once: true }), 1200);
        document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go, { once: true }) : go();
      }
    }
  } catch {}
  window.DentalCare = { open, openWaitlist, clinicCard, api, enhanceBooking };
  mount();
})();
