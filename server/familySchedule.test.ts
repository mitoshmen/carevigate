import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mock = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mock.db }));
vi.mock("./socialAuth", () => ({ getSession: mock.session }));
import { registerFamilySchedule, scheduleMonthBounds } from "./familySchedule";
import fs from "node:fs";
import vm from "node:vm";
const context: any = { Intl, Date };
vm.runInNewContext(
  fs.readFileSync("demo/family-schedule-model.js", "utf8"),
  context
);
const M = context.DentalFamilyScheduleModel;
let server: any, base: string, where: any[], queue: any[][];
beforeEach(async () => {
  where = [];
  queue = [];
  mock.session.mockResolvedValue({ userId: "owner-fixture" });
  mock.db.mockResolvedValue({
    select: () => {
      const rows = queue.shift() || [];
      const chain: any = {
        from: () => chain,
        leftJoin: () => chain,
        where: (q: any) => {
          where.push(q);
          return chain;
        },
        orderBy: () => chain,
        limit: () => chain,
        then: (ok: any, no: any) => Promise.resolve(rows).then(ok, no),
      };
      return chain;
    },
  });
  const app = express();
  registerFamilySchedule(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.clearAllMocks();
});
describe("private family schedule", () => {
  it("rejects invalid month ranges and calculates leap years", () => {
    expect(scheduleMonthBounds("2028-02")).toEqual({
      month: "2028-02",
      start: "2028-02-01",
      end: "2028-03-01",
    });
    expect(scheduleMonthBounds("2026-12")?.end).toBe("2027-01-01");
    for (const value of [
      "2026-13",
      "2026-00",
      "invalid",
      undefined,
      {},
      "2026-01 OR 1=1",
    ])
      expect(scheduleMonthBounds(value)).toBeNull();
    expect(M.monthInfo("2028-02").count).toBe(29);
  });
  it("does not read private records for anonymous callers", async () => {
    mock.session.mockResolvedValue(null);
    const r = await fetch(base + "/api/family-schedule?month=2026-11");
    expect(r.status).toBe(401);
    expect(mock.db).not.toHaveBeenCalled();
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("scopes both queries to the session user and bounds month data", async () => {
    queue = [[{ id: "child", name: "Fixture child" }], [{ id: "visit" }]];
    const r = await fetch(base + "/api/family-schedule?month=2026-11");
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.members[0].name).toBe("Fixture child");
    expect(d.timeZone).toBe("Asia/Almaty");
    expect(d.truncated).toBe(false);
    expect(where).toHaveLength(2);
    for (const q of where) {
      const built = new MySqlDialect().sqlToQuery(q);
      expect(built.params).toContain("owner-fixture");
    }
    const query = new MySqlDialect().sqlToQuery(where[1]);
    expect(query.params).toContain("2026-11-01");
    expect(query.params).toContain("2026-12-01");
  });
  it("does not accept a caller-supplied owner id and reports truncation", async () => {
    expect(
      (await fetch(base + "/api/family-schedule?month=2026-11&userId=other"))
        .status
    ).toBe(400);
    expect(mock.db).not.toHaveBeenCalled();
    queue = [[], Array.from({ length: 501 }, (_, i) => ({ id: String(i) }))];
    const d = await (
      await fetch(base + "/api/family-schedule?month=2026-11")
    ).json();
    expect(d.appointments).toHaveLength(500);
    expect(d.truncated).toBe(true);
  });
  it("uses confirmed times after rescheduling and excludes inactive, unconfirmed and past visits from warnings", () => {
    const now = Date.parse("2026-11-20T00:00:00+05:00");
    const a = {
      id: "a",
      status: "confirmed",
      requestedDate: "2026-11-19",
      requestedTime: "08:00",
      confirmedDate: "2026-11-20",
      confirmedTime: "10:00",
    };
    const b = { ...a, id: "b", confirmedTime: "10:15" };
    const rows = [
      a,
      b,
      { ...b, id: "cancelled", status: "cancelled" },
      { ...b, id: "requested", status: "requested" },
      { ...b, id: "past", confirmedDate: "2026-11-19" },
      { ...b, id: "missing", confirmedDate: null, confirmedTime: null },
    ];
    expect(M.visits([a])[0].date).toBe("2026-11-20");
    expect(M.closeVisits(rows, 60, now).total).toBe(1);
    expect(M.closeVisits(rows, 15, now).total).toBe(0);
    expect(
      M.closeVisits([a, { ...b, confirmedTime: "10:00" }], 15, now).pairs[0]
        .gapMinutes
    ).toBe(0);
  });
  it("respects UTC+5 at midnight, invalid dates and bounded warning output", () => {
    expect(M.today(Date.parse("2026-11-19T20:30:00Z"))).toBe("2026-11-20");
    expect(M.stamp("2026-02-30", "10:00")).toBeNull();
    expect(M.shift("2026-12", 1)).toBe("2027-01");
    const rows = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      status: "confirmed",
      confirmedDate: "2026-11-20",
      confirmedTime: "10:00",
    }));
    const result = M.closeVisits(rows, 60, 0);
    expect(result.total).toBe(435);
    expect(result.pairs).toHaveLength(20);
    expect(result.more).toBe(true);
  });
});
