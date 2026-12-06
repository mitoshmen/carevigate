import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn(), manager: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./clinicAccess", () => ({ verifiedClinicManager: mocks.manager }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) => (r.headers.origin === r.app.locals.origin ? n() : s.status(403).end()),
}));
import { registerReviewRoutes, reviewInput, resetRatingsCache } from "./clinicReviews";

let server: Server, origin: string, queue: any[][], writes: any[];
function database() {
  return {
    select: () => {
      const rows = queue.shift() || [];
      const c: any = { from: () => c, where: () => c, orderBy: () => c, limit: () => c, innerJoin: () => c, groupBy: () => c, then: (y: any, n: any) => Promise.resolve(rows).then(y, n) };
      return c;
    },
    insert: () => ({ values: (v: any) => ({ onDuplicateKeyUpdate: (u: any) => { writes.push({ insert: v, update: u.set }); return Promise.resolve(); } }) }),
  };
}
beforeEach(async () => {
  queue = [];
  writes = [];
  resetRatingsCache();
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json());
  registerReviewRoutes(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
  app.locals.origin = origin;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.clearAllMocks();
});
const put = (id: string, body: unknown) =>
  fetch(origin + "/api/booking/appointments/" + id + "/review", { method: "PUT", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("Rating a finished visit", () => {
  it("takes 1 to 5 stars and a short, cleaned comment", () => {
    expect(reviewInput.safeParse({ rating: 0 }).success).toBe(false);
    expect(reviewInput.safeParse({ rating: 6 }).success).toBe(false);
    expect(reviewInput.safeParse({ rating: 4.5 }).success).toBe(false);
    expect(reviewInput.safeParse({ rating: 5, comment: "x".repeat(501) }).success).toBe(false);
    expect(reviewInput.safeParse({ rating: 5, extra: 1 }).success).toBe(false);
    expect(reviewInput.parse({ rating: 4, comment: "  Хорошо​\n\nвсё  " })).toEqual({ rating: 4, comment: "Хорошо всё" });
  });
  it("saves the rating only for the patient's own finished visit", async () => {
    queue = [[]];
    expect((await put("a1", { rating: 5 })).status).toBe(404);
    queue = [[{ id: "a1", clinicId: "c1", status: "confirmed" }]];
    expect((await put("a1", { rating: 5 })).status).toBe(409);
    queue = [[{ id: "a1", clinicId: "c1", status: "completed" }], []];
    const ok = await put("a1", { rating: 5, comment: "Спасибо врачу" });
    expect(ok.status).toBe(200);
    expect(writes[0].insert).toEqual({ appointmentId: "a1", userId: "account-A", clinicId: "c1", rating: 5, comment: "Спасибо врачу" });
  });
  it("lets the patient change it for 30 days only", async () => {
    queue = [[{ id: "a1", clinicId: "c1", status: "completed" }], [{ createdAt: new Date(Date.now() - 31 * 86400000) }]];
    expect((await put("a1", { rating: 2 })).status).toBe(409);
    queue = [[{ id: "a1", clinicId: "c1", status: "completed" }], [{ createdAt: new Date(Date.now() - 86400000) }]];
    expect((await put("a1", { rating: 2 })).status).toBe(200);
    expect(writes[0].update).toEqual({ rating: 2, comment: null });
  });
  it("refuses another site and a signed-out visitor", async () => {
    const r = await fetch(origin + "/api/booking/appointments/a1/review", { method: "PUT", headers: { Origin: "https://evil.example", "Content-Type": "application/json" }, body: "{\"rating\":5}" });
    expect(r.status).toBe(403);
    mocks.session.mockResolvedValue(null);
    expect((await put("a1", { rating: 5 })).status).toBe(401);
    expect(writes).toHaveLength(0);
  });
  it("shows the comments to the clinic's own managers only, without names", async () => {
    mocks.manager.mockResolvedValue(false);
    expect((await fetch(origin + "/api/clinic-desk/c1/reviews")).status).toBe(403);
    mocks.manager.mockResolvedValue(true);
    queue = [[{ rating: 5, comment: "Отлично", visitDate: "2026-12-01", visitTime: "10:00" }, { rating: 4, comment: null, visitDate: "2026-11-20", visitTime: "12:00" }]];
    const d = await (await fetch(origin + "/api/clinic-desk/c1/reviews")).json();
    expect(d).toMatchObject({ rating: 4.5, count: 2 });
    expect(JSON.stringify(d)).not.toMatch(/name|phone|userId/);
  });
});
