/** Isolated fixture test only. Refuses all remote databases. */
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
process.env.DATABASE_URL =
  "mysql://root:care-local-test-only@127.0.0.1:13306/dental_care_test";
process.env.DATABASE_CA_CERT = "";
process.env.DATABASE_CA_CERT_PATH = "";
process.env.NODE_ENV = "test";
const sql = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13306,
  user: "root",
  password: "care-local-test-only",
  database: "dental_care_test",
});
assert.equal(sql.config.host, "127.0.0.1");
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
const { registerCareRoutes, registerCareOwnerRoutes } = await import(
  "../server/patientCare"
);
const { registerAppointmentRoutes } = await import("../server/appointments");
const user = randomUUID(),
  victim = randomUUID(),
  clinic = randomUUID(),
  token = randomUUID();
await sql.execute(
  "INSERT INTO social_users (id,displayName) VALUES (?,?),(?,?)",
  [user, "Local test", victim, "Other test"]
);
await sql.execute(
  "INSERT INTO social_sessions (id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)",
  [
    randomUUID(),
    user,
    createHash("sha256").update(token).digest("hex"),
    new Date(Date.now() + 3600000),
  ]
);
await sql.execute(
  "INSERT INTO booking_clinics (id,name,address,phone,agreementConfirmed,active) VALUES (?,?,?,?,true,true)",
  [clinic, "Test clinic", "Test address", "+77771234567"]
);
const app = express();
app.use(express.json());
registerAppointmentRoutes(app);
registerCareRoutes(app);
const {registerFamilySchedule}=await import('../server/familySchedule');
registerFamilySchedule(app);
registerCareOwnerRoutes(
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
process.env.APP_PUBLIC_ORIGIN = origin.replace("127.0.0.1", "localhost");
const req = (
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  owner = false
) =>
  fetch(origin + path, {
    method,
    headers: {
      Origin: process.env.APP_PUBLIC_ORIGIN!,
      "Content-Type": "application/json",
      Cookie: "dentalx_session=" + token,
      ...(owner ? { "x-local-owner": "yes" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
try {
  const f = await req("/api/care/family", {
    name: "Test child",
    relationship: "child",
    birthYear: 2015,
    consent: true,
  });
  assert.equal(f.status, 201);
  const family = (await f.json()).id;
  const foreign = randomUUID();
  await sql.execute(
    "INSERT INTO care_family (id,userId,name,relationship,consentAt) VALUES (?,?,?, ?,NOW())",
    [foreign, victim, "Private other child", "child"]
  );
  const profiles = await (await req("/api/care/family")).json();
  assert.equal(profiles.members.length, 1);
  assert.equal(profiles.members[0].id, family);
  const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const w = await req("/api/care/waitlist", {
    clinicId: clinic,
    familyId: family,
    name: "Guardian",
    phone: "+77771234567",
    dateFrom: date,
    dateTo: date,
    timeFrom: "09:00",
    timeTo: "18:00",
    consent: true,
  });
  assert.equal(w.status, 201);
  const wait = (await w.json()).id;
  assert.equal(
    (
      await req(
        "/api/owner/care/waitlist/" + wait + "/offer",
        { date, time: "10:00", availabilityConfirmed: true },
        "PUT",
        true
      )
    ).status,
    200
  );
  const results = await Promise.all([
    req("/api/care/waitlist/" + wait + "/respond", { action: "accept" }),
    req("/api/care/waitlist/" + wait + "/respond", { action: "accept" }),
  ]);
  assert.deepEqual(
    results.map(r => r.status),
    [200, 200]
  );
  const [rows] = await sql.execute<any[]>(
    "SELECT * FROM appointment_requests WHERE id=?",
    [wait]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "requested");
  assert.equal(rows[0].name, "Test child");
  assert.equal(rows[0].familyId, family);
  const foreignVisit=randomUUID();
  await sql.execute("INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,status,consentAt) VALUES (?,?,?,?,?,?,?,?, 'requested',NOW())",[foreignVisit,victim,clinic,'Test clinic','FOREIGN-PRIVATE-PATIENT','+77771234567',date,'10:00']);
  const month=date.slice(0,7);const schedule=await(await req('/api/family-schedule?month='+month)).json();
  assert.equal(schedule.members.length,1);assert.equal(schedule.appointments.length,1);assert.equal(schedule.appointments[0].familyId,family);assert.equal('phone' in schedule.appointments[0],false);assert.ok(!JSON.stringify(schedule).includes('FOREIGN-PRIVATE'));
  const [year,number]=month.split('-').map(Number),movedDate=new Date(Date.UTC(year,number,1)).toISOString().slice(0,10);
  await sql.execute("UPDATE appointment_requests SET status='confirmed',confirmedDate=?,confirmedTime='11:00' WHERE id=?",[movedDate,wait]);
  assert.equal((await(await req('/api/family-schedule?month='+month)).json()).appointments.length,0);
  const moved=await(await req('/api/family-schedule?month='+movedDate.slice(0,7))).json();assert.equal(moved.appointments.length,1);assert.equal(moved.appointments[0].date,movedDate);assert.equal(moved.appointments[0].time,'11:00');
  await sql.execute("UPDATE appointment_requests SET status='requested',confirmedDate=NULL,confirmedTime=NULL WHERE id=?",[wait]);

  assert.equal(
    (
      await req(
        "/api/care/appointments/" + wait + "/intake",
        {
          allergies: "Fixture allergy",
          medications: "",
          concerns: "Fixture question",
          consent: true,
        },
        "PUT"
      )
    ).status,
    200
  );
  assert.equal(
    (
      await req(
        "/api/owner/care/appointments/" + wait + "/aftercare",
        {
          clinician: "Fixture clinician",
          recommendations: "Fixture recommendation",
          followUp: "Contact clinic",
          sourceConfirmed: true,
        },
        "PUT",
        true
      )
    ).status,
    409
  );
  await sql.execute(
    "UPDATE appointment_requests SET status='completed' WHERE id=?",
    [wait]
  );
  assert.equal(
    (
      await req(
        "/api/owner/care/appointments/" + wait + "/aftercare",
        {
          clinician: "Fixture clinician",
          recommendations: "Fixture recommendation",
          followUp: "Contact clinic",
          sourceConfirmed: true,
        },
        "PUT",
        true
      )
    ).status,
    200
  );
  const record = (await (await req("/api/care/records")).json()).records[0];
  assert.equal(record.intake.allergies, "Fixture allergy");
  assert.equal(record.aftercare.clinician, "Fixture clinician");
  assert.equal(
    (
      await req(
        "/api/care/appointments/" + wait + "/intake",
        undefined,
        "DELETE"
      )
    ).status,
    200
  );
  const cleared = (await (await req("/api/care/records")).json()).records[0];
  assert.equal(cleared.intake, null);
  assert.equal(cleared.aftercare.recommendations, "Fixture recommendation");
  await req("/api/care/family/" + family, undefined, "DELETE");
  const [linked] = await sql.execute<any[]>(
    "SELECT familyId,name FROM appointment_requests WHERE id=?",
    [wait]
  );
  assert.equal(linked[0].familyId, null);
  assert.equal(linked[0].name, "Test child");
  const withoutProfile=await(await req('/api/family-schedule?month='+month)).json();assert.equal(withoutProfile.members.length,0);assert.equal(withoutProfile.appointments[0].name,'Test child');assert.equal(withoutProfile.appointments[0].familyId,null);
  await sql.execute("DELETE FROM social_users WHERE id=?", [user]);
  for (const table of [
    "care_records",
    "care_waitlist",
    "care_family",
    "appointment_requests",
  ]) {
    const [r] = await sql.execute<any[]>(
      "SELECT COUNT(*) n FROM " + table + " WHERE userId=?",
      [user]
    );
    assert.equal(r[0].n, 0);
  }
  console.log(
    JSON.stringify({
      passed: true,
      isolatedDatabase: true,
      migrations: true,
      concurrentAcceptExactlyOnce: true,
      familyOwnership: true,
      privateFamilySchedule:true,
      monthUsesRescheduledTime:true,
      intakeRevocationPreservesAftercare: true,
      accountCascadeDeletion: true,
    })
  );
} finally {
  await sql.execute("DELETE FROM social_users WHERE id IN (?,?)", [
    user,
    victim,
  ]);
  await sql.execute("DELETE FROM care_clinics WHERE clinicId=?", [clinic]);
  await sql.execute("DELETE FROM booking_clinics WHERE id=?", [clinic]);
  await sql.end();
  await new Promise<void>(r => server.close(() => r()));
}
process.exit(0);
