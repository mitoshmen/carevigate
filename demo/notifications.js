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
    epoch = 0;
  async function api(path, method = "GET", body) {
    if (window.DENTALX_DEMO_SINGLE_FILE)
      throw Error("Откройте опубликованный сайт.");
    const r = await fetch("/api/notifications" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Не удалось изменить настройки.");
    return d;
  }
  function setStatus(message, n) {
    if (dialog?.open && n === epoch) {
      const out = dialog.querySelector("[data-notify-status]");
      if (out) out.textContent = message;
    }
  }
  async function load(message = "") {
    if (!dialog?.open) return;
    const n = ++epoch;
    dialog.querySelector("[data-notify-body]").textContent = "Загружаем…";
    try {
      const d = await api("");
      if (n !== epoch || !dialog.open) return;
      const p = d.preferences;
      dialog.querySelector("[data-notify-body]").innerHTML =
        `<p>Telegram и email вместо обычных SMS. Сообщения содержат только напоминание или факт обновления и ссылку на аккаунт — без снимков, жалоб и текста плана.</p><p class="notice">Для Telegram собственный домен не нужен. После привязки и согласия сообщения отправляются автоматически. На бесплатном засыпающем сервере напоминание может не отправиться; для надёжной доставки нужен постоянно работающий обработчик. Настройки каналов не включаются автоматически.</p><section><h3>Telegram</h3><p>${d.configured.telegram ? (p.telegramLinked ? "Личный чат с ботом привязан." : "Настройки бота добавлены владельцем; привяжите свой личный чат.") : "Бот уведомлений ещё не подключён владельцем. Вход через Telegram и бот уведомлений — разные функции."}</p>${d.configured.telegram ? `<button class="button secondary" type="button" data-telegram-link>Привязать мой Telegram</button>${p.telegramLinked ? '<button class="text-button" type="button" data-telegram-unlink>Отвязать Telegram</button>' : ""}<p data-bot-link></p><p class="small">Откройте ссылку в своём Telegram и нажмите Start. Через 30 секунд нажмите «Обновить» — канал включится сам. Ссылка одноразовая, действует 10 минут. Не передавайте её другим людям.</p>` : ""}</section><section><h3>Email</h3><p>${d.configured.email ? "Настройки почтовой отправки добавлены владельцем. После включения проверьте канал кнопкой ниже." : "Почтовая отправка пока не подключена владельцем."}</p><p>Адрес: ${esc(d.verifiedEmail || "Нужен связанный Google-аккаунт с подтверждённым email.")}</p>${!d.verifiedEmail ? '<a class="button secondary" href="/api/auth/google/start?intent=link">Подключить Google к этому аккаунту</a>' : ""}</section><form data-notify-form><label class="check-row"><input name="telegramEnabled" type="checkbox" ${p.telegramEnabled && d.configured.telegram && p.telegramLinked ? "checked" : ""} ${!d.configured.telegram || !p.telegramLinked ? "disabled" : ""}>Уведомления в Telegram</label><label class="check-row"><input name="emailEnabled" type="checkbox" ${p.emailEnabled && d.configured.email && d.verifiedEmail ? "checked" : ""} ${!d.configured.email || !d.verifiedEmail ? "disabled" : ""}>Уведомления на подтверждённый email</label><label class="check-row"><input name="hourBefore" type="checkbox" ${p.hourBefore ? "checked" : ""}>Напомнить за час</label><label class="check-row"><input name="dayBefore" type="checkbox" ${p.dayBefore ? "checked" : ""}>Напомнить за сутки</label><label class="notify-recall">Напомнить о следующем профосмотре<select class="input" name="recallMonths">${[[0,"Не напоминать"],[3,"Через 3 месяца после визита"],[6,"Через 6 месяцев (рекомендуем)"],[12,"Через 12 месяцев"]].map(([v,l])=>`<option value="${v}" ${Number(p.recallMonths||0)===v?"selected":""}>${l}</option>`).join("")}</select><span class="small">Это напоминание о плановом осмотре, например у стоматолога раз в полгода. Через выбранный срок после визита пришлём одно сообщение «Пора на профосмотр», если вы ещё не записались снова. Приходит днём по времени Алматы.</span></label><p class="small">При включённом канале также отправляются сообщения об изменении/отмене записи, опубликованном плане и новых ответах. При переносе учитывается актуальное подтверждённое время. Просроченные напоминания не отправляются задним числом.</p><label class="check-row"><input name="consent" type="checkbox" required>Разрешаю передавать выбранному сервису мой адрес / ID личного чата и короткие уведомления, включая дату и время приёма. В любой момент могу выключить каналы.</label><button class="button" type="submit">Сохранить настройки</button></form><div class="actions">${p.telegramEnabled && d.configured.telegram && p.telegramLinked ? '<button class="button secondary" type="button" data-notify-test="telegram">Проверить Telegram</button>' : ""}${p.emailEnabled && d.configured.email && d.verifiedEmail ? '<button class="button secondary" type="button" data-notify-test="email">Проверить email</button>' : ""}</div><h3>Последние попытки доставки</h3>${d.events.map(e => `<p>${esc(e.text)} · ${esc(e.channel)} · ${{ pending: "В очереди", sending: "Отправляем", sent: "Принято сервисом доставки", failed: "Доставка не подтверждена", skipped: "Не отправлено: событие или настройки изменились" }[e.state]}</p>`).join("") || "<p>Попыток пока нет.</p>"}<p class="small">Статус «Принято сервисом» не означает, что сообщение прочитано. Проверка канала доступна раз в 5 минут. Ключи отправки настраиваются владельцем на сервере.</p>`;
      dialog.querySelector("[data-notify-status]").textContent = message;
      const form = dialog.querySelector("form");
      form.onsubmit = async e => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const b = form.querySelector("button");
        b.disabled = true;
        try {
          const values = {};
          for (const k of [
            "telegramEnabled",
            "emailEnabled",
            "hourBefore",
            "dayBefore",
          ])
            values[k] = form.elements[k].checked;
          values.recallMonths = Number(form.elements.recallMonths.value);
          await api("", "PUT", { ...values, consent: true });
          if (n === epoch) {
            document.dispatchEvent(new Event("dental-notifications-changed"));
            await load("Настройки сохранены.");
          }
        } catch (e) {
          setStatus(e.message, n);
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      };
      dialog
        .querySelector("[data-telegram-link]")
        ?.addEventListener("click", async e => {
          e.target.disabled = true;
          try {
            const result = await api("/telegram/link", "POST", {});
            if (n !== epoch) return;
            const a = document.createElement("a");
            a.href = result.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = "Открыть бота и подтвердить привязку";
            dialog.querySelector("[data-bot-link]").replaceChildren(a);
          } catch (e) {
            setStatus(e.message, n);
          } finally {
            if (e.target) e.target.disabled = false;
          }
        });
      dialog
        .querySelector("[data-telegram-unlink]")
        ?.addEventListener("click", async () => {
          try {
            await api("/telegram", "DELETE");
            if (n === epoch) await load("Telegram отвязан.");
          } catch (e) {
            setStatus(e.message, n);
          }
        });
      dialog.querySelectorAll("[data-notify-test]").forEach(
        b =>
          (b.onclick = async () => {
            b.disabled = true;
            try {
              const r = await api("/test", "POST", {
                channel: b.dataset.notifyTest,
                consent: true,
              });
              if (n === epoch) await load(r.note);
            } catch (e) {
              setStatus(e.message, n);
            } finally {
              if (b.isConnected) b.disabled = false;
            }
          })
      );
    } catch (e) {
      if (n === epoch && dialog.open)
        dialog.querySelector("[data-notify-body]").textContent = e.message;
    }
  }
  function open() {
    if (dialog?.open) return;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "notifications-dialog";
      dialog.className = "account-dialog clinical-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => {
        if (dialog.open) return;
        epoch++;
        dialog.replaceChildren();
        document.body.classList.remove("section-menu-open");
      });
    }
    dialog.innerHTML =
      '<button class="control account-close" aria-label="Закрыть">×</button><h2>Уведомления</h2><button type="button" class="text-button" data-notify-refresh>Обновить</button><p role="status" data-notify-status></p><div data-notify-body></div>';
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.querySelector("[data-notify-refresh]").onclick = () => load();
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    load();
  }
  async function attachBooking(form) {
    const host = form.querySelector("[data-booking-notify]");
    if (!host) return;
    host.className = "booking-notify";
    try {
      const d = await api("");
      if (!host.isConnected) return;
      const p = d.preferences,
        channels = [];
      if (p.emailEnabled && d.configured.email && d.verifiedEmail)
        channels.push("email");
      if (p.telegramEnabled && d.configured.telegram && p.telegramLinked)
        channels.push("Telegram");
      const telegramReady = d.configured.telegram;
      host.innerHTML =
        "<h3>Напоминание за час — автоматически</h3>" +
        (channels.length
          ? "<p>После записи подтверждение и напоминания за сутки и за час придут сюда: " +
            channels.join(" и ") +
            ". Ничего настраивать не нужно.</p>"
          : telegramReady
            ? '<p>Чтобы напоминание за час пришло в Telegram, привяжите его один раз — это 2 нажатия. После записи всё включится само.</p><button class="button secondary" type="button" data-telegram-quick>Привязать Telegram</button><p class="small" data-telegram-quick-link></p>'
            : "<p>После подтверждения записи добавьте визит в календарь телефона — он напомнит за час даже без интернета.</p>") +
        '<p class="small">Сервисные сообщения о записи можно отключить в профиле: «Связь по записи». <button class="text-button" type="button" data-notify-open>Настройки</button></p>';
      host.querySelector("[data-telegram-quick]")?.addEventListener("click", async e => {
        e.target.disabled = true;
        try {
          const result = await api("/telegram/link", "POST", {});
          const a = document.createElement("a");
          a.href = result.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.className = "button";
          a.textContent = "Открыть Telegram и нажать Start";
          host.querySelector("[data-telegram-quick-link]").replaceChildren(a);
          window.open(result.url, "_blank", "noopener");
        } catch (err) {
          host.querySelector("[data-telegram-quick-link]").textContent = err.message;
        } finally {
          e.target.disabled = false;
        }
      });
      host._notificationData = d;
    } catch {
      if (host.isConnected)
        host.innerHTML =
          '<p>Не удалось проверить уведомления. Запись остаётся доступной.</p><button type="button" class="text-button" data-notify-open>Настроить уведомления</button>';
    }
  }
  async function beforeBooking() {
    // Reminders switch on automatically on the server once the booking is created.
    return { enabled: true, hour: true };
  }
  document.addEventListener("dental-notifications-changed", () =>
    document.querySelectorAll("[data-request-form]").forEach(attachBooking)
  );
  function mount() {
    const profile = document.querySelector('[data-account-profile-inline]');
    if(profile && window.DentalAccount?.current()?.profile && !profile.querySelector('[data-notification-profile]')){
      const details=document.createElement('details');details.dataset.notificationProfile='';
      const summary=document.createElement('summary');summary.textContent='Связь по записи';
      const text=document.createElement('p');text.className='small';text.textContent='Получайте подтверждение записи, напоминание за час и приглашение на профилактический осмотр в Telegram. Собственный домен не нужен. Здесь можно выбрать канал или отключить сообщения.';
      const button=document.createElement('button');button.type='button';button.className='button secondary';button.dataset.notifyOpen='';button.textContent='Настроить доставку сообщений';details.append(summary,text,button);profile.append(details);
    }
    const main = document.querySelector("#main"),
      tools = main && window.DentalWorkspaceTools?.(main, "doctor");
    if (tools && !tools.querySelector("[data-notify-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary";
      b.dataset.notifyOpen = "";
      b.textContent = "Уведомления · Telegram / email";
      tools.append(b);
    }
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-notify-open]")) open();
  });
  document.addEventListener("dental-account-logout", () => dialog?.close());
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  function followNotificationLink(){
    if(location.hash==='#notifications' && window.DentalAccount?.current()?.profile){
      history.replaceState(null,'',location.pathname+location.search);
      queueMicrotask(()=>{window.DentalDemo?.navigate('profile');open();});
    }
  }
  document.addEventListener('dental-account-profile',followNotificationLink);
  window.addEventListener('hashchange',followNotificationLink);
  queueMicrotask(followNotificationLink);
  window.DentalNotifications = { open, attachBooking, beforeBooking };
  mount();
})();
