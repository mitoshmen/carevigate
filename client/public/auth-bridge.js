(() => {
  "use strict";
  const api = window.DentalXApi;
  const standalone = Boolean(window.DENTALX_STANDALONE) || location.protocol === 'file:';
  const requestJSON = (...args) => {
    if (!api) return Promise.reject(new Error('Не загрузился модуль подключения. Обновите страницу сайта.'));
    return api.requestJSON(...args);
  };


  const host = document.createElement("div");
  host.id = "dentalx-auth-widget";
  (document.querySelector('.hdr-right') || document.body).appendChild(host);
  if(document.querySelector('.hdr-right')) {
    Object.assign(host.style,{position:'relative',top:'auto',right:'auto',flex:'0 0 auto',zIndex:'10020'});
  }
  const root = host.attachShadow({ mode: "open" });

  const css = document.createElement("style");
  css.textContent = `
    :host{all:initial;position:fixed;z-index:2147483000;top:12px;right:14px;color:var(--text,#f2ede2);font:14px var(--sans,Arial,sans-serif)}
    *{box-sizing:border-box}
    .toggle{border:1px solid var(--border2,#66563d);background:var(--card,#242019);color:var(--text,#f2ede2);padding:10px 14px;border-radius:999px;font:600 13px Inter,Arial,sans-serif;cursor:pointer;box-shadow:0 8px 26px #0005;display:flex;align-items:center;gap:8px}
    .toggle:hover{border-color:#e8a33d}
    .panel{position:absolute;right:0;top:48px;width:min(360px,calc(100vw - 28px));max-height:min(78vh,620px);overflow:auto;border:1px solid #514638;border-radius:18px;background:var(--panel-bg,#201d18);color:var(--text,#f2ede2);box-shadow:0 18px 52px #0009;padding:18px;display:none}
    .panel.open{display:block}
    h2{font:600 20px Georgia,serif;margin:0 0 6px;color:var(--text,#f2ede2)}
    p{margin:6px 0 14px;color:var(--muted,#b9ad98);line-height:1.5}
    .name{font-weight:600;color:#fff;margin-top:10px;overflow-wrap:anywhere}
    .email{font-size:12px;color:var(--muted,#b9ad98);overflow-wrap:anywhere}
    .provider{border-top:1px solid #443b30;padding:12px 0}
    .row{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .label{font-size:13px;color:var(--text,#f2ede2);font-weight:600}
    .status{font-size:12px;color:#9c927f;margin-top:3px}
    .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}
    .action{border:1px solid var(--border2,#66563d);background:var(--card,#30291f);color:var(--text,#f2ede2);border-radius:10px;padding:9px 11px;font:600 12px Inter,Arial,sans-serif;cursor:pointer}
    .action.primary{background:var(--accent,#d89129);border-color:var(--accent,#d89129);color:#101b2a}
    .action.danger{border-color:#76504b;color:#ffd7ce}
    .action:disabled{opacity:.45;cursor:not-allowed}
    .message{min-height:18px;margin-top:10px;color:#f1c77c;font-size:12px;line-height:1.45}
    .foot{margin-top:12px;padding-top:10px;border-top:1px solid #443b30;color:#9e9585;font-size:11px;line-height:1.45}
    .close{float:right;border:0;background:transparent;color:var(--muted,#b9ad98);font-size:20px;cursor:pointer;padding:0 0 6px 10px}
    @media(max-width:520px){:host{top:8px;right:8px}.panel{position:fixed;top:72px;right:8px}.toggle{padding:9px 12px;font-size:12px}.panel{top:44px}}
  `;
  root.append(css);
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <button class="toggle" type="button" aria-expanded="false">◉ <span>Мой аккаунт</span></button>
    <section class="panel" aria-label="Настройки аккаунта">
      <button class="close" type="button" aria-label="Закрыть">×</button>
      <h2>Аккаунт Dental-X AI</h2>
      <p class="intro">Войдите, чтобы связать Google и Telegram с одним профилем.</p>
      <div class="account"></div>
      <div class="providers"></div>
      <div class="message" role="status" aria-live="polite"></div>
      <div class="foot">Вход подтверждается на сервере. Email не используется для автоматического объединения аккаунтов.</div>
    </section>`;
  root.append(wrapper);

  const toggle = root.querySelector(".toggle");
  const panel = root.querySelector(".panel");
  const close = root.querySelector(".close");
  const intro = root.querySelector(".intro");
  const account = root.querySelector(".account");
  const providers = root.querySelector(".providers");
  const message = root.querySelector(".message");
  let authStatus = standalone ? 'standalone' : 'loading';
  let providerConfig = { google: false, telegram: false };
  let user = null;
  let recentAuthentication = false;
  let busy = false;
  let telegramChallenge = null;
  let telegramChallengeEpoch = 0;
  let telegramSdkReady = false;

  function loadTelegramSdk() {
    if (window.Telegram?.Login?.auth) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://oauth.telegram.org/js/telegram-login.js?3";
      script.async = true;
      script.onload = () => window.Telegram?.Login?.auth ? resolve() : reject(new Error("telegram_sdk_unavailable"));
      script.onerror = () => reject(new Error("telegram_sdk_load_failed"));
      document.head.append(script);
    });
  }

  let telegramSdkPromise = null;
  async function ensureTelegramSdk() {
    if (!telegramSdkPromise) telegramSdkPromise = loadTelegramSdk().catch(error => {telegramSdkPromise=null;throw error;});
    await telegramSdkPromise;
    telegramSdkReady = true;
  }


  function showMessage(text) {
    message.textContent = text || "";
  }

  function canStartTelegram(intent) {
    return providerConfig.telegram && telegramSdkReady && !busy && telegramChallenge?.intent === intent && Date.now() < telegramChallenge.expiresAt;
  }

  async function prepareTelegramChallenge(intent) {
    const epoch = ++telegramChallengeEpoch;
    telegramChallenge = null;
    render();
    try {
      const result = await requestJSON("/api/auth/telegram/sdk/start", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent }),
        cache: "no-store",
      }, value => typeof value.nonce === 'string' && value.nonce.length > 0 && typeof value.clientId === 'string' && value.clientId.length > 0);
      if (epoch !== telegramChallengeEpoch) return;
      telegramChallenge = { intent, nonce: result.nonce, clientId: result.clientId, expiresAt: Date.now() + 9 * 60 * 1000 };
      const challenge = telegramChallenge;
      window.setTimeout(() => {
        if (telegramChallenge === challenge) prepareTelegramChallenge(intent);
      }, 8 * 60 * 1000);
    } catch (error) {
      if (epoch === telegramChallengeEpoch) showMessage(error instanceof Error ? error.message : "Не удалось подготовить вход через Telegram.");
    }
    if (epoch === telegramChallengeEpoch) render();
  }

  async function startTelegramAuth(intent) {
    if (!canStartTelegram(intent)) {
      showMessage("Подготавливаю безопасный вход Telegram. Подождите немного и нажмите ещё раз.");
      return;
    }
    const challenge = telegramChallenge;
    const telegramLogin = window.Telegram?.Login?.auth;
    if (typeof telegramLogin !== "function") {
      telegramSdkReady = false;
      showMessage("Модуль Telegram недоступен. Обновите страницу и повторите.");
      render();
      return;
    }
    busy = true;
    render();
    let callbackHandled = false;
    try {
      telegramLogin.call(window.Telegram.Login, {
        client_id: Number(challenge.clientId),
        scope: ["profile"],
        nonce: challenge.nonce,
        lang: "ru",
      }, async result => {
        if (callbackHandled) return;
        callbackHandled = true;
        if (!result || result.error || typeof result.id_token !== "string") {
          busy = false;
          const providerError = typeof result?.error === "string"
            ? result.error.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100)
            : "";
          showMessage(providerError ? `Ответ Telegram: ${providerError}` : "Вход через Telegram отменён или не завершён.");
          await prepareTelegramChallenge(intent);
          return;
        }
        telegramChallenge = null;
        try {
          const completion = await requestJSON("/api/auth/telegram/sdk/complete", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ intent, idToken: result.id_token }),
            cache: "no-store",
          }, value => ['linked', 'reauthenticated', 'success'].includes(value.status));
          busy = false;
          await refresh();
          showMessage(completion.status === "linked" ? "Telegram привязан к текущему аккаунту." : completion.status === "reauthenticated" ? "Вход через Telegram подтверждён." : "Вход через Telegram выполнен.");
        } catch (error) {
          busy = false;
          showMessage(error instanceof Error ? error.message : "Не удалось подтвердить Telegram.");
          await refresh();
        }
      });
    } catch {
      busy = false;
      showMessage("Не удалось открыть подтверждение Telegram. Повторите попытку.");
      await prepareTelegramChallenge(intent);
    }
  }

  function navigateToProvider(provider, intent) {
    if (!providerConfig[provider]) {
      showMessage("Этот способ входа ещё не настроен владельцем сайта.");
      return;
    }
    if (busy) return;
    busy = true;
    const target = `${window.location.origin}/api/auth/${provider}/start?intent=${encodeURIComponent(intent)}`;
    try {
      window.top.location.assign(target);
    } catch {
      window.location.assign(target);
    }
  }

  function button(text, action, className = "action") {
    const element = document.createElement("button");
    element.type = "button";
    element.className = className;
    element.textContent = text;
    element.addEventListener("click", action);
    return element;
  }

  function render() {
    account.replaceChildren();
    providers.replaceChildren();
    const providerList = ["google", "telegram"];

    if (!user) {
      intro.textContent = "Войдите через Google или Telegram. Позже можно привязать второй способ входа в этом же профиле.";
      const loginPanel = document.createElement("div");
      for (const provider of providerList) {
        const label = provider === "google" ? "Продолжить с Google" : "Продолжить с Telegram";
        const action = button(label, () => provider === "telegram" ? startTelegramAuth("login") : navigateToProvider(provider, "login"), "action primary");
        action.disabled = provider === "telegram" ? !canStartTelegram("login") : !providerConfig[provider];
        action.style.width = "100%";
        action.style.marginTop = "8px";
        loginPanel.append(action);
      }
      providers.append(loginPanel);
      if (authStatus === 'standalone') {
        showMessage('Это файл для просмотра интерфейса. Вход доступен только на опубликованном сайте с подключённым сервером.');
      } else if (authStatus === 'loading') {
        showMessage('Проверяем подключение к серверу аккаунтов…');
      } else if (authStatus === 'ready' && !providerConfig.google && !providerConfig.telegram) {
        showMessage('Вход Google и Telegram пока не подключён владельцем сайта. Это не ошибка вашего аккаунта.');
      }
      return;
    }

    intro.textContent = "Управляйте способами входа. Привязка не объединяет профили автоматически.";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = user.displayName || "Пользователь Dental-X AI";
    account.append(name);
    const identityByProvider = new Map(user.identities.map(identity => [identity.provider, identity]));

    for (const provider of providerList) {
      const linked = identityByProvider.has(provider);
      const identity = identityByProvider.get(provider);
      const section = document.createElement("div");
      section.className = "provider";
      const row = document.createElement("div");
      row.className = "row";
      const title = document.createElement("div");
      title.className = "label";
      title.textContent = provider === "google" ? "Google" : "Telegram";
      const status = document.createElement("div");
      status.className = "status";
      status.textContent = linked ? `Привязан${identity.email ? ` · ${identity.email}` : ""}` : providerConfig[provider] ? "Не привязан" : "Провайдер не настроен";
      row.append(title);
      section.append(row, status);

      const actions = document.createElement("div");
      actions.className = "actions";
      if (!linked) {
        const link = button("Привязать", () => provider === "telegram" ? startTelegramAuth("link") : navigateToProvider(provider, "link"), "action primary");
        link.disabled = provider === "telegram" ? !canStartTelegram("link") : !providerConfig[provider];
        actions.append(link);
      } else {
        const reauth = button("Подтвердить вход", () => provider === "telegram" ? startTelegramAuth("reauth") : navigateToProvider(provider, "reauth"));
        reauth.disabled = provider === "telegram" ? !canStartTelegram("reauth") : !providerConfig[provider];
        actions.append(reauth);
        const unlink = button("Отвязать", async () => {
          if (user.identities.length < 2) {
            showMessage("Нельзя отвязать последний способ входа.");
            return;
          }
          if (!recentAuthentication) {
            showMessage("Сначала нажмите «Подтвердить вход» у этого провайдера, затем повторите отвязку.");
            return;
          }
          unlink.disabled = true;
          try {
            await requestJSON(`/api/auth/identities/${provider}/unlink`, { method: "POST", credentials: "same-origin" }, value => value.ok === true);
            await refresh();
            showMessage("Способ входа отвязан.");
          } catch (error) {
            showMessage(error instanceof Error ? error.message : "Не удалось отвязать аккаунт.");
          } finally {
            unlink.disabled = false;
          }
        }, "action danger");
        unlink.disabled = user.identities.length < 2 || !recentAuthentication;
        actions.append(unlink);
      }
      section.append(actions);
      providers.append(section);
    }

    const logout = button("Выйти", async () => {
      logout.disabled = true;
      try {
        await requestJSON("/api/auth/logout", { method: "POST", credentials: "same-origin" }, value => value.ok === true);
        await refresh();
        showMessage("Вы вышли из аккаунта.");
      } catch (error) {
        showMessage(error instanceof Error ? error.message : "Не удалось завершить сессию.");
      } finally {
        logout.disabled = false;
      }
    }, "action");
    providers.append(logout);
  }

  async function refresh() {
    if (standalone) {authStatus='standalone';render();return;}
    try {
      const [config, result] = await Promise.all([
        requestJSON('/api/auth/providers', {cache:'no-store', credentials:'same-origin'}, value => typeof value.google === 'boolean' && typeof value.telegram === 'boolean'),
        requestJSON('/api/auth/me', {cache:'no-store', credentials:'same-origin'}, value => value.user === null || (value.user && typeof value.user.id === 'string' && Array.isArray(value.user.identities) && value.user.identities.every(identity => identity && ['google','telegram'].includes(identity.provider)))),
      ]);
      providerConfig = config;
      user = result.user;
      recentAuthentication = result.recentAuthentication === true;
      authStatus='ready';
      showMessage('');render();
      if (providerConfig.telegram) {
        await ensureTelegramSdk();
        const intent = !user ? 'login' : user.identities.some(identity => identity.provider === 'telegram') ? 'reauth' : 'link';
        await prepareTelegramChallenge(intent);
      } else {telegramChallenge=null;render();}
    } catch (error) {
      authStatus='error';user=null;providerConfig={google:false,telegram:false};telegramChallenge=null;render();
      showMessage(error instanceof Error ? error.message : 'Сервер аккаунтов недоступен. Попробуйте позже.');
    }
  }

  toggle.addEventListener("click", () => {
    const open = !panel.classList.contains("open");
    panel.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open) refresh();
  });
  close.addEventListener("click", () => {
    panel.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
  });

  // Replace only the old Google/Telegram button actions; keep every other legacy feature intact.
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const clicked = target?.closest("#tgFallbackBtn, .social-auth .social-btn.google");
    if (!clicked) return;
    const provider = clicked.id === "tgFallbackBtn" ? "telegram" : "google";
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!providerConfig[provider]) {
      if (!panel.classList.contains("open")) {
        panel.classList.add("open");
        toggle.setAttribute("aria-expanded", "true");
      }
      if (standalone) showMessage('Это файл интерфейса. Откройте опубликованный сайт для входа.');
      else if (authStatus !== 'ready') showMessage('Не удалось подключиться к серверу аккаунтов. Обновите страницу сайта.');
      else showMessage('Этот способ входа пока не подключён владельцем сайта.');
      return;
    }
    if (provider === "telegram") {
      if (!panel.classList.contains("open")) {
        panel.classList.add("open");
        toggle.setAttribute("aria-expanded", "true");
      }
      showMessage("Для Telegram используйте кнопку входа или привязки в панели аккаунта.");
      refresh();
      return;
    }
    navigateToProvider(provider, "login");
  }, true);

  const params = new URLSearchParams(window.location.search);
  const state = params.get("auth");
  const providerName = params.get("provider") === "telegram" ? "Telegram" : "Google";
  const reason = params.get("reason");
  if (state) {
    panel.classList.add("open");
    toggle.setAttribute("aria-expanded", "true");
  }
  if (state === "success") showMessage("Вход выполнен.");
  if (state === "linked") showMessage("Способ входа привязан к текущему аккаунту.");
  if (state === "reauthenticated") showMessage("Повторный вход подтверждён. Теперь можно выполнить отвязку.");
  if (state === "cancelled") showMessage("Вход отменён.");
  if (state === "error" && reason === "identity_conflict") showMessage(`Этот ${providerName} уже связан с другим профилем. Войдите в тот профиль и отвяжите его там.`);
  else if (state === "error") showMessage(`Не удалось выполнить вход через ${providerName}. Проверьте настройки и попробуйте ещё раз.`);

  refresh();
})();
