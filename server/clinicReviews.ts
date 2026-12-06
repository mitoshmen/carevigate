import type { Express } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { verifiedClinicManager } from "./clinicAccess";
import { appointmentRequests, clinicReviews } from "../drizzle/schema";

/**
 * After a finished visit the patient rates it from 1 to 5 and may add a few
 * words. The list of clinics shows only the average and the count; the words
 * go to the clinic's own desk, never to other patients, so nobody's private
 * story or a hasty insult ends up public. Only a finished visit of one's own
 * can be rated, once, and changed for 30 days.
 */
const EDIT_DAYS = 30;
export const reviewInput = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z
      .string()
      .max(500)
      .transform(s => s.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim())
      .optional(),
  })
  .strict();

/** Average and count per clinic, kept for five minutes: the list of clinics is public. */
let cache: { at: number; map: Map<string, { rating: number; count: number }> } | null = null;
export async function clinicRatings(now = Date.now()) {
  if (cache && now - cache.at < 300000) return cache.map;
  const rows = await (await db())
    .select({ clinicId: clinicReviews.clinicId, avg: sql<string>`avg(${clinicReviews.rating})`, count: sql<number>`count(*)` })
    .from(clinicReviews)
    .groupBy(clinicReviews.clinicId);
  const map = new Map(rows.map(r => [r.clinicId, { rating: Math.round(Number(r.avg) * 10) / 10, count: Number(r.count) }]));
  cache = { at: now, map };
  return map;
}
export const resetRatingsCache = () => {
  cache = null;
};

/** The patient's own ratings for their visits list. */
export async function ownReviews(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { rating: number; comment: string | null; createdAt: Date }>();
  const rows = await (await db())
    .select({ appointmentId: clinicReviews.appointmentId, rating: clinicReviews.rating, comment: clinicReviews.comment, createdAt: clinicReviews.createdAt })
    .from(clinicReviews)
    .where(and(eq(clinicReviews.userId, userId), inArray(clinicReviews.appointmentId, ids)));
  return new Map(rows.map(({ appointmentId, ...r }) => [appointmentId, r]));
}

export function registerReviewRoutes(app: Express) {
  app.put(
    "/api/booking/appointments/:id/review",
    requireSameOrigin,
    authenticated,
    guard(async (r, s) => {
      const p = reviewInput.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Поставьте оценку от 1 до 5. Комментарий — до 500 символов." });
        return;
      }
      const d = await db(),
        userId = s.locals.userId as string;
      const [a] = await d
        .select({ id: appointmentRequests.id, clinicId: appointmentRequests.clinicId, status: appointmentRequests.status })
        .from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, String(r.params.id)), eq(appointmentRequests.userId, userId)))
        .limit(1);
      if (!a) {
        s.status(404).json({ error: "Запись не найдена." });
        return;
      }
      if (a.status !== "completed") {
        s.status(409).json({ error: "Оценить можно после завершённого визита." });
        return;
      }
      const [old] = await d.select().from(clinicReviews).where(eq(clinicReviews.appointmentId, a.id)).limit(1);
      if (old && Date.now() - +old.createdAt > EDIT_DAYS * 86400000) {
        s.status(409).json({ error: "Оценку можно изменить в течение 30 дней." });
        return;
      }
      const values = { rating: p.data.rating, comment: p.data.comment || null };
      await d
        .insert(clinicReviews)
        .values({ appointmentId: a.id, userId, clinicId: a.clinicId, ...values })
        .onDuplicateKeyUpdate({ set: values });
      resetRatingsCache();
      s.json({ ok: true, ...values });
    })
  );
  // The clinic reads what its patients wrote: no names or phones, only the visit date.
  app.get(
    "/api/clinic-desk/:clinicId/reviews",
    guard(async (r, s) => {
      const d = await db();
      if (!(await verifiedClinicManager(d, s.locals.userId, String(r.params.clinicId)))) {
        s.status(403).json({ error: "Кабинет этой клиники недоступен." });
        return;
      }
      const rows = await d
        .select({
          rating: clinicReviews.rating,
          comment: clinicReviews.comment,
          createdAt: clinicReviews.createdAt,
          visitDate: appointmentRequests.confirmedDate,
          visitTime: appointmentRequests.confirmedTime,
        })
        .from(clinicReviews)
        .innerJoin(appointmentRequests, eq(clinicReviews.appointmentId, appointmentRequests.id))
        .where(eq(clinicReviews.clinicId, String(r.params.clinicId)))
        .orderBy(desc(clinicReviews.createdAt))
        .limit(200);
      const count = rows.length,
        avg = count ? Math.round((rows.reduce((n, x) => n + x.rating, 0) / count) * 10) / 10 : null;
      s.json({ rating: avg, count, reviews: rows });
    })
  );
}
