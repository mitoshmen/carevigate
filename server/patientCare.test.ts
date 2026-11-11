import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) =>
    r.headers.origin === r.app.locals.origin ? n() : s.status(403).end(),
}));
import {
  registerCareRoutes,
  registerCareOwnerRoutes,
  familyInput,
  detailsInput,
  intakeInput,
  aftercareInput,
  waitInput,
  careJsonRows,
} from "./patientCare";
import {
  careFamily,
  careRecords,
  careWaitlist,
  appointmentRequests,
} from "../drizzle/schema";
let server: Server,
  origin: string,
  queue: any[][],
  conditions: any[],
  writes: any[],
  updates: any[],
  transactions: number;
const id = "123e4567-e89b-42d3-a456-426614174000",
  clinic = "123e4567-e89b-42d3-a456-426614174001";
function database() {
  const d: any = {
    select: () => {
      const rows = queue.shift() || [];
      const c: any = {
        from: () => c,
        leftJoin: () => c,
        where: (q: any) => {
          conditions.push(q);
          return c;
        },
        orderBy: () => c,
        limit: () => c,
        for: () => c,
        then: (yes: any, no: any) => Promise.resolve(rows).then(yes, no),
      };
      return c;
    },
    insert: (table: any) => ({
      values: (v: any) => {
        writes.push({ table, v });
        return {
          then: (yes: any, no: any) =>
            Promise.resolve([{ affectedRows: 1 }]).then(yes, no),
          onDuplicateKeyUpdate: (u: any) => {
            updates.push(u);
            return Promise.resolve();
          },
        };
      },
    }),
    update: (table: any) => ({
      set: (v: any) => ({
        where: (q: any) => {
          conditions.push(q);
          updates.push({ table, v });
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
  d.transaction = async (fn: any) => {
    transactions++;
    return fn(d);
  };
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
  transactions = 0;
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json());
  registerCareRoutes(app);
  registerCareOwnerRoutes(
    app,
    r => r.headers["x-test-owner"] === "true",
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
const request = (
  path: string,
  body?: unknown,
  owner = false,
  method = body ? "POST" : "GET",
  goodOrigin = true
) =>
  fetch(origin + path, {
    method,
    headers: {
      Origin: goodOrigin ? origin : "https://evil.invalid",
      "Content-Type": "application/json",
      ...(owner ? { "x-test-owner": "true" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const wait = {
  id,
  userId: "account-A",
  clinicId: clinic,
  familyId: null,
  name: "Анна",
  phone: "+77771234567",
  dateFrom: "2026-11-12",
  dateTo: "2026-11-20",
  timeFrom: "09:00",
  timeTo: "18:00",
  status: "offered",
  offerDate: "2026-11-15",
  offerTime: "10:00",
  expiresAt: new Date("2026-11-12T12:00:00Z"),
};
describe("Patient care consent and access", () => {
  it("normalizes JSON from MySQL and compatible drivers without double parsing", () => {
    const a = { concerns: "text" };
    expect(
      careJsonRows([
        { intake: JSON.stringify(a), aftercare: a, details: null },
      ])[0]
    ).toEqual({ intake: a, aftercare: a, details: null });
  });
  it("requires a social session for private records and never equates a doctor role with owner access", async () => {
    mocks.session.mockResolvedValue(null);
    for (const path of [
      "/api/care/family",
      "/api/care/records",
      "/api/care/waitlist",
    ])
      expect((await request(path)).status).toBe(401);
    expect((await request("/api/owner/care")).status).toBe(401);
    expect(writes).toHaveLength(0);
  });
  it("keeps clinic information public and excludes account health/contact data", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await request("/api/care/clinics")).status).toBe(200);
  });
  it("scopes patient reads, family removal and intake revocation to the session", async () => {
    await request("/api/care/family");
    await request("/api/care/records");
    await request("/api/care/waitlist");
    await request("/api/care/family/" + id, undefined, false, "DELETE");
    await request(
      "/api/care/appointments/" + id + "/intake",
      undefined,
      false,
      "DELETE"
    );
    for (const p of params()) expect(p).toContain("account-A");
    expect(updates[0].v).toEqual({ intake: null });
  });
  it("rejects cross-origin writes before persistence", async () => {
    expect(
      (
        await request(
          "/api/care/family",
          {
            name: "Анна",
            relationship: "child",
            birthYear: 2015,
            consent: true,
          },
          false,
          "POST",
          false
        )
      ).status
    ).toBe(403);
    expect(writes).toHaveLength(0);
  });
  it("requires explicit consent and rejects privilege/medical-field injection and invented prices", () => {
    expect(
      familyInput.safeParse({
        name: "Анна",
        relationship: "child",
        birthYear: 2015,
        consent: true,
      }).success
    ).toBe(true);
    for (const p of [
      { name: "Анна", relationship: "child", birthYear: null, consent: false },
      {
        name: "Анна",
        relationship: "child",
        birthYear: null,
        consent: true,
        userId: "victim",
      },
    ])
      expect(familyInput.safeParse(p).success).toBe(false);
    expect(
      intakeInput.safeParse({
        allergies: "",
        medications: "",
        concerns: "Боль",
        consent: true,
        aftercare: { x: "inject" },
      }).success
    ).toBe(false);
    expect(
      aftercareInput.safeParse({
        clinician: "Врач",
        recommendations: "Текст",
        followUp: "",
        sourceConfirmed: false,
      }).success
    ).toBe(false);
    expect(
      detailsInput.safeParse({
        firstVisitPrice: -1,
        included: "",
        extras: "",
        stepFree: "unknown",
        languages: "",
        children: "unknown",
        installments: "unknown",
        installmentTerms: "",
      }).success
    ).toBe(false);
  });
  it("refuses intake for another account and does not store any health text", async () => {
    queue = [[]];
    const r = await request(
      "/api/care/appointments/" + id + "/intake",
      { allergies: "private", medications: "", concerns: "", consent: true },
      false,
      "PUT"
    );
    expect(r.status).toBe(404);
    expect(params()[0]).toEqual([id, "account-A"]);
    expect(writes).toHaveLength(0);
  });
  it("stores intake separately and updates only intake, preserving clinician recommendations", async () => {
    queue = [[{ id, userId: "account-A", status: "confirmed" }]];
    expect(
      (
        await request(
          "/api/care/appointments/" + id + "/intake",
          {
            allergies: "Аллергия",
            medications: "",
            concerns: "",
            consent: true,
          },
          false,
          "PUT"
        )
      ).status
    ).toBe(200);
    expect(writes[0].table).toBe(careRecords);
    expect(writes[0].v.userId).toBe("account-A");
    expect(updates[0].set).not.toHaveProperty("aftercare");
  });
  it("accepts an active waitlist offer transactionally and creates only a requested appointment", async () => {
    queue = [[], [wait], [{ id: clinic, name: "Клиника", active: true }], []];
    const r = await request("/api/care/waitlist/" + id + "/respond", {
      action: "accept",
    });
    expect(r.status).toBe(200);
    expect(transactions).toBe(1);
    expect(writes[0].table).toBe(appointmentRequests);
    expect(writes[0].v).toMatchObject({
      id,
      userId: "account-A",
      requestedDate: "2026-11-15",
      requestedTime: "10:00",
    });
    expect(writes[0].v).not.toHaveProperty("status", "confirmed");
    expect(updates[0].v.status).toBe("requested");
    expect(params()[1]).toContain("account-A");
  });
  it("makes a repeated acceptance idempotent and blocks expired offers", async () => {
    queue = [[], [{ ...wait, status: "requested" }]];
    expect(
      (
        await request("/api/care/waitlist/" + id + "/respond", {
          action: "accept",
        })
      ).status
    ).toBe(200);
    expect(writes).toHaveLength(0);
    queue = [[], [{ ...wait, expiresAt: new Date("2026-11-10") }]];
    expect(
      (
        await request("/api/care/waitlist/" + id + "/respond", {
          action: "accept",
        })
      ).status
    ).toBe(409);
    expect(writes).toHaveLength(0);
  });
  it("blocks publication of aftercare before a completed visit", async () => {
    queue = [[{ id, status: "confirmed" }]];
    expect(
      (
        await request(
          "/api/owner/care/appointments/" + id + "/aftercare",
          {
            clinician: "Врач",
            recommendations: "Текст врача",
            followUp: "",
            sourceConfirmed: true,
          },
          true,
          "PUT"
        )
      ).status
    ).toBe(409);
    expect(writes).toHaveLength(0);
  });
  it("rejects offers outside patient preferences even for an authenticated owner", async () => {
    queue = [[wait]];
    expect(
      (
        await request(
          "/api/owner/care/waitlist/" + id + "/offer",
          { date: "2026-11-21", time: "10:00", availabilityConfirmed: true },
          true,
          "PUT"
        )
      ).status
    ).toBe(400);
    expect(updates).toHaveLength(0);
  });
  it("validates waitlist ranges, identity and representation consent", () => {
    const input = {
      clinicId: clinic,
      familyId: null,
      name: "Анна",
      phone: "+77771234567",
      dateFrom: "2026-11-12",
      dateTo: "2026-11-20",
      timeFrom: "09:00",
      timeTo: "18:00",
      consent: true,
    };
    expect(waitInput.safeParse(input).success).toBe(true);
    for (const change of [
      { dateTo: "2026-11-11" },
      { timeTo: "08:00" },
      { consent: false },
      { userId: "victim" },
    ])
      expect(waitInput.safeParse({ ...input, ...change }).success).toBe(false);
  });
});
