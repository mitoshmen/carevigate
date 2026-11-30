vi.mock("./clinicScheduling", async importOriginal => ({...await importOriginal<typeof import("./clinicScheduling")>(),loadClinicSchedule:vi.fn().mockResolvedValue(null),scheduleAssignment:vi.fn().mockResolvedValue({})}));
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({ getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) => r.headers.origin === r.app.locals.origin ? n() : s.status(403).end() }));
import { registerClinicDesk, registerClinicDeskOwner } from "./clinicDesk";
let server: Server, origin: string, queue: any[][], conditions: any[], projections: any[], writes: any[], locks: string[];
const clinic = "123e4567-e89b-42d3-a456-426614174001", user = "123e4567-e89b-42d3-a456-426614174002", id = "123e4567-e89b-42d3-a456-426614174003";
const visit = () => ({ id, clinicId: clinic, status: "requested", requestedDate: "2026-12-01", requestedTime: "10:00" });
function database() {
  const d: any = { select: (fields: any) => {
    projections.push(fields); const rows = queue.shift() || [];
    const c: any = { from: () => c, innerJoin: () => c, leftJoin: () => c, orderBy: () => c, limit: () => c,
      where: (x: any) => { conditions.push(x); return c; }, for: (kind: string) => { locks.push(kind); return c; },
      then: (a: any, b: any) => Promise.resolve(rows).then(a, b) }; return c;
  }, update: () => ({ set: (v: any) => ({ where: (q: any) => { writes.push(v); conditions.push(q); return Promise.resolve([{ affectedRows: 1 }]); } }) }),
    insert: () => ({ values: (v: any) => { writes.push(v); return { then: (a: any, b: any) => Promise.resolve().then(a, b), onDuplicateKeyUpdate: () => Promise.resolve() }; } }) };
  d.transaction = (fn: any) => fn(d); return d;
}
const params = () => conditions.map(x => new MySqlDialect().sqlToQuery(x).params);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  queue = []; conditions = []; projections = []; writes = []; locks = [];
  mocks.session.mockResolvedValue({ userId: user }); mocks.db.mockResolvedValue(database());
  const app = express(); app.use(express.json()); registerClinicDesk(app);
  registerClinicDeskOwner(app, r => r.headers["x-owner"] === "yes", (r, s) => r.headers.origin === origin ? true : (s.status(403).end(), false));
  server = createServer(app); await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port; app.locals.origin = origin;
});
afterEach(async () => { await new Promise<void>(r => server.close(() => r())); vi.useRealTimers(); vi.clearAllMocks(); });
const req = (path: string, body?: any, owner = false, method = body ? "PATCH" : "GET", requestOrigin?: string) => fetch(origin + path,
  { method, headers: { Origin: requestOrigin || origin, "Content-Type": "application/json", ...(owner ? { "x-owner": "yes" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
const path = () => `/api/clinic-desk/${clinic}/appointments/${id}`;
describe("Clinic operations: owner-assigned membership, isolation and booking transitions", () => {
  it("requires authentication and never lets a patient self-assign", async () => {
    mocks.session.mockResolvedValue(null); expect((await req('/api/clinic-desk')).status).toBe(401);
    expect((await req('/api/owner/clinic-desk', { userId: user, clinicId: clinic, active: true }, false, 'PUT')).status).toBe(401);
    expect(writes).toHaveLength(0);
  });
  it("scopes membership to account, clinic, active status and clinic agreement", async () => {
    expect((await req(`/api/clinic-desk/${clinic}/appointments`)).status).toBe(403);
    expect(params()[0]).toEqual(expect.arrayContaining([user, clinic, true])); expect(writes).toHaveLength(0);
  });
  it("returns only operational fields, no medical materials or patient account identifiers", async () => {
    queue = [[{ id }], [visit()], []]; const r = await req(`/api/clinic-desk/${clinic}/appointments`);
    expect(r.status).toBe(200); expect(Object.keys(projections[1])).toEqual(['id','name','phone','status','requestedDate','requestedTime','confirmedDate','confirmedTime','createdAt','providerKey','serviceKey','durationMinutes','attendanceStamp']);
    expect(params()[1]).toContain(clinic); expect((await r.json()).reschedules).toEqual([]);
  });
  it("blocks changes from another origin", async () => {
    expect((await req(path(), { status: 'confirmed' }, false, 'PATCH', 'https://attacker.invalid')).status).toBe(403); expect(writes).toHaveLength(0);
  });
  it("checks membership again when writing, so a revoked manager cannot confirm", async () => {
    queue = [[]]; expect((await req(path(), { status: 'confirmed' })).status).toBe(403); expect(writes).toHaveLength(0); expect(locks).toContain('update');
  });
  it("does not let a valid manager edit a booking belonging to another clinic", async () => {
    queue = [[{ id }], []]; expect((await req(path(), { status: 'confirmed' })).status).toBe(404);
    expect(params()[1]).toEqual(expect.arrayContaining([id, clinic])); expect(writes).toHaveLength(0);
  });
  it("confirms a future booking with a unique slot key and audit in one transaction", async () => {
    queue = [[{ id }], [visit()]]; expect((await req(path(), { status: 'confirmed' })).status).toBe(200);
    expect(writes[0]).toMatchObject({ status: 'confirmed', slotKey: `${clinic}:2026-12-01:10:00`, confirmedDate: '2026-12-01' });
    expect(writes[1]).toMatchObject({ actor: user, clinicId: clinic, action: 'appointment:requested:confirmed', referenceId: id });
  });
  it("rejects stale transitions and past confirmation times", async () => {
    queue = [[{ id }], [{ ...visit(), status: 'completed' }]]; expect((await req(path(), { status: 'confirmed' })).status).toBe(409);
    queue = [[{ id }], [visit()]]; expect((await req(path(), { status: 'confirmed', date: '2026-11-29', time: '10:00' })).status).toBe(400); expect(writes).toHaveLength(0);
  });
  it("cancels a confirmed booking and releases its slot", async () => {
    queue = [[{ id }], [{ ...visit(), status: 'confirmed' }]]; expect((await req(path(), { status: 'cancelled' })).status).toBe(200);
    expect(writes[0]).toEqual({ status: 'cancelled', slotKey: null });
  });
  it("allows owner assignment to an existing account only with verified authority", async () => {
    const input = { userId: user, clinicId: clinic, active: true, reason: 'Проверено клиникой', authorityChecked: true };
    expect((await req('/api/owner/clinic-desk', { ...input, authorityChecked: false }, true, 'PUT')).status).toBe(400);
    queue = [[{ id: user }], [{ id: clinic, active: true, agreementConfirmed: true }]];
    expect((await req('/api/owner/clinic-desk', input, true, 'PUT')).status).toBe(200);
    expect(writes[0]).toMatchObject({ userId: user, clinicId: clinic, active: true }); expect(writes[1].action).toBe('manager:granted');
  });
  it("approves a scoped reschedule, changes the slot and records the actor", async () => {
    const move = { id, appointmentId: id, clinicId: clinic, status: 'pending', date: '2026-12-02', time: '11:00', previousDate: '2026-12-01', previousTime: '10:00' };
    queue = [[{ id }], [move], [{ ...visit(), status: 'confirmed', confirmedDate: '2026-12-01', confirmedTime: '10:00' }], [move]];
    const r = await req(`/api/clinic-desk/${clinic}/reschedules/${id}`, { decision: 'approved', availabilityConfirmed: true }, false, 'POST');
    expect(r.status).toBe(200); expect(writes[0]).toMatchObject({ confirmedDate: '2026-12-02', slotKey: `${clinic}:2026-12-02:11:00` });
    expect(writes[1]).toEqual({ status: 'approved', pendingKey: null }); expect(writes[2].actor).toBe(user);
  });
});
