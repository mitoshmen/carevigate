import type { Express, Request, Response, NextFunction } from "express";
import { and, eq, desc, gt, inArray, getTableColumns } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  careFamily,
  careClinics,
  careRecords,
  careWaitlist,
  bookingClinics,
  appointmentRequests,
  socialUsers,
} from "../drizzle/schema";
import { authenticated, guard, db, validVisitDate } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      s =>
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(
          s
        )
    );
const name = text(80).refine(s => s.length > 0 && !/[\p{Cc}\p{Cf}]/u.test(s)),
  date = z.string().refine(s => validVisitDate(s)),
  time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  tri = z.enum(["unknown", "yes", "no"]);
export const familyInput = z
  .object({
    name,
    relationship: z.enum(["child", "relative"]),
    birthYear: z
      .number()
      .int()
      .min(1900)
      .max(new Date().getFullYear())
      .nullable(),
    consent: z.literal(true),
  })
  .strict();
export const detailsInput = z
  .object({
    firstVisitPrice: z.number().int().min(0).max(10000000).nullable(),
    included: text(600),
    extras: text(600),
    stepFree: tri,
    languages: text(120),
    children: tri,
    installments: tri,
    installmentTerms: text(400),
  })
  .strict()
  .refine(x => x.firstVisitPrice === null || x.included.length > 0, {
    message: "Укажите, что включено в цену.",
  })
  .refine(x => x.installments !== "yes" || x.installmentTerms.length > 0, {
    message: "Укажите условия рассрочки.",
  });
export const intakeInput = z
  .object({
    allergies: text(1200),
    medications: text(1200),
    concerns: text(2000),
    consent: z.literal(true),
  })
  .strict()
  .refine(x => !!(x.allergies || x.medications || x.concerns));
export const aftercareInput = z
  .object({
    clinician: name,
    recommendations: text(5000).refine(s => s.length > 0),
    followUp: text(800),
    sourceConfirmed: z.literal(true),
  })
  .strict();
export const waitInput = z
  .object({
    clinicId: z.string().uuid(),
    familyId: z.string().uuid().nullable(),
    name,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ()-]{7,25}$/)
      .refine(s => s.replace(/\D/g, "").length >= 7),
    dateFrom: date,
    dateTo: date,
    timeFrom: time,
    timeTo: time,
    consent: z.literal(true),
  })
  .strict()
  .refine(x => x.dateTo >= x.dateFrom && x.timeTo >= x.timeFrom);
export const offerInput = z
  .object({ date, time, availabilityConfirmed: z.literal(true) })
  .strict()
  .refine(
    x => new Date(x.date + "T" + x.time + ":00+05:00").getTime() > Date.now()
  );
function parse<T>(schema: z.ZodType<T>, req: Request, res: Response): T | null {
  const p = schema.safeParse(req.body);
  if (!p.success) {
    res
      .status(400)
      .json({ error: "Проверьте поля, сроки и необходимые согласия." });
    return null;
  }
  return p.data;
}
function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}
const safe = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  guard(async (req, res) => {
    try {
      return await fn(req, res);
    } catch (e) {
      const x = e as { status?: number; message?: string };
      if (x.status) {
        res.status(x.status).json({ error: x.message });
        return;
      }
      throw e;
    }
  });
async function ownAppointment(id: string, userId: string) {
  const [a] = await (
    await db()
  )
    .select()
    .from(appointmentRequests)
    .where(
      and(
        eq(appointmentRequests.id, id),
        eq(appointmentRequests.userId, userId)
      )
    )
    .limit(1);
  return a;
}
export function careJsonRows(rows: Record<string, unknown>[]) {
  return rows.map(row => {
    const copy = { ...row };
    for (const key of ["details", "intake", "aftercare"])
      if (typeof copy[key] === "string") {
        const value = JSON.parse(copy[key] as string);
        copy[key] =
          value && typeof value === "object" && !Array.isArray(value)
            ? value
            : null;
      }
    return copy;
  });
}
export function registerCareRoutes(app: Express) {
  app.use("/api/care", (_r, s, n) => {
    s.set("Cache-Control", "no-store");
    n();
  });
  app.get(
    "/api/care/clinics",
    safe(async (_r, s) =>
      s.json({
        clinics: careJsonRows(
          await (await db())
            .select({
              id: bookingClinics.id,
              name: bookingClinics.name,
              address: bookingClinics.address,
              phone: bookingClinics.phone,
              details: careClinics.details,
              updatedAt: careClinics.updatedAt,
            })
            .from(bookingClinics)
            .leftJoin(careClinics, eq(careClinics.clinicId, bookingClinics.id))
            .where(eq(bookingClinics.active, true))
        ),
      })
    )
  );
  app.use("/api/care", authenticated);
  app.get(
    "/api/care/family",
    safe(async (_r, s) =>
      s.json({
        members: await (await db())
          .select()
          .from(careFamily)
          .where(eq(careFamily.userId, s.locals.userId))
          .orderBy(desc(careFamily.createdAt))
          .limit(10),
      })
    )
  );
  app.post(
    "/api/care/family",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(familyInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        await tx
          .select({ id: socialUsers.id })
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        const rows = await tx
          .select({ id: careFamily.id })
          .from(careFamily)
          .where(eq(careFamily.userId, s.locals.userId))
          .limit(10);
        if (rows.length >= 10)
          fail(409, "Можно сохранить до 10 семейных профилей.");
        await tx
          .insert(careFamily)
          .values({
            id,
            userId: s.locals.userId,
            name: p.name,
            relationship: p.relationship,
            birthYear: p.birthYear,
            consentAt: new Date(),
          });
      });
      s.status(201).json({ id });
    })
  );
  app.delete(
    "/api/care/family/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      await (await db())
        .delete(careFamily)
        .where(
          and(
            eq(careFamily.id, r.params.id),
            eq(careFamily.userId, s.locals.userId)
          )
        );
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/care/records",
    safe(async (_r, s) =>
      s.json({
        records: careJsonRows(
          await (await db())
            .select()
            .from(careRecords)
            .where(eq(careRecords.userId, s.locals.userId))
            .orderBy(desc(careRecords.updatedAt))
            .limit(100)
        ),
      })
    )
  );
  app.put(
    "/api/care/appointments/:id/intake",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(intakeInput, r, s);
      if (!p) return;
      const a = await ownAppointment(r.params.id, s.locals.userId);
      if (!a) {
        s.status(404).json({ error: "Заявка не найдена." });
        return;
      }
      if (!["requested", "confirmed"].includes(a.status)) {
        s.status(409).json({ error: "Анкета доступна только до приёма." });
        return;
      }
      const intake = { ...p, consentAt: new Date().toISOString() };
      await (await db())
        .insert(careRecords)
        .values({ appointmentId: a.id, userId: s.locals.userId, intake })
        .onDuplicateKeyUpdate({ set: { intake } });
      s.json({ ok: true });
    })
  );
  app.delete(
    "/api/care/appointments/:id/intake",
    requireSameOrigin,
    safe(async (r, s) => {
      await (
        await db()
      )
        .update(careRecords)
        .set({ intake: null })
        .where(
          and(
            eq(careRecords.appointmentId, r.params.id),
            eq(careRecords.userId, s.locals.userId)
          )
        );
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/care/waitlist",
    safe(async (_r, s) =>
      s.json({
        entries: await (
          await db()
        )
          .select({
            ...getTableColumns(careWaitlist),
            clinicName: bookingClinics.name,
          })
          .from(careWaitlist)
          .leftJoin(
            bookingClinics,
            eq(careWaitlist.clinicId, bookingClinics.id)
          )
          .where(eq(careWaitlist.userId, s.locals.userId))
          .orderBy(desc(careWaitlist.createdAt))
          .limit(100),
      })
    )
  );
  app.post(
    "/api/care/waitlist",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(waitInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        await tx
          .select({ id: socialUsers.id })
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        const [clinic] = await tx
          .select()
          .from(bookingClinics)
          .where(
            and(
              eq(bookingClinics.id, p.clinicId),
              eq(bookingClinics.active, true)
            )
          )
          .limit(1);
        if (!clinic) fail(409, "Клиника не принимает заявки.");
        let member;
        if (p.familyId) {
          [member] = await tx
            .select()
            .from(careFamily)
            .where(
              and(
                eq(careFamily.id, p.familyId),
                eq(careFamily.userId, s.locals.userId)
              )
            )
            .limit(1);
          if (!member) fail(404, "Семейный профиль не найден.");
        }
        const rows = await tx
          .select({ id: careWaitlist.id })
          .from(careWaitlist)
          .where(
            and(
              eq(careWaitlist.userId, s.locals.userId),
              inArray(careWaitlist.status, ["waiting", "offered"])
            )
          )
          .limit(10);
        if (rows.length >= 10)
          fail(409, "У вас уже 10 открытых записей в листе ожидания.");
        await tx
          .insert(careWaitlist)
          .values({
            id,
            userId: s.locals.userId,
            clinicId: p.clinicId,
            familyId: p.familyId,
            name: member?.name || p.name,
            phone: p.phone,
            dateFrom: p.dateFrom,
            dateTo: p.dateTo,
            timeFrom: p.timeFrom,
            timeTo: p.timeTo,
            consentAt: new Date(),
          });
      });
      // Joining the list consents to hearing about a freed time: reminders switch on as for a booking.
      try {
        const { enableServiceReminders } = await import("./notifications");
        await enableServiceReminders(s.locals.userId);
      } catch {
        console.warn("[Notifications] auto_enable_failed");
      }
      s.status(201).json({ id });
    })
  );
  app.post(
    "/api/care/waitlist/:id/respond",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z.object({ action: z.enum(["accept", "decline", "cancel"]) }).strict(),
        r,
        s
      );
      if (!p) return;
      const d = await db();
      let passOn: { clinicId: string; date: string; time: string } | null = null;
      await d.transaction(async tx => {
        await tx
          .select({ id: socialUsers.id })
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        const [w] = await tx
          .select()
          .from(careWaitlist)
          .where(
            and(
              eq(careWaitlist.id, r.params.id),
              eq(careWaitlist.userId, s.locals.userId)
            )
          )
          .limit(1)
          .for("update");
        if (!w) fail(404, "Запись не найдена.");
        if (p.action === "accept" && w.status === "requested") return;
        if (!["waiting", "offered"].includes(w.status))
          fail(409, "Статус уже изменился.");
        if (p.action === "accept") {
          if (
            w.status !== "offered" ||
            !w.offerDate ||
            !w.offerTime ||
            !w.expiresAt ||
            +w.expiresAt <= Date.now() ||
            +new Date(w.offerDate + "T" + w.offerTime + ":00+05:00") <=
              Date.now()
          )
            fail(409, "Предложение истекло. Дождитесь нового.");
          const [clinic] = await tx
            .select()
            .from(bookingClinics)
            .where(
              and(
                eq(bookingClinics.id, w.clinicId),
                eq(bookingClinics.active, true)
              )
            )
            .limit(1);
          if (!clinic) fail(409, "Клиника приостановила заявки.");
          const pending = await tx
            .select({ id: appointmentRequests.id })
            .from(appointmentRequests)
            .where(
              and(
                eq(appointmentRequests.userId, w.userId),
                inArray(appointmentRequests.status, ["requested", "confirmed"])
              )
            )
            .limit(10);
          if (pending.length >= 10)
            fail(409, "У вас уже 10 открытых заявок. Отмените лишние.");
          await tx
            .insert(appointmentRequests)
            .values({
              id: w.id,
              userId: w.userId,
              clinicId: w.clinicId,
              clinicName: clinic.name,
              familyId: w.familyId,
              name: w.name,
              phone: w.phone,
              requestedDate: w.offerDate!,
              requestedTime: w.offerTime!,
              source: "waitlist",
              consentAt: new Date(),
            });
        }
        // "Not this time": the patient keeps waiting, and a freed time goes to the next in line.
        if (p.action === "decline" && w.status === "offered") {
          if (w.autoOffer && w.offerDate && w.offerTime) passOn = { clinicId: w.clinicId, date: w.offerDate, time: w.offerTime };
          await tx
            .update(careWaitlist)
            .set({ status: "waiting", offerDate: null, offerTime: null, expiresAt: null, autoOffer: false, skipSlot: w.offerDate && w.offerTime ? w.offerDate + "T" + w.offerTime : null })
            .where(eq(careWaitlist.id, w.id));
          return;
        }
        await tx
          .update(careWaitlist)
          .set({
            status:
              p.action === "accept"
                ? "requested"
                : p.action === "decline"
                  ? "declined"
                  : "cancelled",
          })
          .where(eq(careWaitlist.id, w.id));
        if (p.action === "cancel" && w.status === "offered" && w.autoOffer && w.offerDate && w.offerTime)
          passOn = { clinicId: w.clinicId, date: w.offerDate, time: w.offerTime };
      });
      const next = passOn as { clinicId: string; date: string; time: string } | null;
      if (next) {
        const { offerFreedSlot } = await import("./waitlistOffers");
        await offerFreedSlot(next.clinicId, next.date, next.time).catch(() => null);
      }
      s.json({ ok: true, needsConfirmation: p.action === "accept" });
    })
  );
}
export function registerCareOwnerRoutes(
  app: Express,
  authorized: (r: Request) => boolean,
  sameOrigin: (r: Request, s: Response) => boolean
) {
  const owner = (r: Request, s: Response, n: NextFunction) => {
    s.set("Cache-Control", "no-store");
    if (!authorized(r)) {
      s.status(401).json({ error: "Войдите в панель владельца." });
      return;
    }
    n();
  };
  const mutation = (r: Request, s: Response, n: NextFunction) => {
    if (sameOrigin(r, s)) n();
  };
  app.get(
    "/api/owner/care",
    owner,
    safe(async (_r, s) => {
      const d = await db();
      s.json({
        clinics: careJsonRows(
          await d
            .select({
              ...getTableColumns(bookingClinics),
              details: careClinics.details,
              detailsUpdatedAt: careClinics.updatedAt,
            })
            .from(bookingClinics)
            .leftJoin(careClinics, eq(careClinics.clinicId, bookingClinics.id))
        ),
        waitlist: await d
          .select({
            ...getTableColumns(careWaitlist),
            clinicName: bookingClinics.name,
          })
          .from(careWaitlist)
          .leftJoin(
            bookingClinics,
            eq(careWaitlist.clinicId, bookingClinics.id)
          )
          .orderBy(desc(careWaitlist.createdAt))
          .limit(200),
        records: careJsonRows(
          await d
            .select()
            .from(careRecords)
            .orderBy(desc(careRecords.updatedAt))
            .limit(200)
        ),
        appointments: await d
          .select()
          .from(appointmentRequests)
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(200),
      });
    })
  );
  app.put(
    "/api/owner/care/clinics/:id",
    owner,
    mutation,
    safe(async (r, s) => {
      const p = parse(detailsInput, r, s);
      if (!p) return;
      const [clinic] = await (await db())
        .select()
        .from(bookingClinics)
        .where(eq(bookingClinics.id, r.params.id))
        .limit(1);
      if (!clinic) {
        s.status(404).json({ error: "Клиника не найдена." });
        return;
      }
      await (
        await db()
      )
        .insert(careClinics)
        .values({ clinicId: clinic.id, details: p })
        .onDuplicateKeyUpdate({ set: { details: p } });
      s.json({ ok: true });
    })
  );
  app.put(
    "/api/owner/care/appointments/:id/aftercare",
    owner,
    mutation,
    safe(async (r, s) => {
      const p = parse(aftercareInput, r, s);
      if (!p) return;
      const [a] = await (await db())
        .select()
        .from(appointmentRequests)
        .where(eq(appointmentRequests.id, r.params.id))
        .limit(1);
      if (!a) {
        s.status(404).json({ error: "Заявка не найдена." });
        return;
      }
      if (a.status !== "completed") {
        s.status(409).json({ error: "Сначала отметьте визит завершённым." });
        return;
      }
      const aftercare = {
        ...p,
        publishedAt: new Date().toISOString(),
        source: "admin_transcription",
      };
      await (await db())
        .insert(careRecords)
        .values({ appointmentId: a.id, userId: a.userId, aftercare })
        .onDuplicateKeyUpdate({ set: { aftercare } });
      s.json({ ok: true });
    })
  );
  app.delete(
    "/api/owner/care/appointments/:id/aftercare",
    owner,
    mutation,
    safe(async (r, s) => {
      await (await db())
        .update(careRecords)
        .set({ aftercare: null })
        .where(eq(careRecords.appointmentId, r.params.id));
      s.json({ ok: true });
    })
  );
  app.put(
    "/api/owner/care/waitlist/:id/offer",
    owner,
    mutation,
    safe(async (r, s) => {
      const p = parse(offerInput, r, s);
      if (!p) return;
      const d = await db();
      let offered: { id: string; userId: string } | null = null;
      await d.transaction(async tx => {
        const [w] = await tx
          .select()
          .from(careWaitlist)
          .where(eq(careWaitlist.id, r.params.id))
          .limit(1)
          .for("update");
        if (!w || !["waiting", "offered"].includes(w.status))
          fail(409, "Запись недоступна для предложения.");
        if (
          p.date < w.dateFrom ||
          p.date > w.dateTo ||
          p.time < w.timeFrom ||
          p.time > w.timeTo
        )
          fail(400, "Предложение должно попадать в пожелания пациента.");
        const [clinic] = await tx
          .select()
          .from(bookingClinics)
          .where(
            and(
              eq(bookingClinics.id, w.clinicId),
              eq(bookingClinics.active, true)
            )
          )
          .limit(1);
        if (!clinic) fail(409, "Клиника приостановлена.");
        offered = w;
        await tx
          .update(careWaitlist)
          .set({
            status: "offered",
            autoOffer: false,
            offerDate: p.date,
            offerTime: p.time,
            expiresAt: new Date(
              Math.min(
                Date.now() + 24 * 3600000,
                +new Date(p.date + "T" + p.time + ":00+05:00")
              )
            ),
          })
          .where(eq(careWaitlist.id, w.id));
      });
      const sent = offered as { id: string; userId: string } | null;
      if (sent) {
        const { notifyWaitlistOffer } = await import("./notifications");
        await notifyWaitlistOffer(sent.userId, sent.id, p.date + "T" + p.time).catch(() => console.warn("[Waitlist] notify_failed"));
      }
      s.json({ ok: true });
    })
  );
}
