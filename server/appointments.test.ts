vi.mock("./clinicScheduling", async importOriginal => ({...await importOriginal<typeof import("./clinicScheduling")>(),loadClinicSchedule:vi.fn().mockResolvedValue(null),scheduleAssignment:vi.fn().mockResolvedValue({})}));
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (req: any, res: any, next: any) =>
    req.headers.origin === req.app.locals.origin
      ? next()
      : res.status(403).json({ error: "origin" }),
}));
import {
  bookingInput,
  clinicInput,
  registerAppointmentRoutes,
  registerAppointmentOwnerRoutes,
  validVisitDate,
} from "./appointments";
let server: Server,
  origin: string,
  queue: any[][],
  conditions: any[],
  writes: any[];
const id = "123e4567-e89b-42d3-a456-426614174000",
  clinic = "123e4567-e89b-42d3-a456-426614174001";
const input = () => ({
  clinicId: clinic,
  name: "Пациент",
  phone: "+7 777 123 45 67",
  date: "2026-11-11",
  time: "10:30",
  consent: true,
  requestId: id,
});
function database() {
  const d:any = {
    select: () => {
      const rows = queue.shift() || [];
      const chain: any = {
        from: () => chain,
        leftJoin: () => chain,
        where: (x: any) => {
          conditions.push(x);
          return chain;
        },
        orderBy: () => chain,
        limit: () => chain,
        for: () => chain,
        then: (yes: any, no: any) => Promise.resolve(rows).then(yes, no),
      };
      return chain;
    },
    insert: () => ({
      values: (v: any) => {
        writes.push(v);
        return {
          then: (yes: any, no: any) =>
            Promise.resolve([{ affectedRows: 1 }]).then(yes, no),
          onDuplicateKeyUpdate: () => Promise.resolve(),
        };
      },
    }),
    update: () => ({
      set: (v: any) => {
        writes.push(v);
        return {
          where: (x: any) => {
            conditions.push(x);
            return Promise.resolve([{ affectedRows: 1 }]);
          },
        };
      },
    }),
  };
  d.transaction=(fn:any)=>fn(d);return d;
}
const params = () =>
  conditions.map(x => new MySqlDialect().sqlToQuery(x).params);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
  queue = [];
  conditions = [];
  writes = [];
  mocks.db.mockResolvedValue(database());
  mocks.session.mockResolvedValue({ userId: "account-A" });
  const app = express();
  app.use(express.json());
  registerAppointmentRoutes(app);
  registerAppointmentOwnerRoutes(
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
  method = "POST"
) =>
  fetch(origin + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(owner ? { "x-test-owner": "true" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
describe("Real appointment boundaries", () => {
  it("validates real dates, future times, consent and forbids account IDs in patient input", () => {
    expect(bookingInput.safeParse(input()).success).toBe(true);
    for (const change of [
      { date: "2026-02-31" },
      { date: "2026-11-08" },
      { date: "2027-11-11" },
      { date: "2026-11-09", time: "10:30" },
      { time: "25:00" },
      { consent: false },
      { userId: "victim" },
    ])
      expect(bookingInput.safeParse({ ...input(), ...change }).success).toBe(
        false
      );
    expect(validVisitDate("2026-02-31")).toBe(false);
    expect(
      clinicInput.safeParse({
        name: "Clinic",
        address: "Address",
        phone: "+77771234567",
        agreementConfirmed: false,
        active: true,
      }).success
    ).toBe(false);
  });
  it("requires a real social session for reads and writes", async () => {
    mocks.session.mockResolvedValue(null);
    expect(
      (await request("/api/booking/appointments", undefined, false, "GET"))
        .status
    ).toBe(401);
    expect((await request("/api/booking/appointments", input())).status).toBe(
      401
    );
    expect(writes).toHaveLength(0);
  });
  it("never treats a social account as an owner", async () => {
    expect(
      (await request("/api/owner/booking", undefined, false, "GET")).status
    ).toBe(401);
    expect(
      (await request("/api/owner/booking/clinics", { active: true })).status
    ).toBe(401);
  });
  it("scopes patient reads and cancellation to the session user", async () => {
    await request("/api/booking/appointments", undefined, false, "GET");
    await request("/api/booking/appointments/" + id + "/cancel", {});
    expect(params()[0]).toContain("account-A");
    // The visit is read first (its freed time goes to the waiting list), then cancelled: both scoped to the user.
    expect(params()[1]).toContain("account-A");
    expect(params()[1]).toContain(id);
    expect(params()[2]).toContain("account-A");
    expect(params()[2]).toContain(id);
    expect(params()[2]).toContain("requested");
    expect(params()[2]).toContain("confirmed");
  });
  it("rejects bookings against missing or paused clinics", async () => {
    queue = [[], []];
    expect((await request("/api/booking/appointments", input())).status).toBe(
      409
    );
    expect(writes).toHaveLength(0);
  });
  it("creates a pending request with server-selected ownership and explicit consent", async () => {
    queue = [[], [{ id: clinic, name: "Connected clinic" }], []];
    const r = await request("/api/booking/appointments", input());
    expect(r.status).toBe(201);
    expect(writes[0]).toMatchObject({
      id,
      userId: "account-A",
      clinicId: clinic,
      name: "Пациент",
    });
    expect(writes[0].consentAt).toBeInstanceOf(Date);
    expect(writes[0].confirmedDate).toBeUndefined();
    // Booking consent switches service reminders on without a separate settings step.
    expect(writes[1]).toMatchObject({ userId: "account-A", hourBefore: true, dayBefore: true });
  });
  it("retries the same request id without inserting a duplicate", async () => {
    queue = [[{ id, userId: "account-A", status: "requested" }]];
    expect((await request("/api/booking/appointments", input())).status).toBe(
      200
    );
    expect(writes).toHaveLength(0);
  });
  it("forbids confirmation of cancelled visits and uses optimistic status updates", async () => {
    queue = [[{ id, clinicId: clinic, status: "cancelled" }],[{ id, clinicId: clinic, status: "cancelled" }]];
    expect(
      (
        await request(
          "/api/owner/booking/appointments/" + id,
          { status: "confirmed" },
          true,
          "PATCH"
        )
      ).status
    ).toBe(409);
    queue = [
      [
        {
          id,
          clinicId: clinic,
          status: "requested",
          requestedDate: "2026-11-11",
          requestedTime: "10:30",
        },
      ],
    ];
    queue.push(queue[0]);
    expect(
      (
        await request(
          "/api/owner/booking/appointments/" + id,
          { status: "confirmed" },
          true,
          "PATCH"
        )
      ).status
    ).toBe(200);
    expect(writes[0].slotKey).toBe(clinic + ":2026-11-11:10:30");
    expect(params().at(-1)).toContain("requested");
  });
  it("blocks cross-origin writes before saving data", async () => {
    const r = await fetch(origin + "/api/booking/appointments", {
      method: "POST",
      headers: {
        Origin: "https://foreign.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input()),
    });
    expect(r.status).toBe(403);
    expect(writes).toHaveLength(0);
  });
  it("does not accept payment proof or card details and cannot activate paid plans", async () => {
    const plans = await (
      await request("/api/subscriptions/plans", undefined, false, "GET")
    ).json();
    expect(plans.checkoutEnabled).toBe(false);
    expect(
      (await request("/api/subscriptions/checkout", { paid: true })).status
    ).toBe(503);
    expect(
      (
        await request("/api/subscriptions/requests", {
          plan: "doctor",
          amount: 1,
          card: "4242",
        })
      ).status
    ).toBe(400);
    expect(
      (await request("/api/subscriptions/requests", { plan: "doctor" })).status
    ).toBe(200);
    expect(writes[0]).toMatchObject({
      userId: "account-A",
      amount: 9900,
      plan: "doctor",
    });
    expect(writes[0].status).toBeUndefined();
  });
});
