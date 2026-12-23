import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn(), manager: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./clinicAccess", () => ({ verifiedClinicManager: mocks.manager }));
vi.mock("./socialAuth", () => ({ getSession: mocks.session, requireSameOrigin: (_r: any, _s: any, n: any) => n() }));
import { clinicAnalytics, monthRange, previousMonth, registerClinicAnalytics, type AnalyticsRow } from "./clinicAnalytics";

const now = Date.parse("2026-12-06T12:00:00+05:00");
const row = (id: string, o: Partial<AnalyticsRow>): AnalyticsRow => ({
  id,
  status: "requested",
  source: "site",
  requestedDate: "2026-12-10",
  requestedTime: "10:00",
  confirmedDate: null,
  confirmedTime: null,
  createdAt: new Date("2026-12-01T06:00:00Z"),
  ...o,
});
const rows = [
  row("a", { status: "completed", source: "qr", confirmedDate: "2026-12-01", confirmedTime: "10:30" }), // Tuesday
  row("b", { status: "confirmed", source: "qr", confirmedDate: "2026-12-02", confirmedTime: "10:00" }), // past, never closed
  row("c", { status: "confirmed", source: "rebook", confirmedDate: "2026-12-08", confirmedTime: "15:00" }), // upcoming, Tuesday
  row("d", { status: "cancelled", source: "waitlist" }),
  row("e", { status: "requested", createdAt: new Date("2026-12-06T05:00:00Z") }),
];

describe("The clinic's own numbers", () => {
  it("counts requests by status and by where they came from", () => {
    const a = clinicAnalytics(rows, new Set(["c"]), [5, 4], now, 7);
    expect(a.total).toBe(5);
    expect(a.source).toEqual({ site: 1, qr: 2, rebook: 1, waitlist: 1 });
    expect(a.status).toEqual({ requested: 1, confirmed: 2, cancelled: 1, completed: 1 });
    expect(a.confirmRate).toBe(75);
    expect(a.cancelRate).toBe(20);
    expect(a.attendanceConfirmed).toBe(1);
    expect(a.upcoming).toBe(1);
    expect(a.rating).toBe(4.5);
  });
  it("does not call a past visit without an outcome a no-show", () => {
    const a = clinicAnalytics(rows, new Set(), [], now, 7);
    expect(a).toMatchObject({ past: 2, unclosed: 1, noShow: 0, closed: 1, noShowRate: 0 });
    expect(clinicAnalytics([rows[1]], new Set(), [], now, 7).noShowRate).toBeNull();
  });
  it("counts a visit the staff marked as missed, also earlier today", () => {
    const today = row("f", { status: "confirmed", confirmedDate: "2026-12-06", confirmedTime: "09:00", missed: true });
    const a = clinicAnalytics([rows[0], { ...rows[1], missed: true }, today, rows[2]], new Set(), [], now, 7);
    expect(a).toMatchObject({ past: 3, unclosed: 0, noShow: 2, closed: 3, noShowRate: 67, upcoming: 1 });
    // The first day of a clinic: finished visits of today count next to the missed one.
    const done = (id: string) => ({ ...today, id, status: "completed" as const, missed: false });
    expect(clinicAnalytics([today, done("g"), done("h"), done("i")], new Set(), [], now, 7)).toMatchObject({ closed: 4, noShow: 1, noShowRate: 25 });
  });
  it("finds the busiest day and hour by the agreed visit time", () => {
    const a = clinicAnalytics(rows, new Set(), [], now, 7);
    expect(a.hourFrom).toBe(8);
    expect(a.heat[1][10 - 8]).toBe(1); // Tuesday 10:30
    expect(a.heat[2][10 - 8]).toBe(1); // Wednesday 10:00
    expect(a.heat[1][15 - 8]).toBe(1); // Tuesday 15:00
    expect(a.peak).toEqual({ hour: 10, count: 2 });
  });
  it("lays requests out per day of the period, today last", () => {
    const a = clinicAnalytics(rows, new Set(), [], now, 7);
    expect(a.perDay).toHaveLength(7);
    expect(a.perDay.at(-1)).toEqual({ day: "2026-12-06", count: 1 });
    expect(a.perDay.find(x => x.day === "2026-12-01")?.count).toBe(4);
  });
  it("lays a calendar month out from its first to its last day", () => {
    const m = monthRange("2026-11")!;
    expect(m.days).toBe(30);
    expect(new Date(m.start).toISOString()).toBe("2026-10-31T19:00:00.000Z");
    expect(monthRange("2026-02")!.days).toBe(28);
    expect(monthRange("2026-13")).toBeNull();
    expect(previousMonth("2027-01")).toBe("2026-12");
    const a = clinicAnalytics(rows, new Set(), [], now, m.days, m.end - 1);
    expect(a.perDay[0].day).toBe("2026-11-01");
    expect(a.perDay.at(-1)!.day).toBe("2026-11-30");
  });
  it("gives nothing to divide when there are no requests", () => {
    const a = clinicAnalytics([], new Set(), [], now, 30);
    expect(a).toMatchObject({ total: 0, confirmRate: null, noShowRate: null, peak: null, rating: null });
  });
});

let server: Server, origin: string;
beforeEach(async () => {
  mocks.session.mockResolvedValue({ userId: "manager-1" });
  const chain = (rows: any[]) => {
    const c: any = { from: () => c, leftJoin: () => c, where: () => c, orderBy: () => c, limit: () => c, then: (y: any, n: any) => Promise.resolve(rows).then(y, n) };
    return c;
  };
  const queue = [rows, [], []];
  mocks.db.mockResolvedValue({ select: () => chain(queue.shift() || []) });
  const app = express();
  registerClinicAnalytics(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.clearAllMocks();
});
describe("The analytics endpoint", () => {
  it("is for the clinic's own managers only and returns counts without names", async () => {
    mocks.manager.mockResolvedValue(false);
    expect((await fetch(origin + "/api/clinic-desk/c1/analytics")).status).toBe(403);
    mocks.manager.mockResolvedValue(true);
    const r = await fetch(origin + "/api/clinic-desk/c1/analytics?days=90");
    const d = await r.json();
    expect(d.days).toBe(90);
    expect(d.total).toBe(5);
    expect(JSON.stringify(d)).not.toMatch(/name|phone|userId/);
  });
  it("reports a calendar month next to the month before it", async () => {
    mocks.manager.mockResolvedValue(true);
    const d = await (await fetch(origin + "/api/clinic-desk/c1/analytics?month=2026-11")).json();
    expect(d.month).toBe("2026-11");
    expect(d.perDay).toHaveLength(30);
    expect(d.total).toBe(5);
    expect(d.previous).toMatchObject({ month: "2026-10", total: 0 });
    expect((await fetch(origin + "/api/clinic-desk/c1/analytics?month=2099-01")).status).toBe(400);
    expect((await fetch(origin + "/api/clinic-desk/c1/analytics?month=nov")).status).toBe(400);
  });
  it("refuses a signed-out visitor", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await fetch(origin + "/api/clinic-desk/c1/analytics")).status).toBe(401);
  });
});
