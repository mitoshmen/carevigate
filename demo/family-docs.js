(() => {
  "use strict";
  // The family's papers in one place: certificates, tests, vaccinations and
  // prescriptions for the patient and each family profile, plus the photos
  // already attached to visits. Only the account owner sees them.
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const KINDS = [
    ["vaccination", "Прививки"],
    ["test", "Анализы"],
    ["certificate", "Справки"],
    ["prescription", "Назначения и рецепты"],
    ["other", "Другое"],
  ];
  const ONE = { vaccination: "Прививка", test: "Анализ", certificate: "Справка", prescription: "Назначение", other: "Другое" };
  let dialog = null, epoch = 0, editing = null, person = "all", focus = null;
  async function api(path, method = "GET", body) {
    const r = await fetch(path, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw Error("Войдите в аккаунт, чтобы хранить документы семьи.");
    if (!r.ok) throw Error(d.error || "Не удалось выполнить запрос.");
    return d;
  }
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dot = d => (d || "").split("-").reverse().join(".");
  const status = (t, n) => { if (n === epoch && dialog?.open) dialog.querySelector("[data-docs-status]").textContent = t; };
  async function prepareImage(file) {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) throw Error("Выберите JPG, PNG или WebP до 12 МБ.");
    const url = URL.createObjectURL(file), img = new Image();
    try {
      img.src = url;
      await img.decode();
      if (img.width * img.height > 16000000) throw Error("Изображение больше 16 Мп.");
      const c = document.createElement("canvas"), scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let result = c.toDataURL("image/jpeg", 0.85);
      if (result.length > 866000) result = c.toDataURL("image/jpeg", 0.6);
      if (result.length > 866000) throw Error("Копия больше 650 КБ. Уменьшите изображение.");
      return result;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const whoOf = (members, id) => (id ? members.find(m => m.id === id)?.name || "" : "Я");
  function card(x, members) {
    const soon = x.nextDate && x.nextDate >= today();
    return `<article class="docs-card${focus === x.id ? " is-focus" : ""}" data-doc-id="${esc(x.id)}"><div class="docs-card-head"><b>${esc(x.title)}</b><span class="docs-who">${esc(whoOf(members, x.familyId))}</span></div><small class="docs-meta">${[x.docDate ? `<span>${esc(dot(x.docDate))}</span>` : "", soon ? `<span class="docs-next">Следующая: ${esc(dot(x.nextDate))}</span>` : ""].filter(Boolean).join(" · ")}</small>${x.note ? `<p class="docs-note">${esc(x.note)}</p>` : ""}<div class="docs-actions">${x.hasImage ? `<a class="text-button" href="/api/family-docs/${encodeURIComponent(x.id)}/image" target="_blank" rel="noopener">Открыть фото</a>` : ""}<button type="button" class="text-button" data-doc-edit="${esc(x.id)}">Изменить</button><button type="button" class="text-button" data-doc-del="${esc(x.id)}">Удалить</button></div></article>`;
  }
  function formMarkup(x, members) {
    const kind = x?.kind || "test";
    return `<form class="docs-form" data-docs-form><h3>${x ? "Изменить документ" : "Добавить документ"}</h3><div class="form-grid">${members.length ? `<label>Для кого<select class="input" name="familyId"><option value="">Для меня</option>${members.map(m => `<option value="${esc(m.id)}" ${x?.familyId === m.id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>` : ""}<label>Тип<select class="input" name="kind">${KINDS.map(([k]) => `<option value="${k}" ${kind === k ? "selected" : ""}>${ONE[k]}</option>`).join("")}</select></label><label>Название<input class="input" name="title" maxlength="160" required value="${esc(x?.title || "")}" placeholder="Например, справка 086 или общий анализ крови"></label><label>Дата документа<input class="input" type="date" name="docDate" value="${esc(x?.docDate || "")}"></label><label data-docs-next ${kind === "vaccination" ? "" : "hidden"}>Следующая доза (напомним за 3 дня)<input class="input" type="date" name="nextDate" value="${esc(x?.nextDate || "")}"></label></div><label>Заметка (по желанию)<textarea class="input" name="note" maxlength="500" rows="2">${esc(x?.note || "")}</textarea></label>${x ? "" : `<label>Фото документа (по желанию)<input class="input" type="file" name="image" accept="image/jpeg,image/png,image/webp"></label><label class="check-row"><input type="checkbox" name="consent" required>Разрешаю хранить этот документ в моём аккаунте. Для близкого — у меня есть его согласие или я его законный представитель.</label>`}<div class="actions"><button class="button" type="submit">${x ? "Сохранить" : "Добавить"}</button>${x ? '<button class="button secondary" type="button" data-docs-cancel>Отмена</button>' : ""}</div></form>`;
  }
  async function load(message = "") {
    if (!dialog?.open) return;
    const n = ++epoch, body = dialog.querySelector("[data-docs-body]");
    body.textContent = "Загружаем…";
    try {
      const d = await api("/api/family-docs");
      if (n !== epoch || !dialog.open) return;
      const members = d.members || [];
      if (person !== "all" && person !== "me" && !members.some(m => m.id === person)) person = "all";
      const mine = x => person === "all" || (person === "me" ? !x.familyId : x.familyId === person);
      const docs = d.documents.filter(mine), visits = (d.visitDocuments || []).filter(mine);
      const x = editing && d.documents.find(v => v.id === editing);
      const horizon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const upcoming = d.documents.filter(v => v.nextDate && v.nextDate >= today() && v.nextDate <= horizon).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
      const chips = [["all", "Все"], ["me", "Я"], ...members.map(m => [m.id, m.name])];
      body.innerHTML = `${members.length ? `<div class="docs-people" role="group" aria-label="Чьи документы">${chips.map(([id, name]) => `<button type="button" class="docs-chip" data-docs-person="${esc(id)}" aria-pressed="${person === id}">${esc(name)}</button>`).join("")}</div>` : ""}${upcoming.length ? `<div class="notice docs-upcoming"><b>Скоро прививки</b>${upcoming.map(v => `<span>${esc(dot(v.nextDate))} — ${esc(v.title)} · ${esc(whoOf(members, v.familyId))}</span>`).join("")}<a class="text-button" href="${esc(window.CarevigatePages?.href?.("hospitals", "visit") || "/booking")}">Записаться к врачу</a></div>` : ""}${x ? "" : KINDS.map(([k, title]) => { const list = docs.filter(v => v.kind === k); return list.length ? `<section class="docs-group"><h3>${title} <span class="docs-count">${list.length}</span></h3>${list.map(v => card(v, members)).join("")}</section>` : ""; }).join("")}${!x && !docs.length ? '<p class="small docs-empty">Здесь будут справки, анализы, прививки и назначения — ваши и близких. Добавьте первый документ ниже.</p>' : ""}${!x && visits.length ? `<section class="docs-group"><h3>Фото к записям <span class="docs-count">${visits.length}</span></h3>${visits.map(v => `<article class="docs-card"><div class="docs-card-head"><b>${esc(v.title)}</b><span class="docs-who">${esc(whoOf(members, v.familyId))}</span></div><small class="docs-meta">${esc(v.clinicName)} · ${esc(dot(v.date))}</small><div class="docs-actions"><a class="text-button" href="/api/clinical/documents/${encodeURIComponent(v.id)}/content" target="_blank" rel="noopener">Открыть фото</a></div></article>`).join("")}</section>` : ""}${formMarkup(x, members)}<p class="small docs-privacy">Документы видите только вы: клинике они не передаются. Не загружайте ИИН и лишние сведения. Сжатая копия не заменяет оригинал — храните его. До 60 документов.</p>`;
      status(message, n);
      bind(d, members, n);
      if (focus) { body.querySelector(`[data-doc-id="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: "center" }); focus = null; }
    } catch (e) {
      if (n === epoch && dialog.open) body.textContent = e.message;
    }
  }
  function bind(d, members, n) {
    const q = s => dialog.querySelector(s), all = s => dialog.querySelectorAll(s);
    all("[data-docs-person]").forEach(b => b.onclick = () => { person = b.dataset.docsPerson; load(); });
    all("[data-doc-edit]").forEach(b => b.onclick = () => { editing = b.dataset.docEdit; load(); });
    all("[data-doc-del]").forEach(b => b.onclick = async () => {
      const x = d.documents.find(v => v.id === b.dataset.docDel);
      if (!confirm(`Удалить «${x?.title || ""}»?`)) return;
      try { await api(`/api/family-docs/${encodeURIComponent(b.dataset.docDel)}`, "DELETE"); await load("Удалено."); } catch (e) { status(e.message, n); }
    });
    q("[data-docs-cancel]")?.addEventListener("click", () => { editing = null; load(); });
    const f = q("[data-docs-form]");
    f.elements.kind.onchange = () => { f.querySelector("[data-docs-next]").hidden = f.elements.kind.value !== "vaccination"; };
    f.onsubmit = async e => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      const b = f.querySelector("button[type=submit]");
      b.disabled = true;
      try {
        const id = editing, vaccination = f.elements.kind.value === "vaccination";
        const body = { familyId: f.elements.familyId?.value || null, kind: f.elements.kind.value, title: f.elements.title.value, docDate: f.elements.docDate.value || null, nextDate: vaccination ? f.elements.nextDate.value || null : null, note: f.elements.note.value };
        if (!id) {
          const file = f.elements.image.files[0];
          if (file) { status("Готовим копию фото…", n); body.image = await prepareImage(file); }
          body.consent = true;
        }
        const r = await api(id ? `/api/family-docs/${encodeURIComponent(id)}` : "/api/family-docs", id ? "PUT" : "POST", body);
        editing = null;
        focus = r.id || id;
        if (person !== "all" && (body.familyId || "me") !== person) person = "all";
        await load(id ? "Изменения сохранены." : body.nextDate ? "Документ добавлен. Напомним о следующей дозе за 3 дня." : "Документ добавлен.");
      } catch (err) { status(err.message, n); }
      finally { if (b.isConnected) b.disabled = false; }
    };
  }
  function open(id) {
    if (typeof id === "string") focus = id;
    if (dialog?.open) return load();
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "family-docs-dialog";
      dialog.className = "account-dialog clinical-dialog docs-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => { if (dialog.open) return; epoch++; editing = null; dialog.replaceChildren(); document.body.classList.remove("section-menu-open"); });
    }
    dialog.innerHTML = '<button class="control account-close" aria-label="Закрыть">×</button><h2>Документы семьи</h2><p class="small">Справки, анализы, прививки и назначения — ваши и близких, в одном месте.</p><p role="status" data-docs-status></p><div data-docs-body></div>';
    dialog.querySelector(".account-close").onclick = () => dialog.close();
    dialog.showModal();
    document.body.classList.add("section-menu-open");
    load();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-docs-open]");
    if (!b) return;
    b.closest("dialog[open]")?.close();
    open();
  });
  // From the vaccination reminder: straight to that document.
  try {
    const qp = new URLSearchParams(location.search);
    if (qp.has("docs")) {
      const id = qp.get("docs");
      qp.delete("docs");
      history.replaceState(history.state, "", location.pathname + (qp.size ? "?" + qp : "") + location.hash);
      const go = () => setTimeout(() => (window.DentalAccount?.current?.() ? open(id) : document.addEventListener("dental-account-profile", () => open(id), { once: true })), 1200);
      document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go, { once: true }) : go();
    }
  } catch {}
  window.CarevigateDocs = { open };
})();
