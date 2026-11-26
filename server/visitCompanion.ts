import type { Express, Request, Response, NextFunction } from "express";
import { and, eq, desc, isNotNull, count, avg } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import {
  appointmentRequests,
  bookingClinics,
  hospitalVisitNotes,
} from "../drizzle/schema";
import { preparationItems } from "../shared/hospital-routing";

export const preparationInput = z
  .object({
    checklist: z.array(z.enum(preparationItems)).max(preparationItems.length),
    consent: z.literal(true),
  })
  .strict()
  .refine(p => new Set(p.checklist).size === p.checklist.length);
export const visitFeedbackInput = z
  .object({
    rating: z.number().int().min(1).max(5),
    feedback: z
      .string()
      .trim()
      .max(500)
      .refine(
        s => !/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s)
      ),
    consent: z.literal(true),
  })
  .strict();
export function registerVisitCompanion(app: Express) {
  app.use("/api/hospitals/visits", authenticated);
  app.get(
    "/api/hospitals/visits/notes",
    guard(async (_r, s) => {
      s.json({
        notes: await (
          await db()
        )
          .select()
          .from(hospitalVisitNotes)
          .where(eq(hospitalVisitNotes.userId, s.locals.userId))
          .orderBy(desc(hospitalVisitNotes.updatedAt))
          .limit(100),
      });
    })
  );
  const write = (feedback: boolean) =>
    guard(async (r, s) => {
      const v = (feedback ? visitFeedbackInput : preparationInput).safeParse(
        r.body
      );
      if (!v.success || !z.string().uuid().safeParse(r.params.id).success) {
        s.status(400).json({ error: "Проверьте поля и согласие." });
        return;
      }
      const result = await (
        await db()
      ).transaction(async tx => {
        const [a] = await tx
          .select()
          .from(appointmentRequests)
          .where(
            and(
              eq(appointmentRequests.id, r.params.id),
              eq(appointmentRequests.userId, s.locals.userId)
            )
          )
          .limit(1)
          .for("update");
        if (!a) return { status: 404, error: "Запись не найдена." };
        if (feedback && a.status !== "completed")
          return {
            status: 409,
            error: "Отзыв доступен после отметки о завершении приёма.",
          };
        if (!feedback && !["requested", "confirmed"].includes(a.status))
          return {
            status: 409,
            error: "Подготовку можно менять для активной записи.",
          };
        const patch = feedback
          ? {
              rating: (v.data as z.infer<typeof visitFeedbackInput>).rating,
              feedback: (v.data as z.infer<typeof visitFeedbackInput>).feedback,
              feedbackAt: new Date(),
            }
          : {
              checklist: (v.data as z.infer<typeof preparationInput>).checklist,
            };
        await tx
          .insert(hospitalVisitNotes)
          .values({ appointmentId: a.id, userId: s.locals.userId, ...patch })
          .onDuplicateKeyUpdate({ set: patch });
        return { status: 200 };
      });
      if (result.error) {
        s.status(result.status).json({ error: result.error });
        return;
      }
      s.json({ saved: true });
    });
  app.put(
    "/api/hospitals/visits/:id/preparation",
    requireSameOrigin,
    write(false)
  );
  app.put("/api/hospitals/visits/:id/feedback", requireSameOrigin, write(true));
  app.delete(
    "/api/hospitals/visits/:id/feedback",
    requireSameOrigin,
    guard(async (r, s) => {
      await (
        await db()
      )
        .update(hospitalVisitNotes)
        .set({ rating: null, feedback: null, feedbackAt: null })
        .where(
          and(
            eq(hospitalVisitNotes.appointmentId, r.params.id),
            eq(hospitalVisitNotes.userId, s.locals.userId)
          )
        );
      s.json({ deleted: true });
    })
  );
}
export function registerVisitCompanionOwner(
  app: Express,
  authorized: (r: Request) => boolean
) {
  const owner = (r: Request, s: Response, n: NextFunction) => {
    s.set("Cache-Control", "no-store");
    if (!authorized(r)) {
      s.status(401).json({ error: "Войдите в панель владельца." });
      return;
    }
    n();
  };
  app.get(
    "/api/owner/hospital-feedback",
    owner,
    guard(async (_r, s) => {
      const d = await db();
      const summary = await d
        .select({
          clinicId: appointmentRequests.clinicId,
          clinicName: bookingClinics.name,
          total: count(hospitalVisitNotes.rating),
          average: avg(hospitalVisitNotes.rating),
        })
        .from(hospitalVisitNotes)
        .innerJoin(
          appointmentRequests,
          eq(hospitalVisitNotes.appointmentId, appointmentRequests.id)
        )
        .innerJoin(
          bookingClinics,
          eq(bookingClinics.id, appointmentRequests.clinicId)
        )
        .where(isNotNull(hospitalVisitNotes.rating))
        .groupBy(appointmentRequests.clinicId, bookingClinics.name)
        .limit(500);
      const recent = await d
        .select({
          appointmentId: hospitalVisitNotes.appointmentId,
          clinicName: bookingClinics.name,
          rating: hospitalVisitNotes.rating,
          feedback: hospitalVisitNotes.feedback,
          feedbackAt: hospitalVisitNotes.feedbackAt,
        })
        .from(hospitalVisitNotes)
        .innerJoin(
          appointmentRequests,
          eq(hospitalVisitNotes.appointmentId, appointmentRequests.id)
        )
        .innerJoin(
          bookingClinics,
          eq(bookingClinics.id, appointmentRequests.clinicId)
        )
        .where(isNotNull(hospitalVisitNotes.rating))
        .orderBy(desc(hospitalVisitNotes.feedbackAt))
        .limit(50);
      s.json({
        summary,
        recent,
        note: "Это оценки организации визита от пользователей, а не оценка качества лечения или подтверждённый рейтинг врачей.",
      });
    })
  );
}
