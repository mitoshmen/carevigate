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
  "mysql://root:smile-local-test-only@127.0.0.1:13309/dental_smile_test";
process.env.DATABASE_CA_CERT = "";
process.env.DATABASE_CA_CERT_PATH = "";
process.env.NODE_ENV = "test";
process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN = "";
process.env.RESEND_API_KEY = "";
process.env.RESEND_FROM = "";
const sql = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13309,
  user: "root",
  password: "smile-local-test-only",
  database: "dental_smile_test",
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
const { registerSmileRoutes } = await import("../server/smile");
const { registerSocialAuthRoutes } = await import("../server/socialAuth");
const { registerOwnerUsers } = await import("../server/ownerUsers");
registerSmileRoutes(app);
registerSocialAuthRoutes(app);
registerOwnerUsers(
  app,
  r => r.headers["x-local-owner"] === "yes",
  (r, s) =>
    r.headers.origin === process.env.APP_PUBLIC_ORIGIN
      ? true
      : (s.status(403).end(), false)
);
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
  const get = async (
    user: string,
    path: string,
    body?: unknown,
    method?: string,
    owner = false
  ) => {
    const r = await req(user, path, body, method, owner);
    return { status: r.status, body: await r.json() };
  };
  assert.equal(
    (
      await get(
        patient,
        "/api/auth/profile",
        { name: "New name", role: "doctor", language: "ru" },
        "PUT"
      )
    ).status,
    403
  );
  assert.equal(
    (
      await get(
        patient,
        "/api/auth/profile",
        { name: "New name", role: "patient", language: "ru" },
        "PUT"
      )
    ).status,
    200
  );
  await sql.execute("DELETE FROM social_profiles WHERE userId=?", [outsider]);
  assert.equal((await get(outsider, "/api/auth/me")).body.user.profile, null);
  assert.equal(
    (
      await get(
        outsider,
        "/api/auth/profile",
        { name: "New doctor", role: "doctor", language: "ru" },
        "PUT"
      )
    ).status,
    200
  );
  assert.equal(
    (
      await get(
        outsider,
        "/api/auth/profile",
        { name: "New doctor", role: "patient", language: "ru" },
        "PUT"
      )
    ).status,
    403
  );
  const note = {
    tooth: 16,
    label: "My note",
    body: "Question for clinician",
    kind: "note",
    appointmentId: appointment,
    consent: true,
  };
  const created = await get(patient, "/api/smile/personal", note);
  assert.equal(created.status, 201);
  const noteId = created.body.id;
  assert.equal(
    (await get(outsider, "/api/smile/items/" + noteId, undefined, "DELETE"))
      .status,
    404
  );
  assert.equal(
    (await get(patient, "/api/smile/personal", { ...note, priceKzt: 100 }))
      .status,
    400
  );
  assert.equal(
    (await get(patient, "/api/smile/personal", { ...note, tooth: 19 })).status,
    400
  );
  await sql.execute(
    "INSERT INTO clinical_staff(id,userId,clinicId,qualification,status,verifiedName) VALUES (?,?,?,?,'verified',?)",
    [randomUUID(), doctor, clinic, "Test registry", "Verified clinician"]
  );
  const step = {
    tooth: 16,
    label: "Treatment stage",
    body: "Discuss at visit",
    kind: "step",
    priceKzt: null,
    state: "planned",
  };
  assert.equal(
    (
      await get(
        doctor,
        "/api/smile/appointments/" + appointment + "/staff",
        step
      )
    ).status,
    403
  );
  assert.equal(
    (
      await get(
        patient,
        "/api/clinical/appointments/" + appointment + "/access",
        { allow: true, consent: true },
        "PUT"
      )
    ).status,
    200
  );
  const stage = await get(
    doctor,
    "/api/smile/appointments/" + appointment + "/staff",
    step
  );
  assert.equal(stage.status, 201);
  const edit = {
    version: 0,
    label: step.label,
    body: step.body,
    priceKzt: 20000,
    state: "done",
  };
  assert.equal(
    (await get(patient, "/api/smile/items/" + stage.body.id, edit, "PATCH"))
      .status,
    404
  );
  assert.equal(
    (await get(doctor, "/api/smile/items/" + stage.body.id, edit, "PATCH"))
      .status,
    200
  );
  assert.equal(
    (await get(doctor, "/api/smile/items/" + stage.body.id, edit, "PATCH"))
      .status,
    409
  );
  assert.equal(
    (await get(outsider, "/api/smile/appointments/" + appointment)).status,
    404
  );
  const routine = await get(patient, "/api/smile/personal", {
    ...note,
    kind: "routine",
    label: "Evening habit",
  });
  assert.equal(routine.status, 201);
  assert.equal(
    (
      await get(
        patient,
        "/api/smile/routines/" + routine.body.id + "/check",
        { checked: true },
        "PUT"
      )
    ).status,
    200
  );
  assert.equal(
    (
      await get(
        doctor,
        "/api/smile/routines/" + routine.body.id + "/check",
        { checked: true },
        "PUT"
      )
    ).status,
    404
  );
  const own = await get(patient, "/api/smile");
  assert.equal(own.body.checks.filter((x: any) => x.checked).length, 1);
  assert.equal(
    own.body.items.find((x: any) => x.id === stage.body.id).priceKzt,
    20000
  );
  assert.equal((await get(patient, "/api/owner/users")).status, 401);
  const change = {
    role: "patient",
    reason: "Local test role correction",
    confirmed: true,
  };
  assert.equal(
    (
      await get(
        patient,
        "/api/owner/users/" + doctor + "/role",
        change,
        "PUT",
        true
      )
    ).status,
    200
  );
  const [staffRows]: any = await sql.execute(
    "SELECT status FROM clinical_staff WHERE userId=?",
    [doctor]
  );
  assert.equal(staffRows[0].status, "revoked");
  assert.equal(
    (
      await get(
        doctor,
        "/api/smile/appointments/" + appointment + "/staff",
        step
      )
    ).status,
    404
  );
  const users = await get(
    patient,
    "/api/owner/users",
    undefined,
    undefined,
    true
  );
  assert.equal(users.body.audit.length, 1);
  await sql.execute("DELETE FROM social_users WHERE id=?", [patient]);
  const [rows]: any = await sql.execute(
    "SELECT id FROM smile_items WHERE userId=?",
    [patient]
  );
  assert.equal(rows.length, 0);
  console.log(
    JSON.stringify({
      passed: true,
      roleLock: true,
      firstRoleChoice: true,
      ownerAudit: true,
      revokedDoctorAccess: true,
      patientIsolation: true,
      clinicalConsent: true,
      optimisticVersion: true,
      routines: true,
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
