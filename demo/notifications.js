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
        `<p>Telegram и email вместо обычных SMS. Сообщения содержат только напоминание или факт обновления и ссылку на аккаунт — без снимков, жалоб и текста плана.</p><p class="notice">Для Telegram собственный домен не нужен. После привязки и согласия сообщения отправляются автоматически. На бесплатном засыпающем сервере напоминание может не отправиться; для надёжной доставки нужен постоянно работающий обработчик. Настройки каналов не включаются автоматически.</p><section><h3>Telegram</h3><p>${d.configured.telegram ? (p.telegramLinked ? "Личный чат с ботом привязан." : "Настройки бота добавлены владельцем; привяжите свой личный чат.") : "Бот уведомлений ещё не подключён владельцем. Вход через Telegram и бот уведомлений — разные функции."}</p>${d.configured.telegram ? `<button class="button secondary" type="button" data-telegram-link>Привязать мой Telegram</button>${p.telegramLinked ? '<button class="text-button" type="button" data-telegram-unlink>Отвязать Telegram</button>' : ""}<p data-bot-link></p><p class="small">Откройте ссылку в своём Telegram и нажмите Start. Проверка привязки может занять до 30 секунд. Вернитесь сюда, нажмите «Обновить», затем включите канал и сохраните согласие. Ссылка одноразовая, действует 10 минут. Не передавайте её другим людям.</p>` : ""}</section><section><h3>Email</h3><p>${d.configured.email ? "Настройки почтовой отправки добавлены владельцем. После включения проверьте канал кнопкой ниже." : "Почтовая отправка пока не подключена владельцем."}</p><p>Адрес: ${esc(d.verifiedEmail || "Нужен связанный Google-аккаунт с подтверждённым email.")}</p>${!d.verifiedEmail ? '<a class="button secondary" href="/api/auth/google/start?intent=link">Подключить Google к этому аккаунту</a>' : ""}</section><form data-notify-form><label class="check-row"><input name="telegramEnabled" type="checkbox" ${p.telegramEnabled && d.configured.telegram && p.telegramLinked ? "checked" : ""} ${!d.configured.telegram || !p.telegramLinked ? "disabled" : ""}>Уведомления в Telegram</label><label class="check-row"><input name="emailEnabled" type="checkbox" ${p.emailEnabled && d.configured.email && d.verifiedEmail ? "checked" : ""} ${!d.configured.email || !d.verifiedEmail ? "disabled" : ""}>Уведомления на подтверждённый email</label><label class="check-row"><input name="hourBefore" type="checkbox" ${p.hourBefore ? "checked" : ""}>Напомнить за час</label><label class="check-row"><input name="dayBefore" type="checkbox" ${p.dayBefore ? "checked" : ""}>Напомнить за сутки</label><label class="notify-recall">Пригласить на профилактический осмотр<select class="input" name="recallMonths">${[[0,"Не напоминать"],[3,"Через 3 месяца после визита"],[6,"Через 6 месяцев (рекомендуем)"],[12,"Через 12 месяцев"]].map(([v,l])=>`<option value="${v}" ${Number(p.recallMonths||0)===v?"selected":""}>${l}</option>`).join("")}</select><span class="small">Одно сообщение после завершённого визита, если вы ещё не записались снова. Отправляется днём по времени Алматы.</span></label><p class="small">При включённом канале также отправляются сообщения об изменении/отмене записи, опубликованном плане и новых ответах. При переносе учитывается актуальное подтверждённое время. Просроченные напоминания не отправляются задним числом.</p><label class="check-row"><input name="consent" type="checkbox" required>Разрешаю передавать выбранному сервису мой адрес / ID личного чата и короткие уведомления, включая дату и время приёма. В любой момент могу выключить каналы.</label><button class="button" type="submit">Сохранить настройки</button></form><div class="actions">${p.telegramEnabled && d.configured.telegram && p.telegramLinked ? '<button class="button secondary" type="button" data-notify-test="telegram">Проверить Telegram</button>' : ""}${p.emailEnabled && d.configured.email && d.verifiedEmail ? '<button class="button secondary" type="button" data-notify-test="email">Проверить email</button>' : ""}</div><h3>Последние попытки доставки</h3>${d.events.map(e => `<p>${esc(e.text)} · ${esc(e.channel)} · ${{ pending: "В очереди", sending: "Отправляем", sent: "Принято сервисом доставки", failed: "Доставка не подтверждена", skipped: "Не отправлено: событие или настройки изменились" }[e.state]}</p>`).join("") || "<p>Попыток пока нет.</p>"}<p class="small">Статус «Принято сервисом» не означает, что сообщение прочитано. Проверка канала доступна раз в 5 минут. Ключи отправки настраиваются владельцем на сервере.</p>`;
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
      const ready = [];
      if (d.configured.email && d.verifiedEmail)
        ready.push(["email", "Email: " + d.verifiedEmail]);
      if (d.configured.telegram && p.telegramLinked)
        ready.push(["telegram", "Telegram"]);
      host.innerHTML =
        "<h3>Подтверждение и напоминание</h3>" +
        (channels.length
          ? "<p>Уведомления включены: " +
            channels.join(" и ") +
            ". После согласования придёт подтверждение" +
            (p.hourBefore
              ? ", за час — напоминание."
              : ". Напоминание за час сейчас выключено.") +
            "</p>"
          : ready.length
            ? '<label class="check-row"><input type="checkbox" name="bookingNotify"><span>Хочу автоматически получать подтверждение записи и напоминание за час. Разрешаю отправлять дату и время приёма выбранному сервису. Настройка сохранится для следующих визитов; её можно отключить.</span></label><label>Куда отправлять<select class="input" name="bookingNotifyChannel">' +
              ready
                .map(
                  ([value, label]) =>
                    '<option value="' + value + '">' + esc(label) + "</option>"
                )
                .join("") +
              "</select></label>"
            : "<p>Автоматическая доставка пока не подключена. Сначала настройте email или привяжите Telegram. Заявку можно отправить и без уведомлений.</p>") +
        '<button class="text-button" type="button" data-notify-open>Настройки уведомлений</button><p class="small">До согласования сообщение означает только получение заявки. «Вы записаны» приходит после подтверждения клиникой.</p>';
      host._notificationData = d;
    } catch {
      if (host.isConnected)
        host.innerHTML =
          '<p>Не удалось проверить уведомления. Запись остаётся доступной.</p><button type="button" class="text-button" data-notify-open>Настроить уведомления</button>';
    }
  }
  async function beforeBooking(form) {
    const host = form.querySelector("[data-booking-notify]"),
      d = host?._notificationData;
    if (!form.elements.bookingNotify?.checked)
      return {
        enabled: !!(
          (d?.configured.email &&
            d?.preferences.emailEnabled &&
            d?.verifiedEmail) ||
          (d?.configured.telegram &&
            d?.preferences.telegramEnabled &&
            d?.preferences.telegramLinked)
        ),
        hour: d?.preferences.hourBefore,
      };
    const channel = form.elements.bookingNotifyChannel.value;
    try {
      await api("", "PUT", {
        emailEnabled: channel === "email",
        telegramEnabled: channel === "telegram",
        hourBefore: true,
        dayBefore: false,
        consent: true,
      });
      return { enabled: true, hour: true };
    } catch {
      return {
        warning:
          "Настройки не удалось сохранить. Откройте настройки доставки в форме записи.",
      };
    }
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
