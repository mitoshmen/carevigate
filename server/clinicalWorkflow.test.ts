vi.mock("./clinicScheduling", async importOriginal => ({...await importOriginal<typeof import("./clinicScheduling")>(),loadClinicSchedule:vi.fn().mockResolvedValue(null),scheduleAssignment:vi.fn().mockResolvedValue({})}));
import { beforeEach, afterEach, it, describe, expect, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) =>
    r.headers.origin === r.app.locals.origin ? n() : s.status(403).end(),
}));
import {
  registerClinicalRoutes,
  registerClinicalOwnerRoutes,
  cleanClinicalImage,
  moveInput,
} from "./clinicalWorkflow";
let server: Server,
  origin: string,
  queue: any[][],
  conditions: any[],
  writes: any[],
  updates: any[];
const id = "123e4567-e89b-42d3-a456-426614174000",
  clinic = "123e4567-e89b-42d3-a456-426614174001";
function database() {
  const d: any = {
    select: () => {
      const rows = queue.shift() || [];
      const c: any = {
        from: () => c,
        innerJoin: () => c,
        leftJoin: () => c,
        where: (x: any) => {
          conditions.push(x);
          return c;
        },
        orderBy: () => c,
        limit: () => c,
        for: () => c,
        then: (y: any, n: any) => Promise.resolve(rows).then(y, n),
      };
      return c;
    },
    insert: (table: any) => ({
      values: (v: any) => {
        writes.push(v);
        return {
          then: (y: any, n: any) =>
            Promise.resolve([{ affectedRows: 1 }]).then(y, n),
          onDuplicateKeyUpdate: (x: any) => {
            updates.push(x.set);
            return Promise.resolve();
          },
        };
      },
    }),
    update: () => ({
      set: (v: any) => ({
        where: (q: any) => {
          conditions.push(q);
          updates.push(v);
          return Promise.resolve([{ affectedRows: 1 }]);
        },
      }),
    }),
    delete: () => ({
      where: (q: any) => {
        conditions.push(q);
        return Promise.resolve();
      },
    }),
  };
  d.transaction = (f: any) => f(d);
  return d;
}
const params = () =>
  conditions.map(x => new MySqlDialect().sqlToQuery(x).params);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T12:00:00Z"));
  queue = [];
  conditions = [];
  writes = [];
  updates = [];
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json());
  registerClinicalRoutes(app);
  registerClinicalOwnerRoutes(
    app,
    r => r.headers["x-owner"] === "yes",
    (r, s) =>
      r.headers.origin === origin ? true : (s.status(403).end(), false)
  );
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
  app.locals.origin = origin;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.useRealTimers();
  vi.clearAllMocks();
});
const req = (
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  owner = false
) =>
  fetch(origin + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(owner ? { "x-owner": "yes" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
describe("Clinic verified access and patient sharing", () => {
  it("requires a social session for all clinical data and a separate owner session for verification", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await req("/api/clinical/history")).status).toBe(401);
    expect((await req("/api/owner/clinical")).status).toBe(401);
    expect(
      (await req("/api/owner/clinical/staff/" + id, { status: "verified" }))
        .status
    ).toBe(401);
  });
  it("denies another clinic even if the account claims a doctor role", async () => {
    queue = [[{ id, userId: "other-patient", clinicId: clinic }], []];
    expect((await req("/api/clinical/appointments/" + id)).status).toBe(404);
    expect(params()[1]).toContain("account-A");
    expect(params()[1]).toContain(clinic);
    expect(params()[1]).toContain("verified");
    const membershipQuery=new MySqlDialect().sqlToQuery(conditions[1]);
    expect(membershipQuery.sql).toContain('`booking_clinics`.`active`');
    expect(membershipQuery.params.slice(-2)).toEqual([true,true]);
    expect(writes).toHaveLength(0);
  });
  it("requires a separate active patient grant beyond verified staff membership", async () => {
    queue = [
      [{ id, userId: "patient-B", clinicId: clinic }],
      [{ staff: "verified" }],
      [],
    ];
    expect((await req("/api/clinical/appointments/" + id)).status).toBe(403);
    expect(params()[2]).toContain("patient-B");
    expect(params()[2]).toContain(clinic);
  });
  it("keeps history reads and individual deletion scoped to the patient account", async () => {
    await req("/api/clinical/history");
    await req("/api/clinical/plans/" + id, undefined, "DELETE");
    await req("/api/clinical/documents/" + id, undefined, "DELETE");
    expect(params().flat()).toContain("account-A");
    expect(
      params()
        .slice(-2)
        .every(p => p.includes("account-A"))
    ).toBe(true);
  });
  it("cannot grant access to another patient account", async () => {
    queue = [
      [{ id, userId: "other-patient", clinicId: clinic }],
      [{ verified: true }],
      [{ grant: true }],
    ];
    expect(
      (
        await req(
          "/api/clinical/appointments/" + id + "/access",
          { allow: true, consent: true },
          "PUT"
        )
      ).status
    ).toBe(403);
    expect(writes).toHaveLength(0);
  });
  it("requires explicit sharing consent and rejects forged author fields", async () => {
    expect(
      (
        await req(
          "/api/clinical/appointments/" + id + "/access",
          { allow: true, consent: false },
          "PUT"
        )
      ).status
    ).toBe(400);
    expect(
      (
        await req("/api/clinical/appointments/" + id + "/plans", {
          title: "t",
          body: "text",
          authorId: "other",
        })
      ).status
    ).toBe(400);
    expect(writes).toHaveLength(0);
  });
  it("publishes only with verified clinic access and stamps a verified author name from the server", async () => {
    queue = [
      [{ id, userId: "patient-B", clinicId: clinic }],
      [{ verified: true }],
      [{ grant: true }],
      [{ verifiedName: "Проверенное имя" }],
    ];
    expect(
      (
        await req("/api/clinical/appointments/" + id + "/plans", {
          title: "План",
          body: "Объяснение",
        })
      ).status
    ).toBe(201);
    expect(writes[0]).toMatchObject({
      authorId: "account-A",
      authorName: "Проверенное имя",
      userId: "patient-B",
      clinicId: clinic,
    });
  });
  it("allows an owner to revoke membership without pretending credentials are still valid", async () => {
    queue = [[{ booking_clinics: { agreementConfirmed: false } }]];
    expect(
      (
        await req(
          "/api/owner/clinical/staff/" + id,
          { status: "revoked" },
          "POST",
          true
        )
      ).status
    ).toBe(200);
    expect(updates[0]).toMatchObject({ status: "revoked", verifiedName: null });
  });
  it("validates future reschedule requests and does not accept privilege fields", () => {
    const p = { date: "2026-11-20", time: "10:30", consent: true };
    expect(moveInput.safeParse(p).success).toBe(true);
    for (const v of [
      { consent: false },
      { date: "2026-02-31" },
      { time: "25:00" },
      { status: "approved" },
    ])
      expect(moveInput.safeParse({ ...p, ...v }).success).toBe(false);
  });
  it("does not approve a stale reschedule after a different time was already confirmed", async () => {
    const r = {
      id,
      appointmentId: "appointment",
      status: "pending",
      previousDate: "2026-11-12",
      previousTime: "10:00",
      date: "2026-11-20",
      time: "11:00",
    };
    queue = [
      [r],
      [
        {
          id: "appointment",
          clinicId: clinic,
          status: "confirmed",
          confirmedDate: "2026-11-13",
          confirmedTime: "12:00",
        },
      ],
      [r],
    ];
    expect(
      (
        await req(
          "/api/owner/clinical/reschedules/" + id + "/decide",
          { decision: "approved", availabilityConfirmed: true },
          "POST",
          true
        )
      ).status
    ).toBe(409);
    expect(updates).toHaveLength(0);
  });
  it("accepts a bounded JPEG, strips metadata, and rejects active file formats", () => {
    const image =
      "data:image/jpeg;base64," +
      readFileSync("server/fixtures/avatar-512.jpg").toString("base64");
    expect(
      cleanClinicalImage(image).startsWith("data:image/jpeg;base64,")
    ).toBe(true);
    for (const x of [
      "data:image/svg+xml,<svg/>",
      "data:application/pdf;base64,ABC",
      "invalid",
    ])
      expect(() => cleanClinicalImage(x)).toThrow();
  });
});
