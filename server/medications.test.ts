import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) => (r.headers.origin === r.app.locals.origin ? n() : s.status(403).end()),
}));
import { medicationInput, dueDoses, medicationText, registerMedicationRoutes, almatyDay } from "./medications";

let server: Server, origin: string, queue: any[][], writes: any[];
function database() {
  const chain = (rows: any[]) => {
    const c: any = { from: () => c, where: () => c, orderBy: () => c, limit: () => c, leftJoin: () => c, then: (y: any, n: any) => Promise.resolve(rows).then(y, n) };
    return c;
  };
  return {
    select: () => chain(queue.shift() || []),
    insert: () => ({ values: (v: any) => { writes.push({ insert: v }); const p: any = Promise.resolve(); p.onDuplicateKeyUpdate = () => Promise.resolve(); return p; } }),
    update: () => ({ set: (v: any) => ({ where: () => { writes.push({ update: v }); return Promise.resolve([{ affectedRows: 1 }]); } }) }),
    delete: () => ({ where: () => { writes.push({ delete: true }); return Promise.resolve(); } }),
  };
}
beforeEach(async () => {
  queue = [];
  writes = [];
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json());
  registerMedicationRoutes(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
  app.locals.origin = origin;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.clearAllMocks();
});
const send = (path: string, body: unknown, method = "POST") =>
  fetch(origin + path, { method, headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const course = { name: "Амоксициллин", dose: "1 таблетка", times: ["20:00", "08:00", "08:00"], startDate: "2026-12-01", endDate: "2026-12-07" };

describe("Medicine on a schedule", () => {
  it("checks the name, up to six times a day and a course of up to a year", () => {
    expect(medicationInput.parse(course).times).toEqual(["08:00", "20:00"]);
    expect(medicationInput.safeParse({ ...course, times: [] }).success).toBe(false);
    expect(medicationInput.safeParse({ ...course, times: ["25:00"] }).success).toBe(false);
    expect(medicationInput.safeParse({ ...course, times: ["01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00"] }).success).toBe(false);
    expect(medicationInput.safeParse({ ...course, endDate: "2026-11-30" }).success).toBe(false);
    expect(medicationInput.safeParse({ ...course, endDate: "2028-01-01" }).success).toBe(false);
    expect(medicationInput.safeParse({ ...course, name: " " }).success).toBe(false);
    expect(medicationInput.parse(course).showName).toBe(false);
  });
  it("is due from its time for half an hour, only on course days", () => {
    const r = { times: "08:00,20:00", startDate: "2026-12-01", endDate: "2026-12-07", active: true };
    expect(dueDoses(r, Date.parse("2026-12-05T08:10:00+05:00"))).toEqual([{ day: "2026-12-05", time: "08:00" }]);
    expect(dueDoses(r, Date.parse("2026-12-05T07:59:00+05:00"))).toEqual([]);
    expect(dueDoses(r, Date.parse("2026-12-05T08:31:00+05:00"))).toEqual([]);
    expect(dueDoses(r, Date.parse("2026-12-08T08:10:00+05:00"))).toEqual([]);
    expect(dueDoses({ ...r, active: false }, Date.parse("2026-12-05T08:10:00+05:00"))).toEqual([]);
    expect(almatyDay(Date.parse("2026-12-05T20:30:00Z"))).toBe("2026-12-06");
  });
  it("keeps the medicine's name off the lock screen unless asked", () => {
    const m = { name: "Амоксициллин", dose: "1 таблетка", showName: false };
    expect(medicationText(m, "Айша")).not.toContain("Амоксициллин");
    expect(medicationText({ ...m, showName: true }, "Айша")).toBe("Время принять: Амоксициллин — 1 таблетка · Айша");
    expect(medicationText(m, null, "kk")).toContain("дәрі");
  });
  it("adds a course for the patient, and for a family member only if it is theirs", async () => {
    expect((await send("/api/meds", course)).status).toBe(201);
    expect(writes[0].insert).toMatchObject({ userId: "account-A", times: "08:00,20:00", showName: false, familyId: null });
    writes = [];
    queue = [[]];
    expect((await send("/api/meds", { ...course, familyId: "6b0f7c2e-1111-4111-8111-111111111111" })).status).toBe(404);
    expect(writes).toHaveLength(0);
  });
  it("ticks off only today's dose at a time on the schedule", async () => {
    const day = almatyDay(Date.now());
    queue = [[{ id: "m1", times: "08:00,20:00", startDate: day, endDate: null, active: true }]];
    expect((await send("/api/meds/m1/taken", { time: "08:00", taken: true })).status).toBe(200);
    expect(writes[0].insert).toMatchObject({ reminderId: "m1", userId: "account-A", date: day, time: "08:00" });
    queue = [[{ id: "m1", times: "08:00,20:00", startDate: day, endDate: null, active: true }]];
    expect((await send("/api/meds/m1/taken", { time: "12:00", taken: true })).status).toBe(404);
    queue = [[]];
    expect((await send("/api/meds/m1/taken", { time: "08:00", taken: true })).status).toBe(404);
  });
  it("refuses another site and a signed-out visitor", async () => {
    const r = await fetch(origin + "/api/meds", { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" }, body: JSON.stringify(course) });
    expect(r.status).toBe(403);
    mocks.session.mockResolvedValue(null);
    expect((await send("/api/meds", course)).status).toBe(401);
    expect(writes).toHaveLength(0);
  });
});
