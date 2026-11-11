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
  "mysql://root:life-local-test-only@127.0.0.1:13310/dental_life_test";
process.env.DATABASE_CA_CERT = "";
process.env.DATABASE_CA_CERT_PATH = "";
process.env.NODE_ENV = "test";
process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN = "";
process.env.RESEND_API_KEY = "";
process.env.RESEND_FROM = "";
const sql = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13310,
  user: "root",
  password: "life-local-test-only",
  database: "dental_life_test",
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
const {registerLifePlan}=await import('../server/lifePlan');
registerLifePlan(app);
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
 const get=async(user:string,path:string,body?:unknown,method?:string)=>{const r=await req(user,path,body,method);return {status:r.status,body:await r.json()};};
 const prefs={version:0,monthlyBudget:30000,weekdays:[6],timeWindow:'morning',worries:'Prefer clear explanations',importantDate:null,eventNote:'Travel',submit:false,consent:true};
 const url='/api/life-plan/'+appointment;
 assert.equal((await get(patient,'/api/life-plan')).body.appointments.length,1);
 assert.equal((await get(outsider,url)).status,404);
 assert.equal((await get(doctor,url,prefs,'PUT')).status,404);
 assert.equal((await get(patient,url,prefs,'PUT')).status,200);
 await sql.execute("INSERT INTO clinical_staff(id,userId,clinicId,qualification,status,verifiedName) VALUES (?,?,?,?,'verified',?)",[randomUUID(),doctor,clinic,'Test registry','Verified clinician']);
 assert.equal((await get(doctor,url)).status,403);
 await sql.execute('INSERT INTO clinical_grants(appointmentId,userId,clinicId,consentAt) VALUES (?,?,?,NOW())',[appointment,patient,clinic]);
 assert.equal((await get(doctor,url)).body.plan,null);
 assert.equal((await get(patient,url,{...prefs,version:1,submit:true},'PUT')).status,200);
 assert.equal((await get(doctor,url)).body.plan.worries,prefs.worries);
 const stepId=randomUUID();await sql.execute("INSERT INTO smile_items(id,userId,appointmentId,kind,source,label,body,priceKzt,state,authorId,authorName) VALUES (?,?,?,'step','doctor','Fixture stage','',40000,'planned',?,'Verified clinician')",[stepId,patient,appointment,doctor]);
 let d=(await get(doctor,url)).body;const review={version:d.plan.version,stepsHash:d.stepsHash,decision:'reviewed',note:'Reviewed financial preferences; timing discussed.',allocations:[{itemId:stepId,month:'2026-12'}],confirmed:true};
 assert.equal((await get(patient,url+'/review',review)).status,404);
 assert.equal((await get(doctor,url+'/review',{...review,allocations:[{itemId:randomUUID(),month:'2026-12'}]})).status,400);
 assert.equal((await get(doctor,url+'/review',review)).status,200);
 assert.equal((await get(doctor,url+'/review',review)).status,409);
 d=(await get(patient,url)).body;assert.equal(d.plan.effectiveStatus,'reviewed');assert.equal(d.budget.months['2026-12'].overBudget,true);assert.equal(d.budget.knownTotal,40000);
 await sql.execute('UPDATE smile_items SET priceKzt=45000,version=version+1 WHERE id=?',[stepId]);
 assert.equal((await get(patient,url)).body.plan.effectiveStatus,'outdated');
 assert.equal((await get(doctor,url+'/review',{...review,version:d.plan.version})).status,409);
 assert.equal((await get(patient,url,{...prefs,version:2,submit:true},'PUT')).status,409);
 assert.equal((await get(patient,url,{...prefs,version:3,submit:true},'PUT')).status,200);
 d=(await get(patient,url)).body;assert.equal(d.plan.reviewNote,null);assert.equal(d.plan.allocations.length,0);
 assert.equal((await get(doctor,url,undefined,'DELETE')).status,403);
 await sql.execute('UPDATE clinical_grants SET revokedAt=NOW() WHERE appointmentId=?',[appointment]);assert.equal((await get(doctor,url)).status,403);
 assert.equal((await get(patient,url,undefined,'DELETE')).status,200);
 assert.equal((await get(patient,url)).body.plan,null);
 assert.equal((await get(patient,url,{...prefs,version:0,submit:false},'PUT')).status,200);
 await sql.execute('DELETE FROM social_users WHERE id=?',[patient]);const [rows]:any=await sql.execute('SELECT id FROM life_plans WHERE userId=?',[patient]);assert.equal(rows.length,0);
 console.log(JSON.stringify({passed:true,realMigration:true,privateDraft:true,patientIsolation:true,verifiedDoctorAndGrant:true,versionConflicts:true,priceChangesInvalidateReview:true,budgetWarning:true,revocation:true,accountCascade:true,productionUntouched:true}));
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
