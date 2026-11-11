/** Local fixture database and mocked email provider; never contacts real recipients. */
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
process.env.DATABASE_URL =
  "mysql://root:booking-local-test-only@127.0.0.1:13308/dental_booking_test";
process.env.DATABASE_CA_CERT = "";
process.env.DATABASE_CA_CERT_PATH = "";
process.env.APP_PUBLIC_ORIGIN = "https://booking-fixture.invalid";
process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN = "";
process.env.RESEND_API_KEY = "LOCAL_FIXTURE_KEY";
process.env.RESEND_FROM = "Dental X AI <notify@example.test>";
const sql = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13308,
  user: "root",
  password: "booking-local-test-only",
  database: "dental_booking_test",
});
assert.equal(sql.config.host, "127.0.0.1");
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
const { registerAppointmentRoutes, registerAppointmentOwnerRoutes } =
  await import("../server/appointments");
const { registerClinicalRoutes, registerClinicalOwnerRoutes } = await import(
  "../server/clinicalWorkflow"
);
const { notificationTick } = await import("../server/notifications");
const user = randomUUID(),
  token = randomUUID(),
  clinic = randomUUID(),
  first = randomUUID(),
  second = randomUUID();
await sql.execute("INSERT INTO social_users(id,displayName) VALUES (?,?)", [
  user,
  "PRIVATE-PATIENT",
]);
await sql.execute(
  "INSERT INTO social_sessions(id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)",
  [
    randomUUID(),
    user,
    createHash("sha256").update(token).digest("hex"),
    new Date(Date.now() + 86400000),
  ]
);
await sql.execute(
  "INSERT INTO social_identities(userId,provider,providerSubject,email,emailVerified) VALUES (?,'google',?,?,true)",
  [user, randomUUID(), "fixture@example.test"]
);
await sql.execute(
  "INSERT INTO booking_clinics(id,name,address,phone,agreementConfirmed,active) VALUES (?,?,?,?,true,true)",
  [clinic, "PRIVATE-CLINIC", "Fixture address", "+77771234567"]
);
await sql.execute(
  "INSERT INTO notification_settings(userId,emailEnabled,hourBefore,dayBefore,consentedAt) VALUES (?,true,true,false,?)",
  [user, new Date(Date.now() - 3600000)]
);
const app = express();
app.use(express.json());
registerAppointmentRoutes(app);
registerClinicalRoutes(app);
const owner = (r: any) => r.headers["x-local-owner"] === "yes",
  same = (r: any, s: any) =>
    r.headers.origin === process.env.APP_PUBLIC_ORIGIN
      ? true
      : (s.status(403).end(), false);
registerAppointmentOwnerRoutes(app, owner, same);
registerClinicalOwnerRoutes(app, owner, same);
const server = createServer(app);
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + (server.address() as any).port;
const realFetch = globalThis.fetch,
  mail: any[] = [];
globalThis.fetch = async (url: any, options?: any) => {
  if (String(url) === "https://api.resend.com/emails") {
    mail.push(JSON.parse(options.body));
    return Response.json({ id: "local-fixture" });
  }
  if (String(url).startsWith("https://"))
    throw Error("Unexpected external request in fixture");
  return realFetch(url, options);
};
const req = (
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  admin = false
) =>
  realFetch(origin + path, {
    method,
    headers: {
      Origin: process.env.APP_PUBLIC_ORIGIN!,
      "Content-Type": "application/json",
      Cookie: "dentalx_session=" + token,
      ...(admin ? { "x-local-owner": "yes" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
const parts = (stamp: number) => ({
  date: new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(stamp)),
  time: new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Almaty",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(stamp)),
});
try {
  const now = Date.now(),
    slot = parts(now + 2 * 3600000);
  assert.equal(
    (
      await req("/api/booking/appointments", {
        clinicId: clinic,
        name: "PRIVATE-PATIENT",
        phone: "+77771234567",
        ...slot,
        consent: true,
        requestId: first,
      })
    ).status,
    201
  );
  await notificationTick();
  assert.equal(mail.length, 1);
  assert.ok(mail[0].text.includes("заявка на запись получена"));
  assert.ok(!mail[0].text.includes("Вы записаны на приём"));
  assert.equal(
    (
      await req(
        "/api/owner/booking/appointments/" + first,
        { status: "confirmed", ...slot },
        "PATCH",
        true
      )
    ).status,
    200
  );
  await notificationTick();
  assert.equal(mail.length, 2);
  assert.ok(mail[1].text.includes("Вы записаны на приём"));
  assert.ok(mail[1].text.includes(slot.time));
  assert.ok(!mail[1].text.includes("PRIVATE-"));
  await notificationTick(now + 61 * 60000);
  assert.equal(mail.length, 3);
  assert.ok(mail[2].text.includes("Напоминание за час"));
  await notificationTick(now + 62 * 60000);
  assert.equal(mail.length, 3);
  assert.equal(
    (await req("/api/booking/appointments/" + first + "/cancel", {})).status,
    200
  );
  await notificationTick(now + 63 * 60000);
  assert.equal(mail.length, 4);
  assert.ok(mail[3].text.includes("запись отменена"));
  await notificationTick(now + 64 * 60000);
  assert.equal(mail.length, 4);
  const oldSlot = parts(now + 4 * 3600000),
    newSlot = parts(now + 5 * 3600000);
  assert.equal(
    (
      await req("/api/booking/appointments", {
        clinicId: clinic,
        name: "PRIVATE-PATIENT",
        phone: "+77771234567",
        ...oldSlot,
        consent: true,
        requestId: second,
      })
    ).status,
    201
  );
  await notificationTick();
  assert.equal(
    (
      await req(
        "/api/owner/booking/appointments/" + second,
        { status: "confirmed", ...oldSlot },
        "PATCH",
        true
      )
    ).status,
    200
  );
  await notificationTick();
  const move = await req(
    "/api/clinical/appointments/" + second + "/reschedule",
    { ...newSlot, consent: true }
  );
  assert.equal(move.status, 201);
  const moveId = (await move.json()).id;
  assert.equal(
    (
      await req(
        "/api/owner/clinical/reschedules/" + moveId + "/decide",
        { decision: "approved", availabilityConfirmed: true },
        "POST",
        true
      )
    ).status,
    200
  );
  await notificationTick();
  const beforeOld = mail.length;
  await notificationTick(now + 181 * 60000);
  assert.equal(mail.length, beforeOld);
  await notificationTick(now + 241 * 60000);
  assert.equal(mail.length, beforeOld + 1);
  assert.ok(mail.at(-1).text.includes(newSlot.time));
  assert.ok(mail.at(-1).text.includes("Напоминание за час"));
  assert.ok(mail.every(m => m.to[0] === "fixture@example.test"));
  console.log(
    JSON.stringify({
      passed: true,
      automaticRequestReceipt: true,
      confirmedBookingMessage: true,
      automaticHourReminder: true,
      noRepeatedReminder: true,
      cancellationStopsReminder: true,
      rescheduleUsesNewTime: true,
      sameSecondStateChanges: true,
      providersMocked: true,
      productionDataUntouched: true,
    })
  );
} finally {
  globalThis.fetch = realFetch;
  await sql.execute("DELETE FROM social_users WHERE id=?", [user]);
  await sql.execute("DELETE FROM booking_clinics WHERE id=?", [clinic]);
  await sql.end();
  await new Promise<void>(r => server.close(() => r()));
}
process.exit(0);
