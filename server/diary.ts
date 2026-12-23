// The health diary: the patient writes down readings for themselves or a family
// profile. It only records and shows them: no normal ranges, no alerts and no
// advice. A doctor sees only the sections the patient has opened for that visit.
import type { Express, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { appointmentRequests, careFamily, clinicalStaff, diaryEntries, diaryShares } from "../drizzle/schema";
import { authenticated, db, guard } from "./appointments";
import { verifiedStaff } from "./clinicalWorkflow";
import { requireSameOrigin } from "./socialAuth";

/** Metric keys per direction with input limits that only catch typing mistakes. */
export const DIARY_METRICS = {
  therapy: { systolic: [40, 300], diastolic: [20, 200], pulse: [20, 250], weight: [1, 400], sugar: [0.5, 60] },
  oncology: { pain: [0, 10], weakness: [0, 10], nausea: [0, 10], temperature: [30, 45], weight: [1, 400] },
  pediatrics: { temperature: [30, 45], weight: [0.5, 200], height: [30, 220], sleep: [0, 24] },
  pregnancy: { week: [1, 45], weight: [20, 400], systolic: [40, 300], diastolic: [20, 200], pulse: [20, 250], sugar: [0.5, 60] },
  endocrinology: { sugar: [0.5, 60], sugarAfter: [0.5, 60], hba1c: [2, 25], weight: [1, 400], waist: [20, 300] },
  neurology: { headache: [0, 10], duration: [0, 24], dizziness: [0, 10], sleep: [0, 24] },
  pulmonology: { saturation: [40, 100], peakFlow: [20, 1000], breathless: [0, 10], cough: [0, 10], temperature: [30, 45] },
  rehab: { pain: [0, 10], stiffness: [0, 10], exercise: [0, 1440], steps: [0, 200000] },
  wellbeing: { mood: [0, 10], anxiety: [0, 10], energy: [0, 10], sleep: [0, 24] },
} as const;
export type DiaryKind = keyof typeof DIARY_METRICS;
const KINDS = Object.keys(DIARY_METRICS) as [DiaryKind, ...DiaryKind[]];
/** What a consent covered before sections could be opened one by one (`kinds` is NULL there). */
const FIRST_KINDS: DiaryKind[] = ["therapy", "oncology", "pediatrics"];
const MAX_ENTRIES = 1500;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
const familyId = z.string().uuid().nullable();

export const diaryEntryInput = z
  .object({
    familyId,
    kind: z.enum(KINDS),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    values: z.record(z.string(), z.number().finite()),
    note: z.string().trim().max(500).refine(s => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)),
  })
  .strict()
  .superRefine((p, ctx) => {
    const limits = DIARY_METRICS[p.kind] as Record<string, readonly [number, number]>;
    const keys = Object.keys(p.values);
    if (!keys.length && !p.note) ctx.addIssue({ code: "custom", message: "empty" });
    for (const key of keys) {
      const range = Object.hasOwn(limits, key) ? limits[key] : null;
      if (!range || p.values[key] < range[0] || p.values[key] > range[1]) ctx.addIssue({ code: "custom", message: "value", path: ["values", key] });
    }
    const real = !Number.isNaN(Date.parse(p.date)) && new Date(p.date).toISOString().startsWith(p.date);
    if (!real || p.date > today() || p.date < "2000-01-01") ctx.addIssue({ code: "custom", message: "date", path: ["date"] });
  });

const parseJson = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
/** The sections a share opens. Unknown names in the row are ignored. */
export function sharedKinds(kinds: unknown): DiaryKind[] {
  const list = parseJson(kinds);
  return Array.isArray(list) ? KINDS.filter(k => list.includes(k)) : FIRST_KINDS;
}
/** Sections open after one switch. No section means a page loaded before the sections existed. */
export function nextKinds(open: DiaryKind[], allow: boolean, kind?: DiaryKind): DiaryKind[] {
  const touched = kind ? [kind] : allow ? FIRST_KINDS : KINDS;
  return KINDS.filter(k => (touched.includes(k) ? allow : open.includes(k)));
}
const person = (column: typeof diaryEntries.familyId, id: string | null) => (id ? eq(column, id) : isNull(column));
const entryFields = {
  id: diaryEntries.id, familyId: diaryEntries.familyId, kind: diaryEntries.kind,
  date: diaryEntries.date, values: diaryEntries.values, note: diaryEntries.note,
};

/** The share that lets this doctor read the diary for this visit, or null. */
export async function sharedDiary(d: any, doctorId: string, appointmentId: string) {
  const [row] = await d
    .select({ share: diaryShares, a: appointmentRequests })
    .from(diaryShares)
    .innerJoin(appointmentRequests, eq(diaryShares.appointmentId, appointmentRequests.id))
    .where(and(eq(diaryShares.appointmentId, appointmentId), isNull(diaryShares.revokedAt)))
    .limit(1);
  if (!row) return null;
  const { share, a } = row;
  if (share.userId !== a.userId || share.clinicId !== a.clinicId || (share.familyId ?? null) !== (a.familyId ?? null) || a.status === "cancelled") return null;
  if (!(await verifiedStaff(doctorId, a.clinicId, d))) return null;
  return row as { share: typeof diaryShares.$inferSelect; a: typeof appointmentRequests.$inferSelect };
}

export function registerDiaryRoutes(app: Express) {
  app.use("/api/diary", (_r, s, n) => {
    s.set("Cache-Control", "no-store");
    n();
  }, authenticated);

  app.get("/api/diary", guard(async (_r: Request, s: Response) => {
    const d = await db(), userId = s.locals.userId;
    const visitFields = { id: appointmentRequests.id, clinicName: appointmentRequests.clinicName, name: appointmentRequests.name, familyId: appointmentRequests.familyId,
      requestedDate: appointmentRequests.requestedDate, confirmedDate: appointmentRequests.confirmedDate };
    const open = and(eq(appointmentRequests.userId, userId), ne(appointmentRequests.status, "cancelled"));
    const [members, entries, recent, shares] = await Promise.all([
      d.select({ id: careFamily.id, name: careFamily.name, relationship: careFamily.relationship }).from(careFamily).where(eq(careFamily.userId, userId)).limit(10),
      d.select(entryFields).from(diaryEntries).where(eq(diaryEntries.userId, userId)).orderBy(desc(diaryEntries.date), desc(diaryEntries.createdAt)).limit(MAX_ENTRIES),
      d.select(visitFields).from(appointmentRequests).where(open).orderBy(desc(appointmentRequests.createdAt)).limit(20),
      d.select({ appointmentId: diaryShares.appointmentId, kinds: diaryShares.kinds }).from(diaryShares).where(and(eq(diaryShares.userId, userId), isNull(diaryShares.revokedAt))),
    ]);
    // Every visit a doctor can still read must have its switch, however old it is.
    const older = shares.map(x => x.appointmentId).filter(id => !recent.some(v => v.id === id));
    const visits = older.length
      ? [...recent, ...(await d.select(visitFields).from(appointmentRequests).where(and(open, inArray(appointmentRequests.id, older))))]
      : recent;
    const on = new Map(shares.map(x => [x.appointmentId, sharedKinds(x.kinds)]));
    s.json({
      members,
      entries: entries.map(e => ({ ...e, values: parseJson(e.values) })),
      visits: visits.map(v => ({ id: v.id, clinicName: v.clinicName, name: v.name, familyId: v.familyId, date: v.confirmedDate || v.requestedDate, shared: on.has(v.id), kinds: on.get(v.id) || [] })),
    });
  }));

  app.post("/api/diary/entries", requireSameOrigin, guard(async (r: Request, s: Response) => {
    const p = diaryEntryInput.safeParse(r.body);
    if (!p.success) {
      const issue = p.error.issues[0];
      s.status(400).json({ error: "Проверьте числа и дату.", code: issue?.message, field: issue?.path?.[1] ?? null });
      return;
    }
    const d = await db(), userId = s.locals.userId, data = p.data;
    if (data.familyId) {
      const [member] = await d.select({ id: careFamily.id }).from(careFamily).where(and(eq(careFamily.id, data.familyId), eq(careFamily.userId, userId))).limit(1);
      if (!member) { s.status(404).json({ error: "Профиль семьи не найден." }); return; }
    }
    const have = await d.select({ id: diaryEntries.id }).from(diaryEntries).where(eq(diaryEntries.userId, userId)).limit(MAX_ENTRIES);
    if (have.length >= MAX_ENTRIES) { s.status(409).json({ error: "Дневник заполнен. Удалите старые записи.", code: "full" }); return; }
    const id = randomUUID();
    await d.insert(diaryEntries).values({ id, userId, ...data });
    s.json({ ok: true, id });
  }));

  app.delete("/api/diary/entries/:id", requireSameOrigin, guard(async (r: Request, s: Response) => {
    await (await db()).delete(diaryEntries).where(and(eq(diaryEntries.id, r.params.id), eq(diaryEntries.userId, s.locals.userId)));
    s.json({ ok: true });
  }));

  app.put("/api/diary/share/:id", requireSameOrigin, guard(async (r: Request, s: Response) => {
    const p = z.object({ allow: z.boolean(), familyId, kind: z.enum(KINDS).optional() }).strict().safeParse(r.body);
    if (!p.success) { s.status(400).json({ error: "Проверьте согласие." }); return; }
    const userId = s.locals.userId, { allow, kind } = p.data;
    const result = await (await db()).transaction(async d => {
      // Both rows are read under a lock: two switches tapped quickly must not overwrite each other.
      const [a] = await d.select().from(appointmentRequests).where(and(eq(appointmentRequests.id, r.params.id), eq(appointmentRequests.userId, userId))).limit(1).for("update");
      if (!a) return { code: 404, error: "Визит недоступен." };
      // The consent is for one person: their visit and their diary must match.
      if (allow && (a.status === "cancelled" || (a.familyId ?? null) !== p.data.familyId)) return { code: 409, error: "Этот визит записан на другого человека или отменён." };
      const [share] = await d.select().from(diaryShares).where(and(eq(diaryShares.appointmentId, a.id), eq(diaryShares.userId, userId))).limit(1).for("update");
      const same = share && !share.revokedAt && (share.familyId ?? null) === (a.familyId ?? null);
      const kinds = nextKinds(same ? sharedKinds(share.kinds) : [], allow, kind);
      if (!kinds.length) {
        await d.update(diaryShares).set({ revokedAt: new Date() }).where(and(eq(diaryShares.appointmentId, a.id), eq(diaryShares.userId, userId)));
        return { code: 200, kinds };
      }
      const row = { userId, clinicId: a.clinicId, familyId: a.familyId ?? null, kinds, consentAt: allow ? new Date() : share!.consentAt, revokedAt: null };
      await d.insert(diaryShares).values({ appointmentId: a.id, ...row }).onDuplicateKeyUpdate({ set: row });
      return { code: 200, kinds };
    });
    s.status(result.code).json("error" in result ? { error: result.error } : { ok: true, kinds: result.kinds });
  }));

  app.get("/api/diary/doctor", guard(async (_r: Request, s: Response) => {
    const d = await db(), doctorId = s.locals.userId;
    const memberships = await d.select({ clinicId: clinicalStaff.clinicId }).from(clinicalStaff).where(and(eq(clinicalStaff.userId, doctorId), eq(clinicalStaff.status, "verified")));
    const clinics: string[] = [];
    for (const m of memberships) if (await verifiedStaff(doctorId, m.clinicId, d)) clinics.push(m.clinicId);
    const rows = !clinics.length ? [] : await d
      .select({ appointmentId: appointmentRequests.id, name: appointmentRequests.name, clinicName: appointmentRequests.clinicName, personName: careFamily.name,
        familyId: appointmentRequests.familyId, sharedFamilyId: diaryShares.familyId, requestedDate: appointmentRequests.requestedDate, confirmedDate: appointmentRequests.confirmedDate })
      .from(diaryShares)
      .innerJoin(appointmentRequests, and(eq(diaryShares.appointmentId, appointmentRequests.id), eq(diaryShares.userId, appointmentRequests.userId), eq(diaryShares.clinicId, appointmentRequests.clinicId)))
      .leftJoin(careFamily, eq(diaryShares.familyId, careFamily.id))
      .where(and(inArray(diaryShares.clinicId, clinics), isNull(diaryShares.revokedAt), ne(appointmentRequests.status, "cancelled")))
      .orderBy(asc(appointmentRequests.requestedDate))
      .limit(200);
    s.json({
      patients: rows.filter(x => (x.familyId ?? null) === (x.sharedFamilyId ?? null))
        .map(x => ({ appointmentId: x.appointmentId, name: x.name, personName: x.personName, clinicName: x.clinicName, date: x.confirmedDate || x.requestedDate })),
    });
  }));

  app.get("/api/diary/doctor/:id", guard(async (r: Request, s: Response) => {
    const d = await db();
    const shared = await sharedDiary(d, s.locals.userId, r.params.id);
    if (!shared) { s.status(404).json({ error: "Дневник недоступен: пациент не открыл или закрыл доступ." }); return; }
    const entries = await d.select(entryFields).from(diaryEntries)
      .where(and(eq(diaryEntries.userId, shared.a.userId), person(diaryEntries.familyId, shared.share.familyId), inArray(diaryEntries.kind, sharedKinds(shared.share.kinds))))
      .orderBy(desc(diaryEntries.date), desc(diaryEntries.createdAt)).limit(300);
    s.json({ name: shared.a.name, entries: entries.map(e => ({ ...e, values: parseJson(e.values) })) });
  }));
}
