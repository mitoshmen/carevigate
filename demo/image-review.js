(() => {
  "use strict";
  const disclaimer =
    "Это автоматические наблюдения, а не диагноз. ИИ может ошибаться и пропускать изменения. Отсутствие замечаний не означает, что зубы здоровы. Покажите изображение стоматологу.";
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
  let generation = 0,
    controller = null,
    previewUrl = null;
  function clear() {
    generation++;
    controller?.abort();
    controller = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }
  async function prepare(file) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error(
        "Выберите JPG, PNG или WebP до 12 МБ. DICOM сначала экспортируйте в PNG."
      );
    const bitmap = await createImageBitmap(file);
    try {
      if (
        bitmap.width < 64 ||
        bitmap.height < 64 ||
        bitmap.width * bitmap.height > 12000000
      )
        throw Error(
          "Нужно изображение от 64×64 пикселей и не больше 12 Мп. Уменьшите копию снимка, сохранив оригинал для врача."
        );
      const ratio = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * ratio);
      canvas.height = Math.round(bitmap.height * ratio);
      canvas
        .getContext("2d")
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob || blob.size > 3 * 1024 * 1024)
        throw Error(
          "После подготовки изображение всё ещё больше 3 МБ. Выберите уменьшенную копию."
        );
      const encoded = await new Promise((resolve, reject) => {
        const f = new FileReader();
        f.onload = () => resolve(String(f.result).split(",")[1]);
        f.onerror = () => reject(Error("Не удалось подготовить файл."));
        f.readAsDataURL(blob);
      });
      return { blob, encoded, width: canvas.width, height: canvas.height };
    } finally {
      bitmap.close();
    }
  }
  function open(file) {
    clear();
    let dialog = document.getElementById("image-review-dialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "image-review-dialog";
      dialog.setAttribute("aria-labelledby", "image-review-title");
      dialog.addEventListener("close", () => {
        clear();
        dialog.replaceChildren();
      });
      document.body.append(dialog);
    }
    const current = generation;
    dialog.innerHTML = `<header class="image-review-heading"><div><span class="eyebrow">Dental X AI</span><h2 id="image-review-title">Наблюдения по изображению</h2></div><button type="button" class="icon-button" data-image-close aria-label="Закрыть">×</button></header><p class="image-review-note">${esc(disclaimer)}</p><p>При сильном отёке, затруднении дыхания или глотания не ждите ответа ИИ — обратитесь за экстренной помощью.</p><form id="image-review-form"><label>Тип изображения<select class="input" name="kind"><option value="photo">Обычное фото зубов</option><option value="panoramic">Панорамный рентген зубов</option></select></label><label data-image-engine-wrap hidden>Метод<select class="input" name="engine"><option value="detector">Импланты и реставрации · экспериментальная разметка</option><option value="visual">Визуальное описание ИИ</option><option value="tooth_mask">Авторазметка зубных областей · локально</option><option value="research_yolo">YOLO · исследовательская разметка</option></select></label><div data-image-input-fields><p class="small" data-image-method-note>Визуальное описание помогает составить вопросы врачу. Это не специализированная диагностика заболеваний зубов.</p><label>Изображение<input class="input" type="file" name="image" accept="image/jpeg,image/png,image/webp" required></label><p class="small">До 12 МБ и 12 Мп. Перед отправкой уберите ФИО, подписи и лицо — оставьте только нужную область. Метаданные файла удаляются при подготовке, но надписи внутри снимка остаются.</p><div class="image-review-preview" hidden><img alt="Предпросмотр выбранного изображения"><img class="image-review-mask" alt="Автоматическая маска предполагаемых зубных областей" hidden><svg aria-label="Исследовательские метки модели" hidden></svg><div class="image-pain-points"></div></div><fieldset class="image-pain-controls" hidden><legend>Где беспокоит — ваши отметки</legend><label><input type="checkbox" data-pain-mode>Отмечать место боли на изображении</label><p class="small">Включите и нажмите на нужное место. Эти оранжевые отметки сделаны вами, а не ИИ. По снимку нельзя определить, где болит. Можно поставить до 10 отметок.</p><button type="button" class="button secondary" data-pain-clear>Очистить отметки</button><label>Что беспокоит<textarea class="input" data-pain-note maxlength="600" placeholder="Например: болит при жевании второй день"></textarea></label><button type="button" class="button secondary" data-pain-download>Скачать мои жалобы</button><p data-pain-status role="status"></p><p class="small">Жалобы остаются в этом окне и не отправляются ИИ или врачу. При закрытии окна они удаляются.</p></fieldset><label class="image-review-consent"><input type="checkbox" name="consent" required>Разрешаю обработать своё изображение на сервере Dental X AI. Изображение и результат не сохраняются в аккаунте.</label><label class="image-review-consent" data-image-cloud-wrap><input type="checkbox" name="cloudConsent" required>Согласен передать подготовленное изображение сервису Google AI для визуального описания. Не загружаю чужие данные без разрешения. <a href="./privacy.html" target="_blank" rel="noopener">Политика конфиденциальности</a></label><button class="button full" type="submit" disabled>Получить наблюдения</button></div></form><section data-panorama-detector hidden aria-label="Разметка панорамного рентгена"></section><p data-image-status role="status" aria-live="polite"></p><section data-image-result hidden></section>`;
    if (!dialog.open) dialog.showModal();
    const form = dialog.querySelector("form"),
      kind = form.elements.kind,
      engine = form.elements.engine,
      submit = form.querySelector("[type=submit]"),
      status = dialog.querySelector("[data-image-status]"),
      result = dialog.querySelector("[data-image-result]"),
      preview = dialog.querySelector(".image-review-preview"),
      img = preview.querySelector("img"),
      svg = preview.querySelector("svg"),
      maskOverlay = preview.querySelector(".image-review-mask");
    const painControls = dialog.querySelector(".image-pain-controls"),
      painLayer = dialog.querySelector(".image-pain-points"),
      painMode = dialog.querySelector("[data-pain-mode]"),
      painStatus = dialog.querySelector("[data-pain-status]");
    let painPoints = [];
    function paintPain() {
      painLayer.replaceChildren();
      painPoints.forEach((point, i) => {
        const mark = document.createElement("span");
        mark.className = "image-pain-point";
        mark.style.left = `${point.x * 100}%`;
        mark.style.top = `${point.y * 100}%`;
        mark.textContent = String(i + 1);
        painLayer.append(mark);
      });
      painStatus.textContent = painPoints.length ? `Ваших отметок: ${painPoints.length}. Ориентир на изображении, не номер зуба.` : "Отметок пока нет.";
    }
    dialog.querySelector("[data-pain-download]").onclick = () => {
      const text = "Dental X AI — жалобы со слов пользователя, не результат ИИ\n" + dialog.querySelector("[data-pain-note]").value + "\n" + painPoints.map((point,i) => `Отметка ${i+1}: ${Math.round(point.x*100)}% слева, ${Math.round(point.y*100)}% сверху изображения. Не номер зуба.`).join("\n");
      const url = URL.createObjectURL(new Blob([text], {type:"text/plain;charset=utf-8"}));
      const a = document.createElement("a"); a.href = url; a.download = "Dental-X-AI-my-complaints.txt"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    painMode.onchange = () => preview.classList.toggle("pain-marking", painMode.checked);
    dialog.querySelector("[data-pain-clear]").onclick = () => { painPoints = []; paintPain(); };
    preview.addEventListener("click", e => {
      if (!painMode.checked || !prepared || painPoints.length >= 10) return;
      const box = img.getBoundingClientRect();
      if (!box.width || !box.height) return;
      painPoints.push({x: Math.max(0, Math.min(1, (e.clientX-box.left)/box.width)), y: Math.max(0, Math.min(1, (e.clientY-box.top)/box.height))});
      paintPain();
    });
    let prepared = null,
      selection = 0,
      yoloEnabled = false,
      toothEnabled = false,
      engineChosen = false,
      lastText = "";
    dialog.querySelector("[data-image-close]").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      const host=dialog.querySelector("[data-panorama-detector]");
      const details=host?.querySelector("details");
      if(details) details.open=false;
      host?.replaceChildren();
    }, {once:true});
    function update(resetSelection = true) {
      const detector = kind.value === "panoramic" && engine.value === "detector";
      dialog.querySelector("[data-image-input-fields]").hidden = detector;
      const detectorHost = dialog.querySelector("[data-panorama-detector]");
      detectorHost.hidden = !detector;
      if (detector) {
        window.DentalOwnerDetector?.mount(detectorHost, {audience:"user"});
        const details = detectorHost.querySelector("details");
        if (details) details.open = true;
      } else {
        const details = detectorHost.querySelector("details");
        if (details) details.open = false;
      }
      const yolo =
        kind.value === "panoramic" &&
        engine.value === "research_yolo" &&
        yoloEnabled;
      dialog.querySelector("[data-image-engine-wrap]").hidden = !(
        kind.value === "panoramic"
      );
      if (kind.value !== "panoramic") engine.value = "visual";
      const tooth =
        kind.value === "panoramic" &&
        engine.value === "tooth_mask" &&
        toothEnabled;
      const local = yolo || tooth;
      const toothOption = engine.querySelector('[value="tooth_mask"]');
      toothOption.disabled = !toothEnabled;
      toothOption.hidden = !toothEnabled;
      const researchOption = engine.querySelector('[value="research_yolo"]');
      researchOption.disabled = !yoloEnabled;
      researchOption.hidden = !yoloEnabled;
      dialog.querySelector("[data-image-cloud-wrap]").hidden = local;
      form.elements.cloudConsent.required = !local;
      if (resetSelection) {
        form.elements.consent.checked = false;
        form.elements.cloudConsent.checked = false;
      }
      dialog.querySelector("[data-image-method-note]").textContent = tooth
        ? "Модель выделит предполагаемые зубные области на панорамном рентгене. Обработка проходит на сервере Dental X AI без отправки снимка в Google. Это не поиск заболеваний и не диагноз. Для рамок имплантов и реставраций выберите соответствующий метод."
        : yolo
          ? "Исследовательская модель обучалась на панорамных рентгенах. Метки требуют проверки врачом. Показатель score — оценка модели, не вероятность заболевания. Коммерческие права на эти веса не подтверждены."
          : "Визуальное описание помогает составить вопросы врачу. Это не специализированная диагностика заболеваний зубов. Рамки отдельных зубов этот метод не строит.";
      if (resetSelection) {
        result.hidden = true;
        maskOverlay.hidden = true;
        maskOverlay.removeAttribute("src");
        svg.setAttribute("hidden", "");
        status.textContent = "";
      }
    }
    kind.onchange = () => {
      engineChosen = false;
      engine.value =
        kind.value === "panoramic" ? "detector" : "visual";
      update(true);
    };
    engine.onchange = () => {
      engineChosen = true;
      update(true);
    };
    fetch("/api/dental/image-review/config", { cache: "no-store" })
      .then(r => (r.ok ? r.json() : {}))
      .then(c => {
        if (current !== generation) return;
        yoloEnabled = c.yoloResearchEnabled === true;
        toothEnabled = c.toothMaskEnabled === true;
        if (
          kind.value === "panoramic" &&
          !engineChosen &&
          !form.elements.consent.checked &&
          !form.elements.cloudConsent.checked
        ) {
          engine.value = "detector";
        }
        update(false);
      })
      .catch(() => {});
    async function choose(f) {
      const epoch = ++selection;
      painPoints = [];
      paintPain();
      painControls.hidden = true;
      painMode.checked = false;
      preview.classList.remove("pain-marking");
      dialog.querySelector("[data-pain-note]").value = "";
      prepared = null;
      submit.disabled = true;
      result.hidden = true;
      maskOverlay.hidden = true;
      maskOverlay.removeAttribute("src");
      svg.setAttribute("hidden", "");
      status.textContent = "Подготавливаем изображение на вашем устройстве…";
      try {
        const p = await prepare(f);
        if (current !== generation || epoch !== selection) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(p.blob);
        img.src = previewUrl;
        preview.hidden = false;
        painControls.hidden = false;
        prepared = p;
        submit.disabled = false;
        status.textContent =
          "Изображение подготовлено. Оно ещё не отправлено на сервер.";
      } catch (e) {
        if (current === generation) {
          status.textContent = e.message || "Не удалось открыть изображение.";
          preview.hidden = true;
        }
      }
    }
    form.elements.image.onchange = () => {
      if (form.elements.image.files[0]) choose(form.elements.image.files[0]);
    };
    if (file) {
      form.elements.image.required = false;
      choose(file);
    }
    form.onsubmit = async e => {
      e.preventDefault();
      if (!prepared || !form.reportValidity()) return;
      if (window.DENTALX_DEMO_SINGLE_FILE) {
        status.textContent =
          "Для обработки откройте опубликованный сайт и войдите в аккаунт.";
        return;
      }
      controller = new AbortController();
      const active = controller;
      submit.disabled = true;
      kind.disabled = true;
      engine.disabled = true;
      form.elements.image.disabled = true;
      result.hidden = true;
      status.textContent = ["research_yolo", "tooth_mask"].includes(
        engine.value
      )
        ? "Модель ищет участки для проверки. Это может занять несколько секунд…"
        : "ИИ рассматривает изображение. Обычно это занимает до минуты…";
      try {
        const response = await fetch("/api/dental/image-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: kind.value,
            engine: engine.value,
            imageBase64: prepared.encoded,
            consent: form.elements.consent.checked,
            cloudConsent: form.elements.cloudConsent.checked,
            language: document.documentElement.lang || "ru",
          }),
          signal: active.signal,
        });
        const data = await response.json();
        if (current !== generation) return;
        if (!response.ok) {
          status.textContent = data.error || "Не удалось получить результат.";
          if (response.status === 401) {
            const b = document.createElement("button");
            b.className = "button secondary";
            b.type = "button";
            b.textContent = "Войти через Google или Telegram";
            b.onclick = () => {
              dialog.close();
              window.DentalAccount.open();
            };
            status.append(document.createElement("br"), b);
          }
          return;
        }
        const list = (title, items) =>
          items?.length
            ? `<h3>${esc(title)}</h3><ul>${items.map(s => `<li>${esc(s)}</li>`).join("")}</ul>`
            : "";
        let body = "";
        maskOverlay.hidden = true;
        maskOverlay.removeAttribute("src");
        if (data.engine === "tooth_mask") {
          svg.setAttribute("hidden", "");
          if (
            data.maskAvailable &&
            typeof data.maskBase64 === "string" &&
            /^[A-Za-z0-9+/]+={0,2}$/.test(data.maskBase64)
          ) {
            maskOverlay.src = "data:image/png;base64," + data.maskBase64;
            maskOverlay.hidden = false;
            body =
              "<h3>Автоматическая маска</h3><p>Голубым подсвечены области, которые модель отнесла к зубным структурам. Часть зубов может быть пропущена, а фон — выделен ошибочно. Это не подсчёт зубов.</p><p class='small'>Расшифровка: голубой — предполагаемые зубные структуры; оранжевые точки — ваши отметки боли, а не результат ИИ. Этот режим не определяет кариес или импланты.</p>";
          } else
            body =
              "<h3>Маска не получилась</h3><p>Модель не выделила пригодные зубные области. Это ничего не говорит о здоровье зубов; покажите исходный снимок врачу.</p>";
          body +=
            "<p>" +
            esc(data.limitations) +
            '</p><details><summary>Модель и открытые лицензии</summary><p>ToothMask v1 обучена в проекте с нуля на открытых панорамных снимках Abdi и Kasaei (CC BY 4.0) и разметке Helli и Hamamcı (GPL-3.0). Код обучения и собственные веса опубликованы с GPL-3.0.</p><a href="https://github.com/mitoshmen/dentalx-ai-update/blob/main/docs/TOOTH-MASK-MODEL.md" target="_blank" rel="noopener noreferrer">Источники, условия и результаты проверки модели</a></details>';
        } else if (Array.isArray(data.detections)) {
          const ds = data.detections.filter(b =>
            [b.x1, b.y1, b.x2, b.y2, b.conf].every(Number.isFinite)
          );
          svg.setAttribute(
            "viewBox",
            `0 0 ${Number(data.width)} ${Number(data.height)}`
          );
          svg.innerHTML = ds
            .map(
              (b, i) =>
                `<g><rect x="${b.x1}" y="${b.y1}" width="${Math.max(0, b.x2 - b.x1)}" height="${Math.max(0, b.y2 - b.y1)}"/><text x="${b.x1 + 4}" y="${b.y1 + 20}">${i + 1}</text></g>`
            )
            .join("");
          svg.toggleAttribute("hidden", !ds.length);
          body = ds.length
            ? list(
                "Участки для обсуждения с врачом",
                ds.map(
                  (_, i) =>
                    `Область №${i + 1}: автоматическая метка, требующая проверки.`
                )
              )
            : "<p>Модель не поставила меток выше выбранного порога. Это не исключает заболевания или другие изменения.</p>";
          body += `<details><summary>Технические категории модели</summary>${list(
            "Служебные метки — не клинический вывод",
            ds.map(
              (b, i) =>
                `№${i + 1}: ${b.label}; score ${Number(b.conf).toFixed(3)} (не вероятность болезни)`
            )
          )}<p>Порог score 0.35, NMS IoU 0.45. Модель не прошла клиническую проверку на ваших снимках.</p></details>`;
        } else {
          svg.setAttribute("hidden", "");
          body =
            data.isDentalImage === false
              ? "<p>Не удалось подтвердить подходящий тип изображения. Выберите крупный план зубов или панорамный рентген.</p>"
              : data.quality === "unusable"
                ? "<p>Качества недостаточно для содержательного описания. Попробуйте более чёткое изображение.</p>"
                : `<p>Пригодность для описания: ${data.quality === "limited" ? "есть ограничения качества" : "изображение читается, но это не оценка здоровья"}.</p>`;
          body +=
            list("Видимые особенности", data.observations) +
            list("Ограничения", data.limitations) +
            list("Что спросить у стоматолога", data.questions);
        }
        result.innerHTML = `<h3>Результат</h3><p class="image-review-note">${esc(data.disclaimer || disclaimer)}</p><p class="small">Метод: ${esc(data.method)}</p>${body}<button class="button secondary" type="button" data-image-download>Скачать заметки</button><button class="button secondary" type="button" data-clinic-finder>Найти стоматолога и маршрут</button>`;
        result.hidden = false;
        status.textContent =
          "Наблюдения готовы. Изображение не добавлено в аккаунт.";
        lastText =
          "Dental X AI — автоматические наблюдения\n" +
          new Date().toLocaleString("ru-RU") +
          "\n" +
          disclaimer +
          "\n\n" +
          result.innerText.replace("Скачать заметки", "");
        result.querySelector("[data-image-download]").onclick = () => {
          const url = URL.createObjectURL(
            new Blob([lastText + "\n\nЖалобы со слов пользователя (не результат ИИ):\n" + dialog.querySelector("[data-pain-note]").value + "\n" + painPoints.map((p,i)=>`Отметка ${i+1}: ${Math.round(p.x*100)}% слева, ${Math.round(p.y*100)}% сверху изображения (не номер зуба)`).join("\n")], { type: "text/plain;charset=utf-8" })
          );
          const a = document.createElement("a");
          a.href = url;
          a.download = "Dental-X-AI-observations.txt";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
      } catch (e) {
        if (current === generation && e.name !== "AbortError")
          status.textContent =
            "Не удалось получить ответ. Проверьте соединение и повторите.";
      } finally {
        if (current === generation) {
          submit.disabled = false;
          kind.disabled = false;
          engine.disabled = false;
          form.elements.image.disabled = false;
        }
        if (controller === active) controller = null;
      }
    };
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-image-review]")) {
      e.preventDefault();
      open(window.DentalDemo?.getCurrentImageFile?.());
    }
  });
  document.addEventListener("dental-account-logout", () => {
    document.getElementById("image-review-dialog")?.close();
    clear();
  });
  function mount() {
    const main = document.getElementById("main");
    const tools = main && window.DentalWorkspaceTools?.(main);
    if (tools && !main.querySelector("[data-image-review]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button secondary image-review-entry";
      b.dataset.imageReview = "";
      b.textContent = "Фото и рентген · ИИ-наблюдения";
      tools.prepend(b);
    }
  }
  new MutationObserver(mount).observe(document.getElementById("app"), {
    childList: true,
    subtree: true,
  });
  mount();
  window.DentalImageReview = { open };
})();
