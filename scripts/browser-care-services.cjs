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
  let members = [],
    records = [],
    entries = [],
    writes = [],
    details = null;
  const clinic = {
    id: "123e4567-e89b-42d3-a456-426614174001",
    name: "Клиника <img src=x>",
    address: "Алматы, улица 1",
    phone: "+77771234567",
    active: true,
  };
  const appointments = [
    {
      id: "a-1",
      clinicId: clinic.id,
      clinicName: clinic.name,
      name: "Анна",
      status: "confirmed",
      requestedDate: "2026-11-20",
      requestedTime: "10:00",
      confirmedDate: "2026-11-20",
      confirmedTime: "10:00",
    },
    {
      id: "a-2",
      clinicId: clinic.id,
      clinicName: clinic.name,
      name: "Анна",
      status: "completed",
      requestedDate: "2026-11-12",
      requestedTime: "10:00",
    },
  ];
  await c.route("**/api/**", async r => {
    const path = new URL(r.request().url()).pathname,
      method = r.request().method(),
      v = method === "GET" ? null : r.request().postDataJSON();
    if (method !== "GET") writes.push({ path, v });
    let body = {};
    if (path === "/api/auth/me")
      body = {
        user: {
          id: "account-A",
          displayName: "Анна",
          profile: { name: "Анна", role: "patient", language: "ru" },
        },
      };
    if (path === "/api/auth/providers") body = { google: true, telegram: true };
    if (path === "/api/care/family") {
      if (method === "POST") {
        members.push({ id: "family-1", ...v });
        body = { id: "family-1" };
      } else body = { members };
    }
    if (path === "/api/care/records") body = { records };
    if (path === "/api/care/waitlist") {
      if (method === "POST") {
        entries.push({
          id: "w-1",
          clinicName: clinic.name,
          ...v,
          status: "waiting",
        });
        body = { id: "w-1" };
      } else body = { entries };
    }
    if (path === "/api/care/clinics")
      body = { clinics: [{ ...clinic, details }] };
    if (path === "/api/booking/clinics") body = { clinics: [clinic] };
    if (path === "/api/booking/appointments") body = { appointments };
    if (path === "/api/care/appointments/a-1/intake") {
      if (method === "DELETE")
        records = records.map(x => ({ ...x, intake: null }));
      else
        records.push({
          appointmentId: "a-1",
          intake: { ...v, consentAt: new Date().toISOString() },
        });
      body = { ok: true };
    }
    if (path === "/api/owner/care")
      body = {
        clinics: [{ ...clinic, details }],
        waitlist: entries,
        records,
        appointments,
      };
    if (path.startsWith("/api/owner/care/clinics/")) {
      details = v;
      body = { ok: true };
    }
    if (path === "/api/owner/care/appointments/a-2/aftercare") {
      records.push({
        appointmentId: "a-2",
        aftercare: { ...v, publishedAt: new Date().toISOString() },
      });
      body = { ok: true };
    }
    if (path === "/api/owner/care/waitlist/w-1/offer") {
      entries = entries.map(w => ({
        ...w,
        status: "offered",
        offerDate: v.date,
        offerTime: v.time,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      }));
      body = { ok: true };
    }
    if (path === "/api/care/waitlist/w-1/respond") {
      entries = entries.map(w => ({ ...w, status: "requested" }));
      body = { ok: true, needsConfirmation: true };
    }
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  const p = await c.newPage(),
    errors = [];
  p.on("pageerror", e => errors.push(e.message));
  p.on("dialog", d => d.accept());
  await p.goto("http://127.0.0.1:4175/");
  await p.waitForFunction(() => window.DentalAccount?.current());
  await p.evaluate(() => window.DentalDemo.navigate("services"));
  await p.locator("[data-care-open]").first().click();
  const d = p.locator("#care-dialog");
  const family = d.locator("[data-care-form=family]");
  await family.waitFor();
  await family.locator("[name=name]").fill("Ребёнок <img src=x>");
  await family.locator("[name=birthYear]").fill("2015");
  await family.locator("[type=submit]").click();
  assert.equal(writes.length, 0);
  await family.locator("[name=consent]").check();
  await family.locator("[type=submit]").click();
  await d
    .locator(".care-row span")
    .filter({ hasText: "Ребёнок <img src=x> · ребёнок" })
    .waitFor();
  assert.equal(await d.locator("img").count(), 0);
  await d.locator("summary").filter({ hasText: "Лист ожидания" }).click();
  const wait = d.locator("[data-care-form=wait]");
  await wait.locator("[name=familyId]").selectOption("family-1");
  await wait.locator("[name=phone]").fill("+77771234567");
  await wait.locator("[name=dateFrom]").fill("2026-11-20");
  await wait.locator("[name=dateTo]").fill("2026-11-25");
  await wait.locator("[name=consent]").check();
  await wait.locator("[type=submit]").click();
  await d
    .getByText("Ожидаем вариант", { exact: true })
    .waitFor({ state: "attached" });
  await d.locator("summary").filter({ hasText: "Анкета перед" }).click();
  const intake = d.locator("[data-care-form=intake]");
  await intake
    .locator("[name=allergies]")
    .fill("PRIVATE-ALLERGY <script>test</script>");
  await intake.locator("[name=consent]").check();
  await intake.locator("[type=submit]").click();
  await d.locator("[data-intake-delete]").waitFor({ state: "attached" });
  assert.equal(
    await p.evaluate(() =>
      JSON.stringify(localStorage).includes("PRIVATE-ALLERGY")
    ),
    false
  );
  appointments[0].status="cancelled";
  await d.locator(".account-close").click();
  await p.evaluate(() => window.DentalCare.open(true));
  const f = d.locator("[data-care-form=details]");
  await f.waitFor();
  await f.locator("[name=firstVisitPrice]").fill("5000");
  await f.locator("[name=included]").fill("Осмотр и консультация");
  await f.locator("[name=stepFree]").selectOption("yes");
  await f.locator("[name=children]").selectOption("yes");
  await f.locator("[name=languages]").fill("Русский, қазақша");
  await f.locator("[type=submit]").click();
  await d
    .locator("[data-care-status]")
    .filter({ hasText: "Сохранено" })
    .waitFor();
  await d.locator("summary").filter({ hasText: "Лист ожидания" }).click();
  const offer = d.locator("[data-care-form=offer]");
  await offer.locator("[name=date]").fill("2026-11-21");
  await offer.locator("[name=time]").fill("11:00");
  await offer.locator("[name=availabilityConfirmed]").check();
  await offer.locator("[type=submit]").click();
  await d
    .locator("[data-care-status]")
    .filter({ hasText: "Сохранено" })
    .waitFor();
  await d
    .locator("summary")
    .filter({ hasText: "Анкеты и рекомендации" })
    .click();
  const after = d.locator("[data-care-form=aftercare]");
  await after.locator("[name=clinician]").fill("Врач");
  await after
    .locator("[name=recommendations]")
    .fill("Текст из назначения врача");
  await after.locator("[name=sourceConfirmed]").check();
  await after.locator("[type=submit]").click();
  await d.locator("[data-aftercare-delete]").waitFor({ state: "attached" });
  await d.locator(".account-close").click();
  await p.evaluate(() => window.DentalCare.open());
  await d.locator("[data-care-form=family]").waitFor();
  await d.locator("summary").filter({ hasText: "Лист ожидания" }).click();
  await d.locator("[data-wait-action=accept]").click();
  await d
    .getByText("Заявка создана — ожидает подтверждения", { exact: true })
    .waitFor({ state: "attached" });
  await d.locator("summary").filter({ hasText: "После визита" }).click();
  await d.getByText("Текст из назначения врача", { exact: true }).waitFor();
  for (const width of [320, 390, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    assert.ok(
      await d.evaluate(e => e.scrollWidth <= e.clientWidth + 1),
      "care overflow " + width
    );
  }
  await d.locator('summary').filter({hasText:'Анкета перед'}).click();
  assert.equal(await d.locator('[data-care-form=intake] [name=allergies]').isDisabled(),true);
  await d.locator('[data-intake-delete]').click();
  await d.locator('[data-care-status]').filter({hasText:'Данные обновлены'}).waitFor();
  assert.equal(records.find(r=>r.appointmentId==='a-1').intake,null);
  assert.ok(records.find(r=>r.appointmentId==='a-2').aftercare);
  assert.deepEqual(errors, []);
  assert.ok(
    writes.find(x => x.path === "/api/care/waitlist")?.v.familyId === "family-1"
  );
  await d.locator(".account-close").click();
  await p.evaluate(() => window.DentalDemo.navigate("visits"));
  await p.locator("[name=familyId]").waitFor();
  await p.locator("[name=familyId]").selectOption("family-1");
  assert.equal(
    await p.locator("[data-request-form] [name=name]").inputValue(),
    "Ребёнок <img src=x>"
  );
  assert.equal(await p.locator("[data-booking-clinic-details] img").count(), 0);
  await p
    .locator("[data-booking-clinic-details] summary").filter({hasText:/5.?000 ₸/})
    .waitFor();
  console.log(
    JSON.stringify({
      passed: true,
      family_consent: true,
      waitlist_offer_accept: true,
      intake_consent: true,
      no_health_in_local_storage: true,
      aftercare_attribution: true,
      clinic_prices: true,
      booking_family_selection: true,
      widths: [320, 390, 1440],
      mockApi: true,
    })
  );
  await b.close();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
