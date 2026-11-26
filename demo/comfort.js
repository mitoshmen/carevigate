(() => {
  "use strict";
  const key = "emqadam_comfort_v1",
    defaults = { largeText: false, reducedMotion: false, stepFree: false };
  let settings = { ...defaults },
    dialog;
  const tr = (ru, en, kk) =>
    ({ ru, en, kk })[window.DentalDemo?.getState().lang || "ru"] || ru;
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    for (const k of Object.keys(defaults))
      if (typeof raw[k] === "boolean") settings[k] = raw[k];
  } catch {}
  function apply() {
    document.documentElement.dataset.eqText = settings.largeText
      ? "large"
      : "normal";
    document.documentElement.dataset.eqMotion = settings.reducedMotion
      ? "reduced"
      : "system";
    document.dispatchEvent(
      new CustomEvent("emqadam-comfort-change", { detail: { ...settings } })
    );
  }
  function save() {
    apply();
    try {
      localStorage.setItem(key, JSON.stringify(settings));
      return true;
    } catch {
      return false;
    }
  }
  function open() {
    document.getElementById("section-menu")?.close();
    document.body.classList.remove("section-menu-open");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "account-dialog eq-comfort";
      dialog.setAttribute("aria-labelledby", "eq-comfort-title");
      document.body.append(dialog);
    }
    dialog.innerHTML = `<div class="card-head"><h2 id="eq-comfort-title">${tr("Удобство чтения", "Reading comfort", "Оқу ыңғайлылығы")}</h2><button class="control" type="button" data-eq-comfort-close aria-label="${tr("Закрыть", "Close", "Жабу")}">×</button></div><p>${tr("Настройки действуют на этом устройстве. Медицинские данные здесь не сохраняются.", "These preferences apply on this device. No medical data is stored here.", "Баптаулар осы құрылғыға қолданылады. Мұнда медициналық деректер сақталмайды.")}</p><form class="eq-form"><label class="eq-check-item"><input type="checkbox" name="largeText" ${settings.largeText ? "checked" : ""}><span>${tr("Крупный текст и подписи кнопок", "Larger text and button labels", "Үлкен мәтін және батырма жазулары")}</span></label><label class="eq-check-item"><input type="checkbox" name="reducedMotion" ${settings.reducedMotion ? "checked" : ""}><span>${tr("Меньше анимаций", "Reduce animations", "Анимацияларды азайту")}</span></label><label class="eq-check-item"><input type="checkbox" name="stepFree" ${settings.stepFree ? "checked" : ""}><span>${tr("Предпочитать маршруты без лестниц", "Prefer routes without stairs", "Баспалдақсыз бағыттарды таңдау")}</span></label><p class="small">${tr("Маршрут без лестниц возможен только при наличии подходящего прохода. Работу лифта уточняйте у сотрудников.", "Step-free routes require suitable connections. Check lift availability with staff.", "Баспалдақсыз бағыт тиісті өткел болғанда ғана мүмкін. Лифт жұмысын қызметкерден нақтылаңыз.")}</p><button class="button secondary" type="button" data-eq-comfort-reset>${tr("Сбросить настройки", "Reset preferences", "Баптауларды қалпына келтіру")}</button><p class="small" data-eq-comfort-status role="status"></p></form>`;
    dialog.querySelector("[data-eq-comfort-close]").onclick = () =>
      dialog.close();
    dialog.querySelector("form").onchange = e => {
      if (!Object.hasOwn(defaults, e.target.name)) return;
      settings[e.target.name] = e.target.checked;
      const persisted = save();
      dialog.querySelector("[data-eq-comfort-status]").textContent = persisted
        ? tr(
            "Настройки сохранены на устройстве.",
            "Preferences saved on this device.",
            "Баптаулар құрылғыда сақталды."
          )
        : tr(
            "Настройки применены до закрытия страницы: браузер не разрешил сохранение.",
            "Applied for this page: browser storage is unavailable.",
            "Баптаулар бет жабылғанша қолданылады: сақтау қолжетімсіз."
          );
    };
    dialog.querySelector("[data-eq-comfort-reset]").onclick = () => {
      settings = { ...defaults };
      save();
      open();
    };
    if (!dialog.open) dialog.showModal();
  }
  function mount() {
    const menu = document.querySelector("#section-menu .section-menu-grid");
    if (menu && !menu.querySelector("[data-eq-comfort-open]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.eqComfortOpen = "";
      const span = document.createElement("span"),
        title = document.createElement("strong"),
        sub = document.createElement("small");
      title.textContent = tr(
        "Удобство чтения",
        "Reading comfort",
        "Оқу ыңғайлылығы"
      );
      sub.textContent = tr(
        "Крупный текст, меньше анимаций, путь без лестниц",
        "Larger text, fewer animations, step-free routes",
        "Үлкен мәтін, аз анимация, баспалдақсыз бағыт"
      );
      span.append(title, sub);
      b.append(span);
      b.onclick = open;
      menu.append(b);
    }
  }
  apply();
  new MutationObserver(mount).observe(document.getElementById("app"), {
    childList: true,
    subtree: true,
  });
  window.EmQadamComfort = Object.freeze({ open, get: () => ({ ...settings }) });
  mount();
})();
