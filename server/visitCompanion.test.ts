import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mocks = vi.hoisted(() => ({ db: vi.fn(), session: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) =>
    r.headers.origin === r.app.locals.origin
      ? n()
      : s.status(403).json({ error: "origin" }),
}));
import {
  registerVisitCompanion,
  registerVisitCompanionOwner,
  preparationInput,
  visitFeedbackInput,
} from "./visitCompanion";
import {
  nextVisit,
  visitMoment,
  findHospitalRoute,
  checkInWindow,
  type HospitalMap,
} from "../shared/hospital-routing";

const id = "123e4567-e89b-42d3-a456-426614174002";
describe("visit selection and temporary hospital closures", () => {
  const visit = (x: any) => ({
    id: "a",
    status: "confirmed",
    confirmedDate: "2026-11-26",
    confirmedTime: "10:00",
    requestedDate: "2026-11-26",
    requestedTime: "10:00",
    ...x,
  });
  it("honours the hospital check-in window and includes both boundary instants", () => {
    const a = visit({}),
      at = visitMoment(a);
    expect(checkInWindow(a, 60, 120, at - 60 * 60000 - 1).state).toBe("early");
    expect(checkInWindow(a, 60, 120, at - 60 * 60000).state).toBe("open");
    expect(checkInWindow(a, 60, 120, at + 120 * 60000).state).toBe("open");
    expect(checkInWindow(a, 60, 120, at + 120 * 60000 + 1).state).toBe("late");
    expect(checkInWindow(a, 120, 60, at - 90 * 60000).state).toBe("open");
  });
  it("does not admit check-ins outside the appointment day or for an unconfirmed request", () => {
    const a = visit({ confirmedTime: "00:30" }),
      start = Date.parse("2026-11-26T00:00:00+05:00");
    expect(checkInWindow(a, 120, 120, start - 1).state).toBe("early");
    expect(checkInWindow(a, 120, 120, start).state).toBe("open");
    expect(
      checkInWindow(
        visit({ confirmedTime: "23:30" }),
        60,
        120,
        start + 86400000
      ).state
    ).toBe("late");
    expect(checkInWindow(visit({ status: "requested" })).state).toBe(
      "unconfirmed"
    );
  });
  it("prefers a confirmed visit to an unconfirmed request without mutating input", () => {
    const a = [
      visit({ id: "request", status: "requested", requestedTime: "09:00" }),
      visit({ id: "real" }),
    ];
    expect(nextVisit(a, Date.parse("2026-11-25T20:00Z"))?.id).toBe("real");
    expect(a[0].id).toBe("request");
  });
  it("uses Almaty dates at UTC day boundaries and keeps a same-day delayed visit visible", () => {
    const a = visit({ confirmedDate: "2026-11-26", confirmedTime: "00:01" });
    expect(nextVisit([a], Date.parse("2026-11-25T20:00Z"))?.id).toBe("a");
    expect(nextVisit([a], Date.parse("2026-11-26T20:00Z"))).toBeNull();
  });
  it("does not present cancelled, completed, invalid or undated confirmed entries as the next visit", () => {
    const now = Date.parse("2026-11-25T20:00Z");
    for (const x of [
      { status: "cancelled" },
      { status: "completed" },
      { confirmedDate: null },
      { confirmedTime: "invalid" },
    ])
      expect(nextVisit([visit(x)], now)).toBeNull();
    expect(
      visitMoment(visit({ status: "requested", requestedTime: "11:00" }))
    ).toBe(Date.parse("2026-11-26T11:00:00+05:00"));
  });
  it("takes an alternate path around a closed passage and returns no route if all connections close", () => {
    const map: HospitalMap = {
      nodes: [
        { id: "a", label: "A", floor: 1, x: 10, y: 10, kind: "entrance" },
        { id: "b", label: "B", floor: 1, x: 50, y: 10, kind: "corridor" },
        { id: "c", label: "C", floor: 1, x: 90, y: 10, kind: "room" },
      ],
      edges: [
        { from: "a", to: "c", meters: 5, stairs: false, closed: true },
        { from: "a", to: "b", meters: 10, stairs: false },
        { from: "b", to: "c", meters: 10, stairs: false },
      ],
    };
    expect(findHospitalRoute(map, "a", "c")?.meters).toBe(20);
    map.edges[1].closed = true;
    expect(findHospitalRoute(map, "a", "c")).toBeNull();
  });
});
describe("preparation and visit feedback authorization", () => {
  let server: Server,
    origin: string,
    queue: any[][],
    conditions: any[],
    writes: any[],
    patches: any[],
    changes: any[];
  function database() {
    const d: any = {
      select: () => {
        const rows = queue.shift() || [];
        const c: any = {
          from: () => c,
          innerJoin: () => c,
          where: (x: any) => {
            conditions.push(x);
            return c;
          },
          orderBy: () => c,
          groupBy: () => c,
          limit: () => c,
          for: () => c,
          then: (y: any, n: any) => Promise.resolve(rows).then(y, n),
        };
        return c;
      },
      insert: () => ({
        values: (v: any) => {
          writes.push(v);
          return {
            onDuplicateKeyUpdate: (p: any) => {
              patches.push(p.set);
              return Promise.resolve();
            },
          };
        },
      }),
      update: () => ({
        set: (v: any) => ({
          where: (x: any) => {
            conditions.push(x);
            changes.push(v);
            return Promise.resolve();
          },
        }),
      }),
    };
    d.transaction = (f: any) => f(d);
    return d;
  }
  beforeEach(async () => {
    queue = [];
    conditions = [];
    writes = [];
    patches = [];
    changes = [];
    mocks.session.mockResolvedValue({ userId: "account-A" });
    mocks.db.mockResolvedValue(database());
    const app = express();
    app.use(express.json());
    registerVisitCompanion(app);
    registerVisitCompanionOwner(app, r => r.headers["x-owner"] === "yes");
    server = createServer(app);
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    origin = "http://127.0.0.1:" + (server.address() as any).port;
    app.locals.origin = origin;
  });
  afterEach(async () => {
    await new Promise<void>(r => server.close(() => r()));
  });
  const params = () =>
    conditions.map(x => new MySqlDialect().sqlToQuery(x).params);
  async function req(
    path: string,
    body?: any,
    method = body ? "PUT" : "GET",
    headers: Record<string, string> = {}
  ) {
    const r = await fetch(origin + path, {
      method,
      headers: { origin, "Content-Type": "application/json", ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: r.status, body: await r.json() };
  }
  it("requires login and checks origin before any write", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await req("/api/hospitals/visits/notes")).status).toBe(401);
    mocks.session.mockResolvedValue({ userId: "account-A" });
    expect(
      (
        await req(
          "/api/hospitals/visits/" + id + "/preparation",
          { checklist: [], consent: true },
          "PUT",
          { origin: "https://evil.example" }
        )
      ).status
    ).toBe(403);
    expect(writes).toHaveLength(0);
  });
  it("rejects unsupported checklist entries, duplicates and missing consent", () => {
    for (const x of [
      { checklist: ["diagnosis"], consent: true },
      { checklist: ["documents", "documents"], consent: true },
      { checklist: [] },
      { checklist: [], consent: true, userId: "victim" },
    ])
      expect(preparationInput.safeParse(x).success).toBe(false);
  });
  it("bounds ratings and comment size while allowing normal multiline feedback", () => {
    expect(
      visitFeedbackInput.safeParse({
        rating: 5,
        feedback: "Запись удобна.\nТрудно найти вход.",
        consent: true,
      }).success
    ).toBe(true);
    for (const x of [
      { rating: 0 },
      { rating: 6 },
      { rating: 3.5 },
      { feedback: "x".repeat(501) },
      { feedback: "test\u0000" },
    ])
      expect(
        visitFeedbackInput.safeParse({
          rating: 5,
          feedback: "",
          consent: true,
          ...x,
        }).success
      ).toBe(false);
  });
  it("scopes the notes query to the current account", async () => {
    queue.push([]);
    expect((await req("/api/hospitals/visits/notes")).body.notes).toEqual([]);
    expect(params()[0]).toContain("account-A");
  });
  it("does not permit preparation for foreign or cancelled appointments", async () => {
    queue.push([], [{ id, status: "cancelled" }]);
    expect(
      (
        await req("/api/hospitals/visits/" + id + "/preparation", {
          checklist: ["documents"],
          consent: true,
        })
      ).status
    ).toBe(404);
    expect(
      (
        await req("/api/hospitals/visits/" + id + "/preparation", {
          checklist: ["documents"],
          consent: true,
        })
      ).status
    ).toBe(409);
    expect(writes).toHaveLength(0);
    expect(params()[0]).toContain("account-A");
  });
  it("saves preparation without overwriting an existing review", async () => {
    queue.push([{ id, status: "confirmed" }]);
    expect(
      (
        await req("/api/hospitals/visits/" + id + "/preparation", {
          checklist: ["documents", "questions"],
          consent: true,
        })
      ).status
    ).toBe(200);
    expect(writes[0].userId).toBe("account-A");
    expect(patches[0]).toEqual({ checklist: ["documents", "questions"] });
    expect(patches[0]).not.toHaveProperty("rating");
  });
  it("accepts feedback only after completion, without overwriting preparation", async () => {
    queue.push([{ id, status: "confirmed" }], [{ id, status: "completed" }]);
    const body = { rating: 4, feedback: "Трудно найти вход.", consent: true };
    expect(
      (await req("/api/hospitals/visits/" + id + "/feedback", body)).status
    ).toBe(409);
    expect(
      (await req("/api/hospitals/visits/" + id + "/feedback", body)).status
    ).toBe(200);
    expect(patches[0]).toMatchObject({ rating: 4, feedback: body.feedback });
    expect(patches[0]).not.toHaveProperty("checklist");
  });
  it("deletes only the account owner feedback and preserves checklist", async () => {
    expect(
      (
        await req(
          "/api/hospitals/visits/" + id + "/feedback",
          undefined,
          "DELETE"
        )
      ).status
    ).toBe(200);
    expect(params()[0]).toEqual([id, "account-A"]);
    expect(changes[0]).toEqual({
      rating: null,
      feedback: null,
      feedbackAt: null,
    });
  });
  it("limits review analytics to the platform owner", async () => {
    expect((await req("/api/owner/hospital-feedback")).status).toBe(401);
    queue.push([{ clinicName: "Test", total: 1, average: "4.0" }], []);
    const r = await req("/api/owner/hospital-feedback", undefined, "GET", {
      "x-owner": "yes",
    });
    expect(r.status).toBe(200);
    expect(r.body.summary[0].total).toBe(1);
  });
});
