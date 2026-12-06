import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) => (r.headers.origin === r.app.locals.origin ? n() : s.status(403).end()),
}));
import { documentInput, nextDoseSoon, documentReminderText, registerFamilyDocumentRoutes } from "./familyDocuments";

let server: Server, origin: string, queue: any[][], writes: any[], affected: number;
function database() {
  const chain = (rows: any[]) => {
    const c: any = { from: () => c, where: () => c, orderBy: () => c, limit: () => c, innerJoin: () => c, leftJoin: () => c, then: (y: any, n: any) => Promise.resolve(rows).then(y, n) };
    return c;
  };
  return {
    select: () => chain(queue.shift() || []),
    insert: () => ({ values: (v: any) => { writes.push({ insert: v }); return Promise.resolve(); } }),
    update: () => ({ set: (v: any) => ({ where: () => { writes.push({ update: v }); return Promise.resolve([{ affectedRows: affected }]); } }) }),
    delete: () => ({ where: () => { writes.push({ delete: true }); return Promise.resolve(); } }),
  };
}
beforeEach(async () => {
  queue = [];
  writes = [];
  affected = 1;
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  registerFamilyDocumentRoutes(app);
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
const member = "6b0f7c2e-1111-4111-8111-111111111111";
const doc = { kind: "vaccination", title: "АКДС, 2-я доза", docDate: "2026-11-01", nextDate: "2027-01-10", consent: true };

describe("Family documents in one place", () => {
  it("checks the type, a real date and the consent", () => {
    expect(documentInput.safeParse(doc).success).toBe(true);
    expect(documentInput.safeParse({ ...doc, kind: "passport" }).success).toBe(false);
    expect(documentInput.safeParse({ ...doc, docDate: "2026-02-30" }).success).toBe(false);
    expect(documentInput.safeParse({ ...doc, consent: false }).success).toBe(false);
    expect(documentInput.safeParse({ ...doc, title: "  " }).success).toBe(false);
    expect(documentInput.parse({ ...doc, title: " Справка​\n 086 " }).title).toBe("Справка 086");
  });
  it("reminds of the next dose in the three days before it, without the vaccine's name", () => {
    const now = Date.parse("2027-01-08T10:00:00+05:00");
    expect(nextDoseSoon("2027-01-10", now)).toBe(true);
    expect(nextDoseSoon("2027-01-08", now)).toBe(true);
    expect(nextDoseSoon("2027-01-12", now)).toBe(false);
    expect(nextDoseSoon("2027-01-07", now)).toBe(false);
    expect(nextDoseSoon(null, now)).toBe(false);
    expect(documentReminderText("2027-01-10")).toContain("10.01.2027");
    expect(documentReminderText("2027-01-10")).not.toContain("АКДС");
  });
  it("saves a document for the patient, and for a family member only if it is theirs", async () => {
    queue = [[]];
    expect((await send("/api/family-docs", doc)).status).toBe(201);
    expect(writes[0].insert).toMatchObject({ userId: "account-A", familyId: null, kind: "vaccination", nextDate: "2027-01-10", image: null });
    writes = [];
    queue = [[]];
    expect((await send("/api/family-docs", { ...doc, familyId: member })).status).toBe(404);
    expect(writes).toHaveLength(0);
  });
  it("keeps a cleaned JPEG copy and refuses other files", async () => {
    const image = "data:image/jpeg;base64," + readFileSync("server/fixtures/avatar-512.jpg").toString("base64");
    queue = [[]];
    expect((await send("/api/family-docs", { ...doc, image })).status).toBe(201);
    expect(writes[0].insert.image).toMatch(/^data:image\/jpeg;base64,/);
    writes = [];
    expect((await send("/api/family-docs", { ...doc, image: "data:image/svg+xml,<svg/>" })).status).toBe(400);
    expect(writes).toHaveLength(0);
  });
  it("stops at 60 documents", async () => {
    queue = [Array.from({ length: 60 }, (_, i) => ({ id: "d" + i }))];
    expect((await send("/api/family-docs", doc)).status).toBe(409);
    expect(writes).toHaveLength(0);
  });
  it("edits and opens only the patient's own document", async () => {
    affected = 0;
    expect((await send("/api/family-docs/x1", { kind: "test", title: "Анализ крови" }, "PUT")).status).toBe(404);
    queue = [[]];
    expect((await fetch(origin + "/api/family-docs/x1/image")).status).toBe(404);
  });
  it("lists the family's documents with the photos attached to visits", async () => {
    queue = [
      [{ id: member, name: "Айша", relationship: "child" }],
      [{ id: "d1", familyId: member, kind: "test", title: "ОАК", hasImage: 1 }],
      [{ id: "v1", title: "Направление", clinicName: "Клиника", date: "2026-12-01", familyId: null }],
    ];
    const d = await (await fetch(origin + "/api/family-docs")).json();
    expect(d.members).toHaveLength(1);
    expect(d.documents[0].hasImage).toBe(true);
    expect(d.visitDocuments[0].title).toBe("Направление");
  });
  it("refuses another site and a signed-out visitor", async () => {
    const r = await fetch(origin + "/api/family-docs", { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" }, body: JSON.stringify(doc) });
    expect(r.status).toBe(403);
    mocks.session.mockResolvedValue(null);
    expect((await send("/api/family-docs", doc)).status).toBe(401);
    expect(writes).toHaveLength(0);
  });
});
