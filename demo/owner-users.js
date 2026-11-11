(() => {
  "use strict";
  let dialog;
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
  async function api(path, body) {
    const r = await fetch("/api/owner/users" + path, {
      method: body ? "PUT" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Запрос не выполнен.");
    return d;
  }
  async function load(q = "") {
    const host = dialog.querySelector("[data-role-results]");
    host.textContent = "Загрузка…";
    try {
      const d = await api("?q=" + encodeURIComponent(q));
      if (!dialog.open) return;
      host.innerHTML = `${d.users.map(u => `<article class="owner-role-user"><strong>${esc(u.name || "Профиль ещё не заполнен")}</strong><p class="small">ID: ${esc(u.id)}</p>${u.role ? `<form data-owner-role="${esc(u.id)}"><label>Роль<select class="input" name="role"><option value="patient" ${u.role === "patient" ? "selected" : ""}>Пациент</option><option value="doctor" ${u.role === "doctor" ? "selected" : ""}>Врач</option></select></label><label>Причина изменения<input class="input" name="reason" minlength="3" maxlength="300" required></label><label class="check-row"><input name="confirmed" type="checkbox" required><span>Подтверждаю изменение. При переводе в пациента доступ врача к клиникам отзывается.</span></label><button class="button secondary">Сохранить роль</button><p role="status"></p></form>` : "<p>Пользователь ещё не выбрал роль при регистрации.</p>"}</article>`).join("") || "<p>Пользователей не найдено.</p>"}<h3>Последние изменения ролей</h3>${d.audit.map(a => `<p class="small">${esc(new Date(a.createdAt).toLocaleString("ru-RU"))} · ${esc(a.userId)} · ${esc(a.fromRole)} → ${esc(a.toRole)}<br>${esc(a.reason)}</p>`).join("") || "<p>Изменений пока нет.</p>"}`;
    } catch (e) {
      host.textContent = e.message;
    }
  }
  async function open() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "account-dialog smile-dialog";
      dialog.id = "owner-users-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () =>
        document.body.classList.remove("section-menu-open")
      );
    }
    dialog.innerHTML =
      '<button class="control account-close" data-users-close aria-label="Закрыть">×</button><h2 id="owner-users-title">Пользователи и роли</h2><p>Роль не подтверждает квалификацию. Связь врача с клиникой проверяется отдельно.</p><details><summary>Предпросмотр интерфейса</summary><p class="small">Только внешний вид кабинетов. Предпросмотр не открывает чужие медицинские данные.</p><button class="button secondary" data-role-preview="patient">Кабинет пациента</button><button class="button secondary" data-role-preview="doctor">Кабинет врача</button></details><form data-owner-search><label>Имя или полный ID<input class="input" name="q" maxlength="80"></label><button class="button secondary">Найти</button></form><div data-role-results></div>';
    dialog.setAttribute("aria-labelledby", "owner-users-title");
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    await load();
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-owner-users")) open();
    if (b.hasAttribute("data-users-close")) dialog.close();
    if (b.hasAttribute("data-role-preview")) {
      try {
        await window.DentalDemo.previewRole(b.dataset.rolePreview);
        dialog.close();
        document.getElementById("account-dialog")?.close();
      } catch (err) {
        dialog.querySelector("[data-role-results]").textContent = err.message;
      }
    }
  });
  document.addEventListener("submit", async e => {
    const f = e.target;
    if (f.matches("[data-owner-search]")) {
      e.preventDefault();
      load(new FormData(f).get("q"));
    }
    if (f.matches("[data-owner-role]")) {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f)),
        b = f.querySelector("button");
      b.disabled = true;
      try {
        await api("/" + f.dataset.ownerRole + "/role", {
          role: v.role,
          reason: v.reason,
          confirmed: v.confirmed === "on",
        });
        if (window.DentalAccount?.current()?.id === f.dataset.ownerRole)
          await window.DentalAccount.refresh();
        f.querySelector("[role=status]").textContent =
          "Роль сохранена. Изменение записано в журнал.";
      } catch (err) {
        f.querySelector("[role=status]").textContent = err.message;
      } finally {
        b.disabled = false;
      }
    }
  });
  function mount() {
    for (const host of document.querySelectorAll("[data-owner-dashboard]"))
      if (
        host.querySelector("h3") &&
        !host.querySelector("[data-owner-users]")
      ) {
        const b = document.createElement("button");
        b.className = "button secondary";
        b.type = "button";
        b.dataset.ownerUsers = "";
        b.textContent = "Пользователи · Роли · Журнал";
        host.append(b);
      }
  }
  new MutationObserver(mount).observe(document.body, {
    childList: true,
    subtree: true,
  });
  document.addEventListener("dental-account-logout", () => dialog?.close());
  mount();
})();
