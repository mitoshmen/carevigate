import type { Express, Response } from "express";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { cleanClinicalImage } from "./clinicalWorkflow";
import { appointmentRequests, careFamily, clinicalDocuments, familyDocuments } from "../drizzle/schema";

/**
 * The family's papers in one place: certificates, test results, vaccinations
 * and prescriptions for the patient and each family profile, plus the photos
 * already attached to visits. A vaccination can carry the date of the next
 * dose; a reminder comes a few days before it. Only the account owner sees
 * these: they are not shared with a clinic.
 */
export const MAX_DOCUMENTS = 60;
export const DOCUMENT_KINDS = ["certificate", "test", "vaccination", "prescription", "other"] as const;
const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(v => !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().startsWith(v));
const fields = {
  familyId: z.string().uuid().nullable().optional(),
  kind: z.enum(DOCUMENT_KINDS),
  title: z.string().transform(clean).pipe(z.string().min(1).max(160)),
  docDate: day.nullable().optional(),
  nextDate: day.nullable().optional(),
  note: z.string().max(2000).transform(clean).pipe(z.string().max(500)).optional(),
};
export const documentInput = z
  .object({ ...fields, image: z.string().max(900000).nullable().optional(), consent: z.literal(true) })
  .strict();
export const documentUpdate = z.object(fields).strict();

export const almatyToday = (now: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
/** A next dose that falls within the coming three days (today included) gets one reminder. */
export function nextDoseSoon(nextDate: string | null | undefined, now: number) {
  if (!nextDate) return false;
  const today = almatyToday(now),
    until = almatyToday(now + 3 * 86400000);
  return nextDate >= today && nextDate <= until;
}
export function documentReminderText(nextDate: string, language: "ru" | "kk" | "en" = "ru") {
  const date = nextDate.split("-").reverse().join(".");
  return language === "kk"
    ? "Жоспарлы екпе жақындап қалды: " + date + ". Отбасы құжаттарын ашып, қажет болса дәрігерге жазылыңыз."
    : language === "en"
      ? "A planned vaccination is coming up: " + date + ". Open the family documents and book a visit if needed."
      : "Скоро плановая прививка: " + date + ". Откройте документы семьи и при необходимости запишитесь к врачу.";
}

async function ownMember(d: any, userId: string, familyId: string | null | undefined) {
  if (!familyId) return true;
  const [m] = await d
    .select({ id: careFamily.id })
    .from(careFamily)
    .where(and(eq(careFamily.id, familyId), eq(careFamily.userId, userId)))
    .limit(1);
  return !!m;
}
function imageOrFail(value: unknown, s: Response) {
  try {
    return cleanClinicalImage(value);
  } catch (e) {
    s.status(400).json({ error: (e as Error).message });
    return null;
  }
}
const sendJpeg = (s: Response, image: string) =>
  s
    .set({
      "Content-Type": "image/jpeg",
      "Content-Disposition": 'inline; filename="Carevigate-document.jpg"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    })
    .send(Buffer.from(image.slice(23), "base64"));

export function registerFamilyDocumentRoutes(app: Express) {
  app.use("/api/family-docs", authenticated);
  app.get(
    "/api/family-docs",
    guard(async (_r, s) => {
      const d = await db(),
        userId = s.locals.userId as string;
      const members = await d
        .select({ id: careFamily.id, name: careFamily.name, relationship: careFamily.relationship })
        .from(careFamily)
        .where(eq(careFamily.userId, userId))
        .limit(20);
      const documents = await d
        .select({
          id: familyDocuments.id,
          familyId: familyDocuments.familyId,
          kind: familyDocuments.kind,
          title: familyDocuments.title,
          docDate: familyDocuments.docDate,
          nextDate: familyDocuments.nextDate,
          note: familyDocuments.note,
          hasImage: sql<number>`${familyDocuments.image} IS NOT NULL`,
          createdAt: familyDocuments.createdAt,
        })
        .from(familyDocuments)
        .where(eq(familyDocuments.userId, userId))
        .orderBy(desc(familyDocuments.createdAt))
        .limit(MAX_DOCUMENTS);
      // Photos already attached to visits, so everything is found in one place.
      const visits = await d
        .select({
          id: clinicalDocuments.id,
          title: clinicalDocuments.title,
          createdAt: clinicalDocuments.createdAt,
          appointmentId: clinicalDocuments.appointmentId,
          clinicName: appointmentRequests.clinicName,
          date: sql<string>`COALESCE(${appointmentRequests.confirmedDate}, ${appointmentRequests.requestedDate})`,
          familyId: appointmentRequests.familyId,
        })
        .from(clinicalDocuments)
        .innerJoin(appointmentRequests, eq(clinicalDocuments.appointmentId, appointmentRequests.id))
        .where(eq(clinicalDocuments.userId, userId))
        .orderBy(desc(clinicalDocuments.createdAt))
        .limit(20);
      s.json({
        members,
        documents: documents.map(x => ({ ...x, hasImage: !!Number(x.hasImage) })),
        visitDocuments: visits,
      });
    })
  );
  app.post(
    "/api/family-docs",
    requireSameOrigin,
    guard(async (r, s) => {
      const p = documentInput.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Проверьте тип, название и даты документа." });
        return;
      }
      let image: string | null = null;
      if (p.data.image) {
        image = imageOrFail(p.data.image, s);
        if (!image) return;
      }
      const d = await db(),
        userId = s.locals.userId as string;
      if (!(await ownMember(d, userId, p.data.familyId))) {
        s.status(404).json({ error: "Семейный профиль не найден." });
        return;
      }
      const count = await d
        .select({ id: familyDocuments.id })
        .from(familyDocuments)
        .where(eq(familyDocuments.userId, userId))
        .limit(MAX_DOCUMENTS);
      if (count.length >= MAX_DOCUMENTS) {
        s.status(409).json({ error: "Можно хранить до 60 документов. Удалите ненужные." });
        return;
      }
      const id = randomUUID();
      await d.insert(familyDocuments).values({
        id,
        userId,
        familyId: p.data.familyId || null,
        kind: p.data.kind,
        title: p.data.title,
        docDate: p.data.docDate || null,
        nextDate: p.data.nextDate || null,
        note: p.data.note || null,
        image,
      });
      s.status(201).json({ id });
    })
  );
  app.put(
    "/api/family-docs/:id",
    requireSameOrigin,
    guard(async (r, s) => {
      const p = documentUpdate.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Проверьте тип, название и даты документа." });
        return;
      }
      const d = await db(),
        userId = s.locals.userId as string;
      if (!(await ownMember(d, userId, p.data.familyId))) {
        s.status(404).json({ error: "Семейный профиль не найден." });
        return;
      }
      const result = await d
        .update(familyDocuments)
        .set({
          familyId: p.data.familyId || null,
          kind: p.data.kind,
          title: p.data.title,
          docDate: p.data.docDate || null,
          nextDate: p.data.nextDate || null,
          note: p.data.note || null,
        })
        .where(and(eq(familyDocuments.id, String(r.params.id)), eq(familyDocuments.userId, userId)));
      if ((result[0] as { affectedRows: number }).affectedRows !== 1) {
        s.status(404).json({ error: "Документ не найден." });
        return;
      }
      s.json({ id: r.params.id });
    })
  );
  app.delete(
    "/api/family-docs/:id",
    requireSameOrigin,
    guard(async (r, s) => {
      await (await db())
        .delete(familyDocuments)
        .where(and(eq(familyDocuments.id, String(r.params.id)), eq(familyDocuments.userId, s.locals.userId)));
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/family-docs/:id/image",
    guard(async (r, s) => {
      const [doc] = await (await db())
        .select({ image: familyDocuments.image })
        .from(familyDocuments)
        .where(and(eq(familyDocuments.id, String(r.params.id)), eq(familyDocuments.userId, s.locals.userId)))
        .limit(1);
      if (!doc?.image) {
        s.status(404).json({ error: "Файл недоступен." });
        return;
      }
      sendJpeg(s, doc.image);
    })
  );
}
