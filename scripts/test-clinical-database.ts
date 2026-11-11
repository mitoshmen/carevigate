/** Isolated local database only; creates no production accounts or external deliveries. */
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
process.env.DATABASE_URL =
  "mysql://root:clinical-local-test-only@127.0.0.1:13307/dental_clinical_test";
process.env.DATABASE_CA_CERT = "";
process.env.DATABASE_CA_CERT_PATH = "";
process.env.NODE_ENV = "test";
process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN = "";
process.env.RESEND_API_KEY = "";
process.env.RESEND_FROM = "";
const sql = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13307,
  user: "root",
  password: "clinical-local-test-only",
  database: "dental_clinical_test",
});
assert.equal(sql.config.host, "127.0.0.1");
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
const { registerClinicalRoutes, registerClinicalOwnerRoutes } = await import(
  "../server/clinicalWorkflow"
);
const { registerNotificationRoutes, notificationTick, dispatchNotification } =
  await import("../server/notifications");
const patient = randomUUID(),
  doctor = randomUUID(),
  outsider = randomUUID(),
  clinic = randomUUID(),
  otherClinic = randomUUID(),
  appointment = randomUUID();
const tokens = new Map<string, string>();
for (const [id, name, role] of [
  [patient, "LOCAL-PATIENT", "patient"],
  [doctor, "LOCAL-DOCTOR", "doctor"],
  [outsider, "OTHER-CLINIC-DOCTOR", "doctor"],
]) {
  const token = randomUUID();
  tokens.set(id, token);
  await sql.execute("INSERT INTO social_users(id,displayName) VALUES (?,?)", [
    id,
    name,
  ]);
  await sql.execute(
    "INSERT INTO social_profiles(userId,name,role,language) VALUES (?,?,?,?)",
    [id, name, role, "ru"]
  );
  await sql.execute(
    "INSERT INTO social_sessions(id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)",
    [
      randomUUID(),
      id,
      createHash("sha256").update(token).digest("hex"),
      new Date(Date.now() + 3600000),
    ]
  );
}
for (const id of [clinic, otherClinic])
  await sql.execute(
    "INSERT INTO booking_clinics(id,name,address,phone,agreementConfirmed,active) VALUES (?,?,?,?,true,true)",
    [id, "LOCAL-CLINIC", "LOCAL-ADDRESS", "+77771234567"]
  );
const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  nextDate = new Date(Date.now() + 11 * 86400000).toISOString().slice(0, 10);
await sql.execute(
  "INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,confirmedDate,confirmedTime,status,slotKey,consentAt) VALUES (?,?,?,?,?,?,?,?,?,?,'confirmed',?,NOW())",
  [
    appointment,
    patient,
    clinic,
    "LOCAL-CLINIC",
    "LOCAL-PATIENT",
    "+77771234567",
    date,
    "10:00",
    date,
    "10:00",
    clinic + ":" + date + ":10:00",
  ]
);
const app = express();
app.use(express.json({ limit: "1mb" }));
registerClinicalRoutes(app);
registerNotificationRoutes(app);
registerClinicalOwnerRoutes(
  app,
  r => r.headers["x-local-owner"] === "yes",
  (r, s) =>
    r.headers.origin === process.env.APP_PUBLIC_ORIGIN
      ? true
      : (s.status(403).end(), false)
);
const server = createServer(app);
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + (server.address() as any).port;
process.env.APP_PUBLIC_ORIGIN = "https://clinical-test.invalid";
const realFetch = globalThis.fetch;
const req = (
  user: string,
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  owner = false
) =>
  realFetch(origin + path, {
    method,
    headers: {
      Origin: process.env.APP_PUBLIC_ORIGIN!,
      "Content-Type": "application/json",
      Cookie: "dentalx_session=" + tokens.get(user),
      ...(owner ? { "x-local-owner": "yes" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
try {
  assert.equal(
    (
      await req(patient, "/api/clinical/apply", {
        clinicId: clinic,
        qualification: "Fixture qualification",
        consent: true,
      })
    ).status,
    403
  );
  for (const [user, cl] of [
    [doctor, clinic],
    [outsider, otherClinic],
  ]) {
    assert.equal(
      (
        await req(user, "/api/clinical/apply", {
          clinicId: cl,
          qualification: "Fixture registry reference",
          consent: true,
        })
      ).status,
      200
    );
    const [rows] = await sql.execute<any[]>(
      "SELECT id FROM clinical_staff WHERE userId=?",
      [user]
    );
    assert.equal(
      (
        await req(
          patient,
          "/api/owner/clinical/staff/" + rows[0].id,
          {
            status: "verified",
            verifiedName: "Verified fixture clinician",
            qualificationChecked: true,
            clinicApproval: true,
          },
          "POST",
          true
        )
      ).status,
      200
    );
  }
  assert.equal(
    (await req(doctor, "/api/clinical/appointments/" + appointment)).status,
    403
  );
  assert.equal(
    (
      await req(
        patient,
        "/api/clinical/appointments/" + appointment + "/access",
        { allow: true, consent: true },
        "PUT"
      )
    ).status,
    200
  );
  assert.equal(
    (await req(doctor, "/api/clinical/appointments/" + appointment)).status,
    200
  );
  assert.equal(
    (await req(outsider, "/api/clinical/appointments/" + appointment)).status,
    404
  );
  const roster = await (
    await req(doctor, "/api/clinical/clinic/" + clinic)
  ).json();
  assert.equal(roster.patients.length, 1);
  assert.equal(
    (await req(outsider, "/api/clinical/clinic/" + clinic)).status,
    403
  );
  const planResponse = await req(
    doctor,
    "/api/clinical/appointments/" + appointment + "/plans",
    { title: "Fixture plan", body: "Fixture explanation, not medical advice." }
  );
  assert.equal(planResponse.status, 201);
  const plan = (await planResponse.json()).id;
  assert.equal(
    (
      await req(patient, "/api/clinical/plans/" + plan + "/messages", {
        body: "Fixture patient question",
      })
    ).status,
    201
  );
  assert.equal(
    (
      await req(doctor, "/api/clinical/plans/" + plan + "/messages", {
        body: "Fixture clinician reply",
      })
    ).status,
    201
  );
  let history = await (await req(patient, "/api/clinical/history")).json();
  assert.equal(history.plans[0].authorName, "Verified fixture clinician");
  assert.equal(history.messages.length, 2);
  const image =
    "data:image/jpeg;base64," +
    readFileSync("server/fixtures/avatar-512.jpg").toString("base64");
  const upload = await req(
    patient,
    "/api/clinical/appointments/" + appointment + "/documents",
    { title: "Fixture image", image, consent: true }
  );
  assert.equal(upload.status, 201);
  const document = (await upload.json()).id;
  assert.equal(
    (await req(doctor, "/api/clinical/documents/" + document + "/content"))
      .status,
    200
  );
  assert.equal(
    (await req(outsider, "/api/clinical/documents/" + document + "/content"))
      .status,
    404
  );
  assert.equal(
    (
      await req(
        patient,
        "/api/clinical/appointments/" + appointment + "/access",
        { allow: false, consent: true },
        "PUT"
      )
    ).status,
    200
  );
  assert.equal(
    (await req(doctor, "/api/clinical/documents/" + document + "/content"))
      .status,
    403
  );
  assert.equal(
    (
      await req(
        doctor,
        "/api/clinical/appointments/" + appointment + "/plans",
        { title: "Denied", body: "Denied" }
      )
    ).status,
    403
  );
  assert.equal(
    (await req(patient, "/api/clinical/documents/" + document + "/content"))
      .status,
    200
  );
  assert.equal(
    (
      await req(patient, "/api/clinical/plans/" + plan + "/messages", {
        body: "Grant is off",
      })
    ).status,
    403
  );
  const move = await req(
    patient,
    "/api/clinical/appointments/" + appointment + "/reschedule",
    { date: nextDate, time: "11:00", consent: true }
  );
  assert.equal(move.status, 201);
  const moveId = (await move.json()).id;
  const [before] = await sql.execute<any[]>(
    "SELECT confirmedDate,confirmedTime FROM appointment_requests WHERE id=?",
    [appointment]
  );
  assert.equal(before[0].confirmedDate, date);
  assert.equal(
    (
      await req(outsider, "/api/clinical/reschedules/" + moveId + "/decide", {
        decision: "approved",
        availabilityConfirmed: true,
      })
    ).status,
    403
  );
  const choices = await Promise.all([
    req(doctor, "/api/clinical/reschedules/" + moveId + "/decide", {
      decision: "approved",
      availabilityConfirmed: true,
    }),
    req(doctor, "/api/clinical/reschedules/" + moveId + "/decide", {
      decision: "approved",
      availabilityConfirmed: true,
    }),
  ]);
  assert.deepEqual(choices.map(r => r.status).sort(), [200, 409]);
  const [after] = await sql.execute<any[]>(
    "SELECT confirmedDate,confirmedTime FROM appointment_requests WHERE id=?",
    [appointment]
  );
  assert.equal(after[0].confirmedDate, nextDate);
  assert.equal(after[0].confirmedTime, "11:00");
  assert.equal(
    (
      await req(
        patient,
        "/api/notifications",
        {
          emailEnabled: false,
          telegramEnabled: true,
          hourBefore: true,
          dayBefore: false,
          consent: true,
        },
        "PUT"
      )
    ).status,
    409
  );
  // Provider calls are mocked locally: never send fixture data to real Telegram/Resend.
  process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN =
    "123456789:" + "fixture_token_for_local_mock_only".padEnd(40, "_");
  let code = "",
    linkUpdate = true,
    providerCalls = 0,
    lastMessage = "",
    emailCalls = 0,
    lastEmail: any = null;
  globalThis.fetch = async (input: any, init?: any) => {
    const url = String(input);
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop();
      if (method === "getMe")
        return Response.json({
          ok: true,
          result: { username: "FixtureNotifyBot" },
        });
      if (method === "getUpdates") {
        const result = linkUpdate
          ? [
              {
                update_id: 1,
                message: {
                  chat: { id: 1234, type: "private" },
                  from: { id: 1234 },
                  text: "/start " + code,
                },
              },
            ]
          : [];
        linkUpdate = false;
        return Response.json({ ok: true, result });
      }
      if (method === "sendMessage") {
        providerCalls++;
        lastMessage = JSON.parse(init.body).text;
        return Response.json({ ok: true, result: { message_id: 1 } });
      }
      throw Error("Unexpected Telegram method");
    }
    if (url.startsWith("https://api.resend.com/")) {
      emailCalls++;
      lastEmail = JSON.parse(init.body);
      return Response.json({ id: "local-email-fixture" });
    }
    return realFetch(input, init);
  };
  const link = await req(patient, "/api/notifications/telegram/link", {});
  assert.equal(link.status, 200);
  code = new URL((await link.json()).url).searchParams.get("start")!;
  await notificationTick();
  const pref = await (await req(patient, "/api/notifications")).json();
  assert.equal(pref.preferences.telegramLinked, true);
  assert.equal(pref.preferences.telegramEnabled, false);
  assert.equal(
    (
      await req(
        patient,
        "/api/notifications",
        {
          emailEnabled: false,
          telegramEnabled: true,
          hourBefore: true,
          dayBefore: false,
          consent: true,
        },
        "PUT"
      )
    ).status,
    200
  );
  // Drain automatic booking events before testing the explicit selected channel.
  await notificationTick();
  providerCalls = 0;
  lastMessage = "";
  const oldEvent = randomUUID();
  await sql.execute(
    "INSERT INTO notification_events(id,eventKey,userId,channel,kind,referenceId,snapshot,state) VALUES (?,?,?,'telegram','hour',?,?,'pending')",
    [oldEvent, oldEvent, patient, appointment, date + "T10:00"]
  );
  const [oldRows] = await sql.execute<any[]>(
    "SELECT * FROM notification_events WHERE id=?",
    [oldEvent]
  );
  await dispatchNotification(oldRows[0]);
  const [oldState] = await sql.execute<any[]>(
    "SELECT state FROM notification_events WHERE id=?",
    [oldEvent]
  );
  assert.equal(oldState[0].state, "skipped");
  assert.equal(providerCalls, 0);
  assert.equal(
    (
      await req(patient, "/api/notifications/test", {
        channel: "telegram",
        consent: true,
      })
    ).status,
    200
  );
  await notificationTick();
  assert.equal(providerCalls, 1);
  assert.ok(!lastMessage.includes("LOCAL-PATIENT"));
  assert.ok(!lastMessage.includes("Fixture explanation"));
  assert.ok(lastMessage.includes("проверка уведомлений"));
  process.env.RESEND_API_KEY = "LOCAL_FAKE_EMAIL_KEY";
  process.env.RESEND_FROM = "Dental X AI <notify@example.test>";
  await sql.execute(
    "INSERT INTO social_identities(userId,provider,providerSubject,email,emailVerified) VALUES (?,'google',?,?,true)",
    [patient, randomUUID(), "fixture@example.test"]
  );
  assert.equal(
    (
      await req(
        patient,
        "/api/notifications",
        {
          emailEnabled: true,
          telegramEnabled: true,
          hourBefore: true,
          dayBefore: false,
          consent: true,
        },
        "PUT"
      )
    ).status,
    200
  );
  await notificationTick();
  emailCalls = 0;
  assert.equal(
    (
      await req(patient, "/api/notifications/test", {
        channel: "email",
        consent: true,
      })
    ).status,
    200
  );
  await notificationTick();
  assert.equal(emailCalls, 1);
  assert.equal(providerCalls, 1);
  assert.deepEqual(lastEmail.to, ["fixture@example.test"]);
  assert.ok(!lastEmail.text.includes("LOCAL-PATIENT"));
  assert.ok(!lastEmail.text.includes("Fixture explanation"));
  await req(
    patient,
    "/api/clinical/documents/" + document,
    undefined,
    "DELETE"
  );
  assert.equal(
    (await req(patient, "/api/clinical/documents/" + document + "/content"))
      .status,
    404
  );
  await req(patient, "/api/clinical/plans/" + plan, undefined, "DELETE");
  const [messages] = await sql.execute<any[]>(
    "SELECT COUNT(*) n FROM clinical_messages WHERE planId=?",
    [plan]
  );
  assert.equal(messages[0].n, 0);
  await sql.execute("DELETE FROM social_users WHERE id=?", [patient]);
  for (const table of [
    "clinical_grants",
    "clinical_plans",
    "clinical_documents",
    "appointment_reschedules",
    "notification_settings",
    "notification_events",
  ]) {
    const [rows] = await sql.execute<any[]>(
      "SELECT COUNT(*) n FROM " + table + " WHERE userId=?",
      [patient]
    );
    assert.equal(rows[0].n, 0);
  }
  console.log(
    JSON.stringify({
      passed: true,
      migrations: true,
      verifiedClinicIsolation: true,
      patientGrantRequired: true,
      revocationStopsImageAccess: true,
      realPlanAndMessages: true,
      rescheduleOneApproval: true,
      oldReminderSkipped: true,
      telegramPairingOptIn: true,
      mockedDeliveryNoHealthText: true,
      emailUsesVerifiedRecipient: true,
      testOnlySelectedChannel: true,
      individualDeletion: true,
      accountCascade: true,
      productionDataUntouched: true,
    })
  );
} finally {
  globalThis.fetch = realFetch;
  await sql.execute("DELETE FROM social_users WHERE id IN (?,?,?)", [
    patient,
    doctor,
    outsider,
  ]);
  await sql.execute("DELETE FROM booking_clinics WHERE id IN (?,?)", [
    clinic,
    otherClinic,
  ]);
  await sql.end();
  await new Promise<void>(r => server.close(() => r()));
}
process.exit(0);
