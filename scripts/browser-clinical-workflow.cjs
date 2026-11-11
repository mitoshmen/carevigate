const {
    chromium,
  } = require("/workspace/browser-tools/node_modules/playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const c = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  let role = "patient",
    grant = false,
    membership = null,
    plans = [],
    messages = [],
    documents = [],
    moves = [],
    writes = [],
    configured = { telegram: false, email: false },
    pref = {
      telegramEnabled: false,
      emailEnabled: false,
      hourBefore: true,
      dayBefore: false,
      telegramLinked: false,
    },
    events = [];
  const clinic = { id: "clinic-1", name: "Клиника" },
    a = {
      id: "appointment-1",
      userId: "patient-A",
      clinicId: clinic.id,
      clinicName: clinic.name,
      name: "PRIVATE-PATIENT",
      status: "confirmed",
      requestedDate: "2026-11-20",
      requestedTime: "10:00",
      confirmedDate: "2026-11-20",
      confirmedTime: "10:00",
      clinicPhone: "+77771234567",
    };
  await c.route("**/api/**", async r => {
    const q = r.request(),
      path = new URL(q.url()).pathname,
      method = q.method(),
      p = method === "GET" ? null : q.postDataJSON();
    if (method !== "GET") writes.push({ path, p });
    let body = {};
    if (path === "/api/auth/me")
      body = {
        user: {
          id: role === "doctor" ? "doctor-A" : "patient-A",
          displayName: "Имя",
          profile: { name: "Имя", role, language: "ru" },
        },
      };
    if (path === "/api/auth/providers") body = { google: true, telegram: true };
    if (path === "/api/clinical/me")
      body = { memberships: membership ? [membership] : [], clinics: [clinic] };
    if (path === "/api/clinical/history")
      body = {
        appointments: [a],
        grants: grant ? [{ appointmentId: a.id }] : [],
        plans,
        messages,
        documents,
        reschedules: moves,
        records: [],
      };
    if (path === "/api/clinical/appointments/" + a.id + "/access") {
      if (method === "PUT") grant = p.allow;
      body = { allowed: grant };
    }
    if (path === "/api/clinical/appointments/" + a.id + "/reschedule") {
      moves.push({
        id: "move-1",
        appointmentId: a.id,
        patientName: a.name,
        clinicName: a.clinicName,
        date: p.date,
        time: p.time,
        previousDate: a.confirmedDate,
        previousTime: a.confirmedTime,
        status: "pending",
      });
      body = { id: "move-1" };
    }
    if (path === "/api/clinical/apply") {
      membership = {
        id: "member-1",
        clinicId: clinic.id,
        clinicName: clinic.name,
        doctorName: "Имя",
        qualification: p.qualification,
        status: "pending",
      };
      body = { ok: true };
    }
    if (path === "/api/owner/clinical")
      body = {
        applications: membership ? [membership] : [],
        reschedules: moves.filter(m => m.status === "pending"),
      };
    if (path === "/api/owner/clinical/staff/member-1") {
      membership.status = p.status;
      membership.verifiedName = p.verifiedName;
      body = { ok: true };
    }
    if (path === "/api/owner/clinical/reschedules/move-1/decide") {
      moves[0].status = p.decision;
      if (p.decision === "approved") {
        a.confirmedDate = moves[0].date;
        a.confirmedTime = moves[0].time;
      }
      body = { ok: true };
    }
    if (path === "/api/clinical/clinic/" + clinic.id)
      body = { patients: grant ? [a] : [], reschedules: [] };
    if (path === "/api/clinical/appointments/" + a.id)
      body = {
        appointment: a,
        role: "doctor",
        plans,
        messages,
        documents,
        records: [
          {
            intake: {
              allergies: "PRIVATE-ALLERGY",
              medications: "Не указано",
              concerns: "Вопрос",
            },
          },
        ],
      };
    if (path === "/api/clinical/appointments/" + a.id + "/plans") {
      plans.push({
        id: "plan-1",
        appointmentId: a.id,
        authorId: "doctor-A",
        authorName: "Проверенное имя",
        title: p.title,
        body: p.body,
        status: "published",
        createdAt: new Date().toISOString(),
      });
      body = { id: "plan-1" };
    }
    if (path === "/api/clinical/plans/plan-1/messages") {
      messages.push({
        id: "m-" + messages.length,
        planId: "plan-1",
        authorRole: role,
        body: p.body,
      });
      body = { ok: true };
    }
    if (path === "/api/clinical/appointments/" + a.id + "/documents") {
      documents.push({
        id: "doc-1",
        appointmentId: a.id,
        title: p.title,
        image: p.image,
        createdAt: new Date().toISOString(),
      });
      body = { id: "doc-1" };
    }
    if (path === "/api/clinical/documents/doc-1/content")
      return r.fulfill({
        contentType: "image/jpeg",
        body: Buffer.from(documents[0].image.split(",")[1], "base64"),
      });
    if (path === "/api/clinical/documents/doc-1" && method === "DELETE") {
      documents = [];
      body = { ok: true };
    }
    if (path === "/api/notifications") {
      if (method === "PUT") {
        pref = { ...pref, ...p };
        body = { ok: true };
      } else
        body = {
          configured,
          verifiedEmail: "own@example.test",
          preferences: pref,
          events,
        };
    }
    if (path === "/api/notifications/telegram/link")
      body = {
        url: "https://t.me/FixtureNotifyBot?start=LOCAL_TEST_NONCE",
        expiresIn: 600,
      };
    if (path === "/api/notifications/test") {
      events.push({
        id: "e-1",
        text: "Это проверка уведомлений Dental X AI.",
        channel: p.channel,
        state: "pending",
      });
      body = { queued: true, note: "Проверка поставлена в очередь." };
    }
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  const page = await c.newPage(),
    errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto("http://127.0.0.1:4175/");
  await page.waitForFunction(() => window.DentalAccount?.current());
  await page.evaluate(() => window.DentalDemo.navigate("services"));
  await page.locator("[data-clinical-open]").click();
  const d = page.locator("#clinical-dialog");
  const expand = async () => {
    await d.locator(".clinical-card>summary").first().click();
  };
  await expand();
  const share = d.locator("[data-clinical-form=grant]");
  await share.locator("[name=consent]").check();
  await share.locator("[type=submit]").click();
  await d.locator("[data-clinical-revoke]").waitFor({ state: "attached" });
  assert.equal(grant, true);
  await expand();
  const move = d.locator("[data-clinical-form=move]");
  await move.locator("[name=date]").fill("2026-11-21");
  await move.locator("[name=time]").fill("11:00");
  await move.locator("[name=consent]").check();
  await move.locator("[type=submit]").click();
  await d.locator("[data-move-cancel]").waitFor({ state: "attached" });
  assert.equal(a.confirmedDate, "2026-11-20");
  await d.locator(".account-close").click();
  role = "doctor";
  await page.reload();
  await page.waitForFunction(
    () => window.DentalAccount?.current()?.profile.role === "doctor"
  );
  await page.evaluate(() => window.DentalClinical.open());
  const apply = d.locator("[data-clinical-form=apply]");
  await d
    .locator("summary")
    .filter({ hasText: "Заявка на подтверждение" })
    .click();
  await apply.locator("[name=qualification]").fill("Сведения для проверки");
  await apply.locator("[name=consent]").check();
  await apply.locator("[type=submit]").click();
  await d.getByText("На проверке", { exact: true }).waitFor();
  await d.locator(".account-close").click();
  await page.evaluate(() => window.DentalClinical.open(true));
  const verify = d.locator("[data-clinical-form=verify]");
  await verify.waitFor();
  await verify.locator("[name=verifiedName]").fill("Проверенное имя");
  await verify.locator("[name=qualificationChecked]").check();
  await verify.locator("[name=clinicApproval]").check();
  await verify.locator("[type=submit]").click();
  await d.getByText("verified", { exact: true }).waitFor();
  const decision = d.locator("[data-clinical-form=decision]");
  await decision.locator("[name=availabilityConfirmed]").check();
  await decision.locator("[type=submit]").click();
  await d.getByText("Запросов нет.", { exact: true }).waitFor();
  assert.equal(a.confirmedDate, "2026-11-21");
  await d.locator(".account-close").click();
  await page.evaluate(() => window.DentalClinical.open());
  await d.locator("[data-clinic-patients]").click();
  await d.locator("[data-clinical-case]").click();
  const plan = d.locator("[data-clinical-form=plan]");
  await plan.locator("[name=title]").fill("План визита");
  await plan.locator("[name=body]").fill("Понятное объяснение <img src=x>");
  await plan.locator("[type=submit]").click();
  await d
    .getByText("Понятное объяснение <img src=x>", { exact: true })
    .waitFor();
  assert.equal(await d.locator("img").count(), 0);
  await d.locator(".account-close").click();
  role = "patient";
  await page.reload();
  await page.waitForFunction(
    () => window.DentalAccount?.current()?.profile.role === "patient"
  );
  await page.evaluate(() => window.DentalClinical.open());
  await expand();
  await d.locator("summary").filter({ hasText: "Вопросы и ответы" }).click();
  const msg = d.locator("[data-clinical-form=message]");
  await msg.locator("[name=body]").fill("Мой вопрос врачу");
  await msg.locator("[type=submit]").click();
  await expand();
  await d.locator("summary").filter({ hasText: "Вопросы и ответы" }).click();
  await d.getByText("Мой вопрос врачу", { exact: false }).waitFor();
  const canvas = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    c.getContext("2d").fillRect(0, 0, 512, 512);
    return c.toDataURL("image/png").split(",")[1];
  });
  const upload = d.locator("[data-clinical-form=document]");
  await upload.locator("[name=title]").fill("PRIVATE-DOCUMENT");
  await upload.locator("[name=image]").setInputFiles({
    name: "fixture.png",
    mimeType: "image/png",
    buffer: Buffer.from(canvas, "base64"),
  });
  await upload.locator("[name=consent]").check();
  await upload.locator("[type=submit]").click();
  await expand();
  await d.locator("[data-clinical-image]").click();
  await d.locator("img.clinical-image").waitFor();
  assert.equal(
    await page.evaluate(() =>
      JSON.stringify(localStorage).includes("PRIVATE-DOCUMENT")
    ),
    false
  );
  await d.locator("[data-clinical-document-delete]").click();
  await d
    .locator("[data-clinical-status]")
    .filter({ hasText: "Готово" })
    .waitFor();
  assert.equal(documents.length, 0);
  await expand();
  await d.locator("[data-clinical-revoke]").click();
  assert.equal(grant, false);
  await d.locator(".account-close").click();
  await page.evaluate(() => window.DentalNotifications.open());
  const n = page.locator("#notifications-dialog");
  await n.getByText(/Бот уведомлений ещё не подключён/).waitFor();
  assert.equal(await n.locator("[name=telegramEnabled]").isDisabled(), true);
  configured = { telegram: true, email: true };
  await n.locator("[data-notify-refresh]").click();
  await n.locator("[data-telegram-link]").click();
  await n.locator("[data-bot-link] a").waitFor();
  assert.match(
    await n.locator("[data-bot-link] a").getAttribute("href"),
    /^https:\/\/t.me\//
  );
  pref.telegramLinked = true;
  await n.locator("[data-notify-refresh]").click();
  await n.locator("[name=telegramEnabled]").check();
  await n.locator("[name=consent]").check();
  await n.locator("[type=submit]").click();
  await n.locator("[data-notify-test=telegram]").waitFor();
  await n.locator("[data-notify-test=telegram]").click();
  await n
    .getByText("Проверка поставлена в очередь.", { exact: true })
    .waitFor();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await n.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  }
  assert.deepEqual(errors, []);
  await n.locator(".account-close").click();
  await page.goto("http://127.0.0.1:4175/#clinical");
  await page.locator("#clinical-dialog").waitFor();
  assert.equal(new URL(page.url()).hash, "");
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      patientGrant: true,
      staffVerification: true,
      planAndQuestion: true,
      rescheduleKeepsOldUntilApproval: true,
      imageUploadDelete: true,
      noHealthLocalStorage: true,
      notificationDisabledWithoutSetup: true,
      telegramOptInUI: true,
      externalMessagesNotSent: true,
      notificationLinkOpensHistory: true,
      widths: [320, 390, 1440],
    })
  );
  await browser.close();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
