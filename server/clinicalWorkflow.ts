import type { Express, Request, Response, NextFunction } from "express";
import { and, eq, desc, inArray, isNull, getTableColumns } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, authenticated, guard, validVisitDate } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { careJsonRows } from "./patientCare";
import { loadClinicSchedule, scheduleAssignment, validateProviderTime, busyByProvider, overlaps, visitInterval, ScheduleError } from "./clinicScheduling";
import {
  clinicalStaff,
  clinicalGrants,
  clinicalPlans,
  clinicalMessages,
  clinicalDocuments,
  appointmentReschedules,
  appointmentRequests,
  bookingClinics,
  socialProfiles,
  careRecords,
  socialUsers,
} from "../drizzle/schema";
const text = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .refine(
      s =>
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e]/.test(s)
    );
export const planInput = z
  .object({ title: text(160), body: text(5000) })
  .strict();
export const moveInput = z
  .object({
    date: z.string().refine(s => validVisitDate(s)),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    consent: z.literal(true),
  })
  .strict()
  .refine(p => +new Date(p.date + "T" + p.time + ":00+05:00") > Date.now());
function fail(status: number, message: string): never {
  throw Object.assign(Error(message), { status });
}
const safe = (fn: (r: Request, s: Response) => Promise<unknown>) =>
  guard(async (r, s) => {
    try {
      return await fn(r, s);
    } catch (e) {
      if ((e as any).status) {
        s.status((e as any).status).json({ error: (e as Error).message });
        return;
      }
      const code = (e as any)?.cause?.code || (e as any)?.code;
      if (
        ["ER_CHECKREAD", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(
          code
        )
      ) {
        s.status(409).json({
          error:
            "Данные изменились одновременно. Обновите раздел и проверьте результат перед повтором.",
        });
        return;
      }
      throw e;
    }
  });
function parse<T>(schema: z.ZodType<T>, r: Request, s: Response) {
  const p = schema.safeParse(r.body);
  if (!p.success) {
    s.status(400).json({ error: "Проверьте поля и согласия." });
    return null;
  }
  return p.data;
}
export async function verifiedStaff(
  userId: string,
  clinicId: string,
  d: any = undefined
) {
  d ||= await db();
  const [m] = await d
    .select()
    .from(clinicalStaff)
    .innerJoin(bookingClinics, eq(clinicalStaff.clinicId, bookingClinics.id))
    .innerJoin(socialProfiles,eq(clinicalStaff.userId,socialProfiles.userId))
    .where(
      and(
        eq(clinicalStaff.userId, userId),
        eq(clinicalStaff.clinicId, clinicId),
        eq(clinicalStaff.status, "verified"),
        eq(socialProfiles.role,"doctor"),
        eq(bookingClinics.agreementConfirmed, true),
        eq(bookingClinics.active, true)
      )
    )
    .limit(1);
  return !!m;
}
export async function clinicalAccess(
  userId: string,
  id: string,
  d: any = undefined,
  doctorOnly = false,
  lock = false
) {
  d ||= await db();
  let q = d
    .select()
    .from(appointmentRequests)
    .where(eq(appointmentRequests.id, id))
    .limit(1);
  const [a] = await (lock ? q.for("update") : q);
  if (!a) fail(404, "Визит недоступен.");
  if (a.userId === userId && !doctorOnly)
    return { appointment: a, role: "patient" as const };
  if (!(await verifiedStaff(userId, a.clinicId, d)))
    fail(404, "Визит недоступен.");
  let g = d
    .select()
    .from(clinicalGrants)
    .where(
      and(
        eq(clinicalGrants.appointmentId, id),
        eq(clinicalGrants.userId, a.userId),
        eq(clinicalGrants.clinicId, a.clinicId),
        isNull(clinicalGrants.revokedAt)
      )
    )
    .limit(1);
  const [grant] = await (lock ? g.for("update") : g);
  if (!grant) fail(403, "Пациент не разрешил доступ или отозвал его.");
  return { appointment: a, role: "doctor" as const };
}
export function cleanClinicalImage(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 900000 ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    fail(400, "Нужен подготовленный JPEG до 650 КБ.");
  const b = Buffer.from(value.slice(23), "base64");
  if (b.length > 650000 || b[0] !== 255 || b[1] !== 216)
    fail(400, "Некорректное изображение.");
  const kept = [b.subarray(0, 2)];
  let i = 2,
    dimensions = false;
  while (i < b.length) {
    if (b[i] !== 255) break;
    const start = i;
    while (b[i] === 255) i++;
    const marker = b[i++];
    if (marker === 0xda) {
      if (!dimensions || b[b.length - 2] !== 255 || b[b.length - 1] !== 217)
        break;
      kept.push(b.subarray(start));
      return "data:image/jpeg;base64," + Buffer.concat(kept).toString("base64");
    }
    if (i + 2 > b.length) break;
    const len = b.readUInt16BE(i);
    if (len < 2 || i + len > b.length) break;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (len < 8) break;
      const h = b.readUInt16BE(i + 3),
        w = b.readUInt16BE(i + 5);
      if (!w || !h || w > 1600 || h > 1600) break;
      dimensions = true;
    }
    if (!((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe))
      kept.push(b.subarray(start, i + len));
    i += len;
  }
  fail(400, "Некорректное изображение.");
}
export async function decideReschedule(
  id: string,
  decision: "approved" | "declined",
  userId: string | null
) {
  const d = await db();
  let freed: { clinicId: string; status: string; confirmedDate: string | null; confirmedTime: string | null } | null = null;
  const done = await d.transaction(async tx => {
    const [r0] = await tx
      .select()
      .from(appointmentReschedules)
      .where(eq(appointmentReschedules.id, id))
      .limit(1);
    if (!r0) fail(404, "Запрос не найден.");
    const configuration=await loadClinicSchedule(tx,r0.clinicId);
    const [a] = await tx
      .select()
      .from(appointmentRequests)
      .where(eq(appointmentRequests.id, r0.appointmentId))
      .limit(1)
      .for("update");
    if (!a) fail(404, "Визит не найден.");
    if (userId && !(await verifiedStaff(userId, a.clinicId, tx)))
      fail(403, "Нужна подтверждённая связь с этой клиникой.");
    const [r] = await tx
      .select()
      .from(appointmentReschedules)
      .where(eq(appointmentReschedules.id, id))
      .limit(1)
      .for("update");
    if (r.status !== "pending") fail(409, "Запрос уже обработан.");
    if (a.status !== "confirmed") fail(409, "Визит больше не подтверждён.");
    if (decision === "approved") {
      if (
        a.confirmedDate !== r.previousDate ||
        a.confirmedTime !== r.previousTime ||
        !validVisitDate(r.date) ||
        +new Date(r.date + "T" + r.time + ":00+05:00") <= Date.now()
      )
        fail(409, "Время визита изменилось или запрос устарел.");
      const assignment=await scheduleAssignment(tx,a,r.date,r.time,configuration);
      freed = { ...a };
      await tx
        .update(appointmentRequests)
        .set({
          confirmedDate: r.date,
          confirmedTime: r.time,
          slotKey: a.clinicId + ":" + r.date + ":" + r.time,
          ...assignment,
        })
        .where(eq(appointmentRequests.id, a.id));
    }
    await tx
      .update(appointmentReschedules)
      .set({ status: decision, pendingKey: null })
      .where(eq(appointmentReschedules.id, id));
  });
  // The old time of a moved visit is free for the waiting list.
  if (freed) (await import("./waitlistOffers")).slotFreed(freed);
  // A refusal reaches the patient too, so they do not wait for an answer that already came.
  if (decision === "declined") {
    const [r] = await d
      .select({ userId: appointmentReschedules.userId })
      .from(appointmentReschedules)
      .where(eq(appointmentReschedules.id, id))
      .limit(1);
    if (r)
      await (await import("./notifications"))
        .notifyRescheduleDeclined(r.userId, id)
        .catch(e => console.error("[reschedule:notify]", e instanceof Error ? e.message : e));
  }
  return done;
}
export function registerClinicalRoutes(app: Express) {
  app.use("/api/clinical", authenticated);
  app.get(
    "/api/clinical/me",
    safe(async (_r, s) => {
      const d = await db();
      s.json({
        memberships: await d
          .select({
            ...getTableColumns(clinicalStaff),
            clinicName: bookingClinics.name,
          })
          .from(clinicalStaff)
          .innerJoin(
            bookingClinics,
            eq(clinicalStaff.clinicId, bookingClinics.id)
          )
          .where(eq(clinicalStaff.userId, s.locals.userId)),
        clinics: await d
          .select({ id: bookingClinics.id, name: bookingClinics.name })
          .from(bookingClinics)
          .where(
            and(
              eq(bookingClinics.active, true),
              eq(bookingClinics.agreementConfirmed, true)
            )
          ),
      });
    })
  );
  app.post(
    "/api/clinical/apply",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z
          .object({
            clinicId: z.string().uuid(),
            qualification: text(500),
            consent: z.literal(true),
          })
          .strict(),
        r,
        s
      );
      if (!p) return;
      const d = await db();
      await d.transaction(async tx => {
        const [profile] = await tx
          .select()
          .from(socialProfiles)
          .where(eq(socialProfiles.userId, s.locals.userId))
          .limit(1);
        if (profile?.role !== "doctor")
          fail(403, "Выберите роль врача в профиле.");
        const [c] = await tx
          .select()
          .from(bookingClinics)
          .where(
            and(
              eq(bookingClinics.id, p.clinicId),
              eq(bookingClinics.agreementConfirmed, true),
              eq(bookingClinics.active, true)
            )
          )
          .limit(1);
        if (!c) fail(404, "Клиника не подключена.");
        await tx
          .select()
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        const existing = await tx
          .select()
          .from(clinicalStaff)
          .where(
            and(
              eq(clinicalStaff.userId, s.locals.userId),
              eq(clinicalStaff.clinicId, p.clinicId)
            )
          )
          .limit(1);
        if (existing[0]?.status === "verified")
          fail(409, "Связь с клиникой уже подтверждена.");
        if (existing[0])
          await tx
            .update(clinicalStaff)
            .set({
              qualification: p.qualification,
              status: "pending",
              verifiedAt: null,
            })
            .where(eq(clinicalStaff.id, existing[0].id));
        else
          await tx.insert(clinicalStaff).values({
            id: randomUUID(),
            userId: s.locals.userId,
            clinicId: p.clinicId,
            qualification: p.qualification,
          });
      });
      s.json({ ok: true, status: "pending" });
    })
  );
  app.get(
    "/api/clinical/history",
    safe(async (_r, s) => {
      const d = await db(),
        user = s.locals.userId;
      const appointments = await d
        .select({
          ...getTableColumns(appointmentRequests),
          clinicPhone: bookingClinics.phone,
        })
        .from(appointmentRequests)
        .leftJoin(
          bookingClinics,
          eq(appointmentRequests.clinicId, bookingClinics.id)
        )
        .where(eq(appointmentRequests.userId, user))
        .orderBy(desc(appointmentRequests.createdAt))
        .limit(100);
      const plans = await d
        .select()
        .from(clinicalPlans)
        .where(eq(clinicalPlans.userId, user))
        .orderBy(desc(clinicalPlans.createdAt))
        .limit(100);
      const planIds = plans.map(p => p.id);
      s.json({
        appointments,
        grants: await d
          .select()
          .from(clinicalGrants)
          .where(eq(clinicalGrants.userId, user)),
        plans: plans.map(p =>
          p.status === "retracted" ? { ...p, body: "" } : p
        ),
        messages: planIds.length
          ? await d
              .select()
              .from(clinicalMessages)
              .where(inArray(clinicalMessages.planId, planIds))
              .orderBy(desc(clinicalMessages.createdAt))
              .limit(500)
          : [],
        documents: await d
          .select({
            id: clinicalDocuments.id,
            appointmentId: clinicalDocuments.appointmentId,
            title: clinicalDocuments.title,
            createdAt: clinicalDocuments.createdAt,
          })
          .from(clinicalDocuments)
          .where(eq(clinicalDocuments.userId, user))
          .orderBy(desc(clinicalDocuments.createdAt))
          .limit(100),
        reschedules: await d
          .select()
          .from(appointmentReschedules)
          .where(eq(appointmentReschedules.userId, user))
          .orderBy(desc(appointmentReschedules.createdAt))
          .limit(100),
        records: careJsonRows(
          await d
            .select()
            .from(careRecords)
            .where(eq(careRecords.userId, user))
            .orderBy(desc(careRecords.updatedAt))
            .limit(100)
        ),
      });
    })
  );
  app.put(
    "/api/clinical/appointments/:id/access",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z.object({ allow: z.boolean(), consent: z.literal(true) }).strict(),
        r,
        s
      );
      if (!p) return;
      const d = await db();
      await d.transaction(async tx => {
        const { appointment: a } = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          false,
          true
        );
        if (a.userId !== s.locals.userId)
          fail(403, "Только владелец данных управляет доступом.");
        await tx
          .insert(clinicalGrants)
          .values({
            appointmentId: a.id,
            userId: a.userId,
            clinicId: a.clinicId,
            consentAt: new Date(),
            revokedAt: p.allow ? null : new Date(),
          })
          .onDuplicateKeyUpdate({
            set: {
              consentAt: new Date(),
              revokedAt: p.allow ? null : new Date(),
            },
          });
      });
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/clinical/clinic/:id",
    safe(async (r, s) => {
      const d = await db();
      if (!(await verifiedStaff(s.locals.userId, r.params.id, d)))
        fail(403, "Клиника не подтверждена для вашего аккаунта.");
      s.json({
        patients: await d
          .select(getTableColumns(appointmentRequests))
          .from(appointmentRequests)
          .innerJoin(
            clinicalGrants,
            and(
              eq(clinicalGrants.appointmentId, appointmentRequests.id),
              isNull(clinicalGrants.revokedAt),
              eq(clinicalGrants.clinicId, r.params.id)
            )
          )
          .where(eq(appointmentRequests.clinicId, r.params.id))
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(100),
        reschedules: await d
          .select({
            ...getTableColumns(appointmentReschedules),
            patientName: appointmentRequests.name,
          })
          .from(appointmentReschedules)
          .innerJoin(
            appointmentRequests,
            eq(appointmentReschedules.appointmentId, appointmentRequests.id)
          )
          .where(
            and(
              eq(appointmentReschedules.clinicId, r.params.id),
              eq(appointmentReschedules.status, "pending")
            )
          )
          .limit(100),
      });
    })
  );
  app.get(
    "/api/clinical/appointments/:id/access",
    safe(async (r, s) => {
      await clinicalAccess(s.locals.userId, r.params.id);
      s.json({ allowed: true });
    })
  );
  app.get(
    "/api/clinical/appointments/:id",
    safe(async (r, s) => {
      const d = await db(),
        a = await clinicalAccess(s.locals.userId, r.params.id, d);
      const plans = await d
        .select()
        .from(clinicalPlans)
        .where(eq(clinicalPlans.appointmentId, r.params.id))
        .orderBy(desc(clinicalPlans.createdAt))
        .limit(100);
      s.json({
        appointment: a.appointment,
        role: a.role,
        plans: plans.map(p =>
          p.status === "retracted" ? { ...p, body: "" } : p
        ),
        messages: plans.length
          ? await d
              .select()
              .from(clinicalMessages)
              .where(
                inArray(
                  clinicalMessages.planId,
                  plans.map(p => p.id)
                )
              )
              .limit(500)
          : [],
        records: careJsonRows(
          await d
            .select()
            .from(careRecords)
            .where(eq(careRecords.appointmentId, r.params.id))
        ),
        documents: await d
          .select({
            id: clinicalDocuments.id,
            title: clinicalDocuments.title,
            createdAt: clinicalDocuments.createdAt,
          })
          .from(clinicalDocuments)
          .where(eq(clinicalDocuments.appointmentId, r.params.id))
          .limit(100),
      });
    })
  );
  app.post(
    "/api/clinical/appointments/:id/plans",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(planInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        const { appointment: a } = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          true,
          true
        );
        const [profile] = await tx
          .select()
          .from(clinicalStaff)
          .where(
            and(
              eq(clinicalStaff.userId, s.locals.userId),
              eq(clinicalStaff.clinicId, a.clinicId),
              eq(clinicalStaff.status, "verified")
            )
          )
          .limit(1);
        if (!profile?.verifiedName)
          fail(403, "Нужно подтверждённое имя врача.");
        const existing = await tx
          .select({ id: clinicalPlans.id })
          .from(clinicalPlans)
          .where(eq(clinicalPlans.appointmentId, a.id))
          .limit(100);
        if (existing.length >= 100)
          fail(409, "Для этого визита уже сохранено 100 планов.");
        await tx.insert(clinicalPlans).values({
          id,
          appointmentId: a.id,
          userId: a.userId,
          clinicId: a.clinicId,
          authorId: s.locals.userId,
          authorName: profile.verifiedName,
          title: p.title,
          body: p.body,
        });
      });
      s.status(201).json({ id });
    })
  );
  app.post(
    "/api/clinical/plans/:id/messages",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(z.object({ body: text(2000) }).strict(), r, s);
      if (!p) return;
      const d = await db();
      await d.transaction(async tx => {
        const [plan] = await tx
          .select()
          .from(clinicalPlans)
          .where(eq(clinicalPlans.id, r.params.id))
          .limit(1);
        if (!plan || plan.status !== "published") fail(404, "План недоступен.");
        const access = await clinicalAccess(
          s.locals.userId,
          plan.appointmentId,
          tx,
          false,
          true
        );
        if (access.role === "patient") {
          const [g] = await tx
            .select()
            .from(clinicalGrants)
            .where(
              and(
                eq(clinicalGrants.appointmentId, plan.appointmentId),
                isNull(clinicalGrants.revokedAt)
              )
            )
            .limit(1);
          if (!g) fail(403, "Разрешите доступ клинике, чтобы передать вопрос.");
        }
        const existing = await tx
          .select({ id: clinicalMessages.id })
          .from(clinicalMessages)
          .where(eq(clinicalMessages.planId, plan.id))
          .limit(200);
        if (existing.length >= 200)
          fail(
            409,
            "В этом обсуждении уже 200 сообщений. Свяжитесь с клиникой."
          );
        await tx.insert(clinicalMessages).values({
          id: randomUUID(),
          planId: plan.id,
          authorId: s.locals.userId,
          authorRole: access.role,
          body: p.body,
        });
      });
      s.status(201).json({ ok: true });
    })
  );
  app.post(
    "/api/clinical/plans/:id/retract",
    requireSameOrigin,
    safe(async (r, s) => {
      const d = await db();
      const [p] = await d
        .select()
        .from(clinicalPlans)
        .where(eq(clinicalPlans.id, r.params.id))
        .limit(1);
      if (!p) fail(404, "План недоступен.");
      await clinicalAccess(s.locals.userId, p.appointmentId, d, true);
      if (p.authorId !== s.locals.userId)
        fail(403, "Снять публикацию может её автор.");
      await d
        .update(clinicalPlans)
        .set({ status: "retracted" })
        .where(eq(clinicalPlans.id, p.id));
      s.json({ ok: true });
    })
  );
  app.delete(
    "/api/clinical/plans/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      await (await db())
        .delete(clinicalPlans)
        .where(
          and(
            eq(clinicalPlans.id, r.params.id),
            eq(clinicalPlans.userId, s.locals.userId)
          )
        );
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/clinical/appointments/:id/documents",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z
          .object({
            title: text(160),
            image: z.string().max(900000),
            consent: z.literal(true),
          })
          .strict(),
        r,
        s
      );
      if (!p) return;
      const image = cleanClinicalImage(p.image),
        d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        await tx
          .select()
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        const { appointment: a } = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          false,
          true
        );
        if (a.userId !== s.locals.userId)
          fail(403, "Добавлять снимки может владелец аккаунта.");
        const rows = await tx
          .select({ id: clinicalDocuments.id })
          .from(clinicalDocuments)
          .where(eq(clinicalDocuments.userId, s.locals.userId))
          .limit(20);
        if (rows.length >= 20)
          fail(409, "Можно хранить до 20 снимков. Удалите ненужный файл.");
        await tx.insert(clinicalDocuments).values({
          id,
          appointmentId: a.id,
          userId: a.userId,
          title: p.title,
          image,
        });
      });
      s.status(201).json({ id });
    })
  );
  app.get(
    "/api/clinical/documents/:id/content",
    safe(async (r, s) => {
      const d = await db(),
        [doc] = await d
          .select()
          .from(clinicalDocuments)
          .where(eq(clinicalDocuments.id, r.params.id))
          .limit(1);
      if (!doc) fail(404, "Файл недоступен.");
      await clinicalAccess(s.locals.userId, doc.appointmentId, d);
      s.set({
        "Content-Type": "image/jpeg",
        "Content-Disposition": 'inline; filename="Carevigate-document.jpg"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      }).send(Buffer.from(doc.image.slice(23), "base64"));
    })
  );
  app.delete(
    "/api/clinical/documents/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      await (await db())
        .delete(clinicalDocuments)
        .where(
          and(
            eq(clinicalDocuments.id, r.params.id),
            eq(clinicalDocuments.userId, s.locals.userId)
          )
        );
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/clinical/appointments/:id/reschedule",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(moveInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        const { appointment: a } = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          false,
          true
        );
        if (a.userId !== s.locals.userId || a.status !== "confirmed")
          fail(409, "Перенос доступен владельцу подтверждённой записи.");
        if (a.confirmedDate === p.date && a.confirmedTime === p.time)
          fail(400, "Выберите другое время.");
        // With a doctor from the clinic's schedule, refuse at once a time that is outside the shift or taken.
        if (a.providerKey) {
          const config = await loadClinicSchedule(tx, a.clinicId, false);
          if (config) {
            const duration = a.durationMinutes || config.services.find(x => x.id === a.serviceKey)?.durationMinutes || 30;
            try { validateProviderTime(config, a.providerKey, p.date, p.time, duration); }
            catch (e) { fail(409, e instanceof ScheduleError ? e.message : "Выберите другое время."); }
            const busy = (await busyByProvider(tx, a.clinicId, p.date, config, a.id)).get(a.providerKey) || [];
            if (busy.some(b => overlaps(visitInterval(p.time, duration), b)))
              fail(409, "У врача это время занято. Выберите другое.");
          }
        }
        await tx.insert(appointmentReschedules).values({
          id,
          appointmentId: a.id,
          userId: a.userId,
          clinicId: a.clinicId,
          date: p.date,
          time: p.time,
          previousDate: a.confirmedDate!,
          previousTime: a.confirmedTime!,
          pendingKey: a.id,
        });
      });
      s.status(201).json({ id });
    })
  );
  app.post(
    "/api/clinical/reschedules/:id/cancel",
    requireSameOrigin,
    safe(async (r, s) => {
      await (
        await db()
      )
        .update(appointmentReschedules)
        .set({ status: "cancelled", pendingKey: null })
        .where(
          and(
            eq(appointmentReschedules.id, r.params.id),
            eq(appointmentReschedules.userId, s.locals.userId),
            eq(appointmentReschedules.status, "pending")
          )
        );
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/clinical/reschedules/:id/decide",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z
          .object({
            decision: z.enum(["approved", "declined"]),
            availabilityConfirmed: z.literal(true),
          })
          .strict(),
        r,
        s
      );
      if (!p) return;
      await decideReschedule(r.params.id, p.decision, s.locals.userId);
      s.json({ ok: true });
    })
  );
}
export function registerClinicalOwnerRoutes(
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
  app.get(
    "/api/owner/clinical",
    owner,
    safe(async (_r, s) => {
      const d = await db();
      s.json({
        applications: await d
          .select({
            ...getTableColumns(clinicalStaff),
            doctorName: socialProfiles.name,
            clinicName: bookingClinics.name,
          })
          .from(clinicalStaff)
          .leftJoin(
            socialProfiles,
            eq(clinicalStaff.userId, socialProfiles.userId)
          )
          .innerJoin(
            bookingClinics,
            eq(clinicalStaff.clinicId, bookingClinics.id)
          )
          .orderBy(desc(clinicalStaff.createdAt))
          .limit(200),
        reschedules: await d
          .select({
            ...getTableColumns(appointmentReschedules),
            patientName: appointmentRequests.name,
            clinicName: appointmentRequests.clinicName,
          })
          .from(appointmentReschedules)
          .innerJoin(
            appointmentRequests,
            eq(appointmentReschedules.appointmentId, appointmentRequests.id)
          )
          .where(eq(appointmentReschedules.status, "pending"))
          .limit(200),
      });
    })
  );
  app.post(
    "/api/owner/clinical/staff/:id",
    owner,
    safe(async (r, s) => {
      if (!sameOrigin(r, s)) return;
      const p = parse(
        z.union([
          z
            .object({
              status: z.literal("verified"),
              verifiedName: text(80),
              qualificationChecked: z.literal(true),
              clinicApproval: z.literal(true),
            })
            .strict(),
          z.object({ status: z.literal("revoked") }).strict(),
        ]),
        r,
        s
      );
      if (!p) return;
      const d = await db(),
        [m] = await d
          .select()
          .from(clinicalStaff)
          .innerJoin(
            bookingClinics,
            eq(clinicalStaff.clinicId, bookingClinics.id)
          )
          .where(eq(clinicalStaff.id, r.params.id))
          .limit(1);
      if (
        !m ||
        (p.status === "verified" && !m.booking_clinics.agreementConfirmed)
      )
        fail(
          409,
          "Нужна подключённая клиника с подтверждённой договорённостью."
        );
      await d
        .update(clinicalStaff)
        .set({
          status: p.status,
          verifiedName: p.status === "verified" ? p.verifiedName : null,
          verifiedAt: p.status === "verified" ? new Date() : null,
        })
        .where(eq(clinicalStaff.id, r.params.id));
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/owner/clinical/reschedules/:id/decide",
    owner,
    safe(async (r, s) => {
      if (!sameOrigin(r, s)) return;
      const p = parse(
        z
          .object({
            decision: z.enum(["approved", "declined"]),
            availabilityConfirmed: z.literal(true),
          })
          .strict(),
        r,
        s
      );
      if (!p) return;
      await decideReschedule(r.params.id, p.decision, null);
      s.json({ ok: true });
    })
  );
}
