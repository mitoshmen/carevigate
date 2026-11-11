const {
    chromium,
  } = require("/workspace/browser-tools/node_modules/playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const c = await b.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  let writes = [],
    appointments = [],
    prefs = {
      emailEnabled: false,
      telegramEnabled: false,
      hourBefore: true,
      dayBefore: false,
      telegramLinked: false,
    };
  const clinic = {
    id: "clinic-1",
    name: "Проверочная клиника",
    address: "Адрес клиники",
    phone: "+77771234567",
  };
  await c.route("**/api/**", async r => {
    const q = r.request(),
      path = new URL(q.url()).pathname,
      method = q.method();
    let body = {};
    if (path === "/api/auth/me")
      body = {
        user: {
          id: "fixture-user",
          displayName: "Тест",
          profile: { name: "Тест", role: "patient", language: "ru" },
        },
      };
    if (path === "/api/auth/providers") body = { google: true, telegram: true };
    if (path === "/api/booking/clinics") body = { clinics: [clinic] };
    if (path === "/api/care/family") body = { members: [] };
    if (path === "/api/care/clinics")
      body = {
        clinics: [
          {
            ...clinic,
            details: {
              firstVisitPrice: 5000,
              included: "Первичная консультация",
            },
          },
        ],
      };
    if (path === "/api/notifications") {
      if (method === "PUT") {
        const p = q.postDataJSON();
        writes.push({ path, p });
        prefs = { ...prefs, ...p };
        body = { ok: true };
      } else
        body = {
          configured: { email: true, telegram: false },
          verifiedEmail: "fixture@example.test",
          preferences: prefs,
          events: [],
        };
    }
    if (path === "/api/booking/appointments") {
      if (method === "POST") {
        const p = q.postDataJSON();
        writes.push({ path, p });
        appointments.push({
          id: p.requestId,
          clinicName: clinic.name,
          status: "requested",
          requestedDate: p.date,
          requestedTime: p.time,
        });
        body = { id: p.requestId, status: "requested" };
      } else body = { appointments };
    }
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  const p = await c.newPage(),
    errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.goto("http://127.0.0.1:4175/");
  await p.waitForFunction(() => window.DentalAccount?.current());
  await p.evaluate(() => window.DentalDemo.navigate("visits"));
  const form = p.locator("[data-request-form]");
  await form.locator("[name=bookingNotify]").waitFor();
  await form.locator("[name=phone]").fill("+7 777 123 45 67");
  const today = await p.evaluate(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  await form.locator("[name=date]").fill(today);
  await form.locator("[name=time]").fill("00:00");
  await form.locator("[name=consent]").check();
  await form.locator("[type=submit]").click();
  await p
    .locator("[data-service-status]")
    .filter({ hasText: "Выберите будущее время" })
    .waitFor();
  assert.equal(writes.length, 0);
  const next = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  await form.locator("[name=date]").fill(next);
  await form.locator("[name=time]").fill("10:30");
  assert.equal(await p.locator("[data-service-status]").innerText(), "");
  await form.locator("[name=bookingNotify]").check();
  assert.equal(
    await p.locator(".booking-clinic-summary").evaluate(e => e.open),
    false
  );
  for (const width of [320, 390, 768]) {
    await p.setViewportSize({ width, height: 1000 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      ),
      "overflow " + width
    );
    const name = await form.locator("[name=name]").boundingBox(),
      phone = await form.locator("[name=phone]").boundingBox();
    assert.ok(phone.y > name.y + name.height, "fields stack");
    assert.ok(name.width > 200, "full-width input");
    const style = await form
      .locator("[name=name]")
      .evaluate(e => ({
        font: getComputedStyle(e).fontSize,
        display: getComputedStyle(e).display,
      }));
    assert.equal(style.font, "16px");
    assert.equal(style.display, "block");
    const text = await form
      .locator(".check-row:has([name=consent]) span")
      .boundingBox();
    assert.ok(text.width > 150);
    const link = await form.locator('a[href="./privacy.html"]').boundingBox();
    assert.ok(link.width > 100, "privacy link must not be squeezed");
  }
  await p.setViewportSize({ width: 390, height: 1000 });
  await p.locator("h1").first().scrollIntoViewIfNeeded();
  await p.evaluate(()=>document.documentElement.dataset.theme='dark');
  await p.screenshot({
    path: "/workspace/dental-x/artifacts/booking-page-mobile.png",
    fullPage: true,
  });
  await form.locator("[type=submit]").click();
  await p.getByText("Ожидает согласования", { exact: true }).waitFor();
  assert.deepEqual(
    writes.map(x => x.path),
    ["/api/notifications", "/api/booking/appointments"]
  );
  assert.equal(writes[0].p.hourBefore, true);
  assert.equal(writes[0].p.emailEnabled, true);
  assert.equal(writes[0].p.consent, true);
  assert.ok(!writes.some(x => x.path.includes("/test")));
  await p
    .locator("[data-service-status]")
    .filter({ hasText: "автоматически" })
    .waitFor();
  assert.equal(await p.locator("[name=bookingNotify]").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      mobilePageFieldsStyled: true,
      consentLinkReadable: true,
      collapsedClinicDetails: true,
      pastTimeExplained: true,
      oneTimeNotificationOptIn: true,
      automaticFutureBookings: true,
      noManualSendButton: true,
      widths: [320, 390, 768],
    })
  );
  await b.close();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
