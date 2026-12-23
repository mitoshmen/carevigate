import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { and, eq, desc, inArray, isNull, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "./db";
import { getSession, requireSameOrigin } from "./socialAuth";
import { delaysFor, lateWindowOpen } from "./runningLate";
import { clinicHours } from "./clinicHours";
import { peekPoint } from "./clinicRoute";
import { ScheduleError, scheduleInput, loadClinicSchedule, scheduleAssignment, attendanceToken, attendanceCurrent, freeTimes, busyByProvider, almatyNotBefore, validateProviderTime, visitInterval, overlaps } from "./clinicScheduling";
import {
  careFamily,
  bookingClinics,
  appointmentRequests,
  subscriptionRequests,
  appointmentAttendance,
  clinicDeskAudit,
  clinicSchedules,
  clinicalDocuments,
  clinicalGrants,
  appointmentReschedules,
} from "../drizzle/schema";
export const plans = [
  { id: "patient", name: "Пациент", amount: 0, currency: "KZT" },
  { id: "doctor", name: "Врач Pro", amount: 9900, currency: "KZT" },
  { id: "clinic", name: "Клиника", amount: 29900, currency: "KZT" },
] as const;
const clean = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(s => !/[\p{Cc}\p{Cf}]/u.test(s));
const phone = clean(25).refine(
  s => /^\+?[\d ()-]{7,25}$/.test(s) && s.replace(/\D/g, "").length >= 7
);
export const clinicInput = z
  .object({
    name: clean(120),
    address: clean(240),
    phone,
    agreementConfirmed: z.literal(true),
    active: z.boolean(),
  })
  .strict();
export function validVisitDate(s: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00+05:00");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return (
    Number.isFinite(+d) &&
    new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s &&
    s >= today &&
    +d <= +now + 90 * 86400000
  );
}
export const bookingInput = z
  .object({
    clinicId: z.string().uuid(),
    familyId:z.string().uuid().optional(),
    name: clean(80),
    phone,
    date: z.string().refine(s => validVisitDate(s)),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    consent: z.literal(true),
    /** Optional and separate: the clinic may later invite this person to come again. */
    recall: z.boolean().optional(),
    requestId: z.string().uuid(),
    source: z.enum(["site", "qr", "rebook"]).optional(),
    providerId: z.string().uuid().optional(),
    serviceId: z.string().uuid().optional(),
  })
  .strict()
  .refine(p => +new Date(p.date + "T" + p.time + ":00+05:00") > Date.now());
export const transitionInput = z
  .object({
    status: z.enum(["confirmed", "cancelled", "completed"]),
    date: z.string().optional(),
    time: z.string().optional(),
    providerId: z.string().uuid().optional(),
    serviceId: z.string().uuid().optional(),
  })
  .strict();
/** What the patient's card says about moving a visit: a request still waiting, or the clinic's refusal
 * of the latest one while the old time still stands. */
export function moveState(a:{status:string;confirmedDate:string|null;confirmedTime:string|null},newestFirst:{id:string;appointmentId:string;date:string;time:string;status:string;previousDate:string;previousTime:string}[]){
  const pending=newestFirst.find(m=>m.status==='pending'),latest=newestFirst[0];
  const refused=!pending&&latest?.status==='declined'&&a.status==='confirmed'&&latest.previousDate===a.confirmedDate&&latest.previousTime===a.confirmedTime;
  return {reschedule:pending?{id:pending.id,appointmentId:pending.appointmentId,date:pending.date,time:pending.time}:null,declinedMove:refused?{date:latest.date,time:latest.time}:null};
}
export const guard =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e instanceof ScheduleError) { res.status(e.status).json({ error: e.message }); return; }
      if (
        [e, (e as { cause?: unknown })?.cause].some(
          x => (x as { code?: string })?.code === "ER_DUP_ENTRY"
        )
      ) {
        res.status(409).json({
          error:
            "Это время уже занято или заявка уже сохранена. Обновите список.",
        });
        return;
      }
      console.warn("[Appointments] operation_failed");
      res
        .status(503)
        .json({ error: "Не удалось сохранить данные. Повторите позже." });
    }
  };
export async function db() {
  const d = await getDb();
  if (!d) throw Error("database_unavailable");
  return d;
}
const mutationRequests = new Map<string, { count: number; until: number }>();
export async function authenticated(req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  try {
    const s = await getSession(req);
    if (!s) {
      res.status(401).json({ error: "Войдите в аккаунт." });
      return;
    }
    if (req.method !== "GET") {
      const now = Date.now();
      for (const [key, b] of mutationRequests)
        if (b.until <= now) mutationRequests.delete(key);
      const bucket = mutationRequests.get(s.userId) || {
        count: 0,
        until: now + 60000,
      };
      if (bucket.count >= 30) {
        res
          .set("Retry-After", String(Math.ceil((bucket.until - now) / 1000)))
          .status(429)
          .json({ error: "Слишком много запросов. Подождите минуту." });
        return;
      }
      bucket.count++;
      mutationRequests.set(s.userId, bucket);
    }
    res.locals.userId = s.userId;
    next();
  } catch {
    res.status(503).json({ error: "Не удалось проверить аккаунт." });
  }
}
// The clinic's own "how to prepare" text for the chosen service, for visits still ahead.
async function preparationFor(d: any, rows: { id: string; clinicId: string; serviceKey: string | null; status: string }[]) {
  const ahead = rows.filter(a => a.serviceKey && (a.status === "requested" || a.status === "confirmed"));
  const out = new Map<string, string>();
  const { loadClinicSchedule } = await import("./clinicScheduling");
  for (const clinicId of new Set(ahead.map(a => a.clinicId))) {
    // A clinic with a broken stored schedule must not hide the patient's visits.
    const config = await loadClinicSchedule(d, clinicId, false).catch(() => null);
    for (const a of ahead) {
      const text = a.clinicId === clinicId && config?.services.find(x => x.id === a.serviceKey)?.preparation;
      if (text) out.set(a.id, text);
    }
  }
  return out;
}
export function registerAppointmentRoutes(app: Express) {
  app.use(["/api/booking", "/api/subscriptions"], (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get(
    "/api/booking/clinics",
    guard(async (_req, res) => {
      const d = await db();
      const clinics = await d
        .select({
          id: bookingClinics.id,
          name: bookingClinics.name,
          address: bookingClinics.address,
          phone: bookingClinics.phone,
        })
        .from(bookingClinics)
        .where(eq(bookingClinics.active, true));
      const schedules = clinics.length
        ? await d.select().from(clinicSchedules).where(inArray(clinicSchedules.clinicId, clinics.map(c => c.id)))
        : [];
      const now = Date.now();
      const ratings = clinics.length ? await (await import("./clinicReviews")).clinicRatings(now).catch(() => new Map()) : new Map();
      res.json({
        clinics: clinics.map(c => {
          const row = schedules.find(s => s.clinicId === c.id);
          const parsed = row ? scheduleInput.safeParse(row.configuration) : null;
          const point = peekPoint(c.address, now);
          const config = parsed?.success ? parsed.data : null;
          return { ...c, hours: clinicHours(config, now), point: point ? [point[1], point[0]] : null, rating: ratings.get(c.id) ?? null,
            // Only what a patient needs to choose: names, durations and the clinic's own prices.
            services: (config?.services || []).filter(x => x.active).map(x => ({ id: x.id, name: x.name, durationMinutes: x.durationMinutes, price: x.price ?? null, priceTo: x.priceTo ?? null })),
            doctors: (config?.providers || []).filter(x => x.active).map(x => ({ id: x.id, name: x.name })) };
        }),
      });
    })
  );
  const slotQuery = z.object({ date: z.string().refine(x => validVisitDate(x)), serviceId: z.string().uuid().optional(), exclude: z.string().uuid().optional() }).strict();
  app.get(
    "/api/booking/clinics/:id/slots",
    guard(async (req, res) => {
      res.set("Cache-Control", "no-store");
      const q = slotQuery.safeParse(req.query);
      if (!q.success || !z.string().uuid().safeParse(req.params.id).success) {
        res.status(400).json({ error: "Выберите дату в ближайшие 90 дней." });
        return;
      }
      const d = await db();
      const [clinic] = await d.select({ id: bookingClinics.id }).from(bookingClinics)
        .where(and(eq(bookingClinics.id, req.params.id), eq(bookingClinics.active, true))).limit(1);
      if (!clinic) { res.status(404).json({ error: "Клиника сейчас не принимает заявки." }); return; }
      const config = await loadClinicSchedule(d, clinic.id, false);
      if (!config) { res.json({ configured: false, doctors: [] }); return; }
      const service = q.data.serviceId ? config.services.find(x => x.id === q.data.serviceId && x.active) : null;
      if (q.data.serviceId && !service) { res.status(409).json({ error: "Эта услуга сейчас недоступна." }); return; }
      const duration = service?.durationMinutes || 30;
      // Only the patient's own visit may be left out (rescheduling it should not block its own time).
      let exclude: string | undefined;
      if (q.data.exclude) {
        const session = await getSession(req);
        const [own] = session ? await d.select({ id: appointmentRequests.id }).from(appointmentRequests)
          .where(and(eq(appointmentRequests.id, q.data.exclude), eq(appointmentRequests.userId, session.userId))).limit(1) : [];
        exclude = own?.id;
      }
      const busy = await busyByProvider(d, clinic.id, q.data.date, config, exclude);
      const notBefore = almatyNotBefore(q.data.date);
      res.json({
        configured: true,
        duration,
        doctors: config.providers.filter(p => p.active).map(p => ({ id: p.id, name: p.name, times: freeTimes(config, p.id, q.data.date, duration, busy.get(p.id) || [], notBefore) })),
      });
    })
  );
  app.get(
    "/api/booking/appointments",
    authenticated,
    guard(async (_req, res) => {
      const rows = await (await db())
          .select({...getTableColumns(appointmentRequests),clinicAddress:bookingClinics.address,clinicPhone:bookingClinics.phone,attendanceStamp:appointmentAttendance.slotStamp})
          .from(appointmentRequests)
          .leftJoin(bookingClinics,eq(appointmentRequests.clinicId,bookingClinics.id))
          .leftJoin(appointmentAttendance,eq(appointmentRequests.id,appointmentAttendance.appointmentId))
          .where(eq(appointmentRequests.userId, res.locals.userId))
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(100);
      const late = await delaysFor(rows);
      // Photos the patient attached (titles only) and whether the clinic's doctors may see them.
      const d = await db(), userId = res.locals.userId;
      const docs = !rows.length ? [] : await d.select({ id: clinicalDocuments.id, appointmentId: clinicalDocuments.appointmentId, title: clinicalDocuments.title, createdAt: clinicalDocuments.createdAt })
        .from(clinicalDocuments).where(eq(clinicalDocuments.userId, userId)).orderBy(desc(clinicalDocuments.createdAt)).limit(100);
      const grants = !rows.length ? [] : await d.select({ appointmentId: clinicalGrants.appointmentId }).from(clinicalGrants)
        .where(and(eq(clinicalGrants.userId, userId), isNull(clinicalGrants.revokedAt)));
      // The newest move per visit: still waiting, or refused by the clinic.
      const moves = !rows.length ? [] : await d.select({ id: appointmentReschedules.id, appointmentId: appointmentReschedules.appointmentId, date: appointmentReschedules.date, time: appointmentReschedules.time, status: appointmentReschedules.status, previousDate: appointmentReschedules.previousDate, previousTime: appointmentReschedules.previousTime })
        .from(appointmentReschedules).where(eq(appointmentReschedules.userId, userId)).orderBy(desc(appointmentReschedules.createdAt)).limit(200);
      const done = rows.filter(a => a.status === "completed").map(a => a.id);
      const reviews = done.length ? await (await import("./clinicReviews")).ownReviews(userId, done) : new Map();
      const prep = await preparationFor(d, rows);
      res.json({ appointments: rows.map(({attendanceStamp,...a})=>({...a,attendanceToken:attendanceToken(a),attendanceConfirmed:attendanceCurrent(a,attendanceStamp),lateMinutes:late.get(a.id)?.minutes??null,lateWindow:lateWindowOpen(a),documents:docs.filter(x=>x.appointmentId===a.id).map(({appointmentId,...x})=>x),clinicAccess:grants.some(g=>g.appointmentId===a.id),review:reviews.get(a.id)??null,preparation:prep.get(a.id)??null,...moveState(a,moves.filter(m=>m.appointmentId===a.id))})) });
    })
  );
  app.post('/api/booking/appointments/:id/attendance', requireSameOrigin, authenticated, guard(async (req,res)=>{
    const p=z.object({slotStamp:z.string().regex(/^[a-f0-9]{64}$/)}).strict().safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Обновите карточку записи.'});return;}
    const result=await(await db()).transaction(async tx=>{
      const[a]=await tx.select().from(appointmentRequests).where(and(eq(appointmentRequests.id,req.params.id),eq(appointmentRequests.userId,res.locals.userId))).limit(1).for('update');
      if(!a)return 404;
      if(attendanceToken(a)!==p.data.slotStamp||+new Date(a.confirmedDate+'T'+a.confirmedTime+':00+05:00')<=Date.now())return 409;
      await tx.insert(appointmentAttendance).values({appointmentId:a.id,userId:res.locals.userId,slotStamp:p.data.slotStamp})
        .onDuplicateKeyUpdate({set:{slotStamp:p.data.slotStamp,acceptedAt:new Date()}});
      return 200;
    });
    res.status(result).json(result===200?{ok:true}:{error:result===404?'Запись не найдена.':'Время или статус изменились. Обновите запись и подтвердите новое время.'});
  }));
  app.post(
    "/api/booking/appointments",
    requireSameOrigin,
    authenticated,
    guard(async (req, res) => {
      const parsed = bookingInput.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Проверьте имя, телефон, дату (до 90 дней), время и согласие.",
        });
        return;
      }
      const p = parsed.data,
        d = await db();
      const [existing] = await d
        .select()
        .from(appointmentRequests)
        .where(
          and(
            eq(appointmentRequests.id, p.requestId),
            eq(appointmentRequests.userId, res.locals.userId)
          )
        )
        .limit(1);
      if (existing) {
        res.json({ appointment: existing });
        return;
      }
      const [clinic] = await d
        .select()
        .from(bookingClinics)
        .where(
          and(
            eq(bookingClinics.id, p.clinicId),
            eq(bookingClinics.active, true)
          )
        )
        .limit(1);
      if (!clinic) {
        res.status(409).json({ error: "Клиника сейчас не принимает заявки." });
        return;
      }
      const pending = await d
        .select({ id: appointmentRequests.id })
        .from(appointmentRequests)
        .where(
          and(
            eq(appointmentRequests.userId, res.locals.userId),
            inArray(appointmentRequests.status, ["requested", "confirmed"])
          )
        )
        .limit(10);
      if (pending.length >= 10) {
        res
          .status(429)
          .json({ error: "У вас уже 10 открытых заявок. Отмените лишние." });
        return;
      }
      // A doctor and service picked from the clinic's schedule: the time must still be free.
      let assignment: { providerKey?: string; serviceKey?: string } = {};
      if (p.providerId || p.serviceId) {
        const config = await loadClinicSchedule(d, clinic.id, false);
        const service = config?.services.find(x => x.id === p.serviceId && x.active);
        if (!config || !service || !p.providerId) {
          res.status(409).json({ error: "Расписание клиники изменилось. Выберите врача и услугу заново." });
          return;
        }
        try { validateProviderTime(config, p.providerId, p.date, p.time, service.durationMinutes); }
        catch (e) { res.status(409).json({ error: e instanceof ScheduleError ? e.message : "Выберите другое время." }); return; }
        const busy = (await busyByProvider(d, clinic.id, p.date, config)).get(p.providerId) || [];
        if (busy.some(b => overlaps(visitInterval(p.time, service.durationMinutes), b))) {
          res.status(409).json({ error: "Это время только что заняли. Выберите другое." });
          return;
        }
        assignment = { providerKey: p.providerId, serviceKey: service.id };
      }
      let member:typeof careFamily.$inferSelect|undefined;
      if(p.familyId){[member]=await d.select().from(careFamily).where(and(eq(careFamily.id,p.familyId),eq(careFamily.userId,res.locals.userId))).limit(1);if(!member){res.status(404).json({error:'Семейный профиль не найден.'});return;}}
      await d.insert(appointmentRequests).values({
        id: p.requestId,
        userId: res.locals.userId,
        clinicId: clinic.id,
        clinicName: clinic.name,
        name: member?.name||p.name,
        familyId:member?.id||null,
        phone: p.phone,
        requestedDate: p.date,
        requestedTime: p.time,
        source: p.source || "site",
        ...assignment,
        consentAt: new Date(),
        recallConsentAt: p.recall ? new Date() : null,
      });
      // The booking consent covers service messages about this visit: reminders switch on automatically.
      try {
        const { enableServiceReminders } = await import("./notifications");
        await enableServiceReminders(res.locals.userId);
      } catch {
        console.warn("[Notifications] auto_enable_failed");
      }
      res.status(201).json({ id: p.requestId, status: "requested" });
    })
  );
  // Takes back the consent to be invited again, for every visit of this account to that clinic.
  app.delete(
    "/api/booking/appointments/:id/recall",
    requireSameOrigin,
    authenticated,
    guard(async (req, res) => {
      const d = await db();
      const [visit] = await d
        .select({ clinicId: appointmentRequests.clinicId })
        .from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, req.params.id), eq(appointmentRequests.userId, res.locals.userId)))
        .limit(1);
      if (!visit) {
        res.status(404).json({ error: "Запись не найдена." });
        return;
      }
      await d
        .update(appointmentRequests)
        .set({ recallConsentAt: null })
        .where(and(eq(appointmentRequests.userId, res.locals.userId), eq(appointmentRequests.clinicId, visit.clinicId)));
      res.json({ ok: true });
    })
  );
  app.post(
    "/api/booking/appointments/:id/cancel",
    requireSameOrigin,
    authenticated,
    guard(async (req, res) => {
      const d = await db();
      const [before] = await d
        .select()
        .from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, req.params.id), eq(appointmentRequests.userId, res.locals.userId)))
        .limit(1);
      const result = await d
        .update(appointmentRequests)
        .set({ status: "cancelled", slotKey: null })
        .where(
          and(
            eq(appointmentRequests.id, req.params.id),
            eq(appointmentRequests.userId, res.locals.userId),
            inArray(appointmentRequests.status, ["requested", "confirmed"])
          )
        );
      const updated = (result[0] as { affectedRows: number }).affectedRows === 1;
      // The freed time goes to the first patient waiting for it.
      if (updated && before) (await import("./waitlistOffers")).slotFreed(before);
      res.json({ updated });
    })
  );
  app.get("/api/subscriptions/plans", (_req, res) =>
    res.json({
      plans,
      checkoutEnabled: false,
      reason:
        "Онлайн-оплата ещё не подключена. Платная подписка не активируется.",
    })
  );
  app.post(
    "/api/subscriptions/requests",
    requireSameOrigin,
    authenticated,
    guard(async (req, res) => {
      const p = z
        .object({ plan: z.enum(["doctor", "clinic"]) })
        .strict()
        .safeParse(req.body);
      if (!p.success) {
        res.status(400).json({ error: "Выберите доступный тариф." });
        return;
      }
      const plan = plans.find(x => x.id === p.data.plan)!;
      await (
        await db()
      )
        .insert(subscriptionRequests)
        .values({
          id: randomUUID(),
          userId: res.locals.userId,
          plan: p.data.plan,
          amount: plan.amount,
        })
        .onDuplicateKeyUpdate({ set: { amount: plan.amount } });
      res.json({
        status: "awaiting_provider",
        charged: false,
        subscriptionActive: false,
      });
    })
  );
  app.post(
    "/api/subscriptions/checkout",
    requireSameOrigin,
    authenticated,
    (_req, res) =>
      res.status(503).json({
        code: "PAYMENTS_NOT_CONFIGURED",
        error: "Оплата пока не подключена. Деньги не списаны.",
      })
  );
}
export function registerAppointmentOwnerRoutes(
  app: Express,
  authorized: (r: Request) => boolean,
  sameOrigin: (r: Request, s: Response) => boolean
) {
  const owner = (req: Request, res: Response, next: NextFunction) => {
    if (!authorized(req)) {
      res.status(401).json({ error: "Войдите в панель владельца." });
      return;
    }
    next();
  };
  app.get(
    "/api/owner/booking",
    owner,
    guard(async (_req, res) => {
      const d = await db();
      res.json({
        clinics: await d.select().from(bookingClinics),
        appointments: await d
          .select()
          .from(appointmentRequests)
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(200),
        subscriptionRequests: await d
          .select()
          .from(subscriptionRequests)
          .orderBy(desc(subscriptionRequests.createdAt))
          .limit(200),
      });
    })
  );
  app.post(
    "/api/owner/booking/clinics",
    owner,
    guard(async (req, res) => {
      if (!sameOrigin(req, res)) return;
      const p = clinicInput.safeParse(req.body);
      if (!p.success) {
        res.status(400).json({
          error:
            "Заполните данные клиники и подтвердите договорённость о приёме заявок.",
        });
        return;
      }
      const id = randomUUID();
      await (await db()).insert(bookingClinics).values({ id, ...p.data });
      res.status(201).json({ id });
    })
  );
  app.patch(
    "/api/owner/booking/clinics/:id",
    owner,
    guard(async (req, res) => {
      if (!sameOrigin(req, res)) return;
      const p = z.object({ active: z.boolean() }).strict().safeParse(req.body);
      if (!p.success) {
        res.status(400).json({ error: "Неверный статус." });
        return;
      }
      await (await db())
        .update(bookingClinics)
        .set(p.data)
        .where(eq(bookingClinics.id, req.params.id));
      res.json({ ok: true });
    })
  );
  app.patch(
    "/api/owner/booking/appointments/:id",
    owner,
    guard(async (req, res) => {
      if (!sameOrigin(req, res)) return;
      const p = transitionInput.safeParse(req.body);
      if (!p.success) {
        res.status(400).json({ error: "Неверный статус." });
        return;
      }
      const d = await db(),
        [initial] = await d
          .select()
          .from(appointmentRequests)
          .where(eq(appointmentRequests.id, req.params.id))
          .limit(1);
      if (!initial) {
        res.status(404).json({ error: "Заявка не найдена." });
        return;
      }
      let freed: typeof initial | null = null;
      await d.transaction(async tx => {
      const configuration = await loadClinicSchedule(tx,initial.clinicId);
      const [a] = await tx.select().from(appointmentRequests).where(eq(appointmentRequests.id,initial.id)).limit(1).for('update');
      if(!a){res.status(404).json({error:'Заявка не найдена.'});return;}
      const status = p.data.status;
      if (
        (status === "completed" && a.status !== "confirmed") ||
        (status === "confirmed" && a.status !== "requested") ||
        (status === "cancelled" &&
          !["requested", "confirmed"].includes(a.status))
      ) {
        res
          .status(409)
          .json({ error: "Статус уже изменился. Обновите список." });
        return;
      }
      const date = p.data.date || a.requestedDate,
        time = p.data.time || a.requestedTime;
      if (
        status === "confirmed" &&
        (!validVisitDate(date) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
          +new Date(date + "T" + time + ":00+05:00") <= Date.now())
      ) {
        res
          .status(400)
          .json({ error: "Укажите согласованную будущую дату и время." });
        return;
      }
      const assignment = status === "confirmed" ? await scheduleAssignment(tx,a,date,time,configuration,p.data) : {};
      const result = await tx
        .update(appointmentRequests)
        .set({
          status,
          slotKey:
            status === "confirmed" ? `${a.clinicId}:${date}:${time}` : null,
          ...assignment,
          ...(status === "confirmed"
            ? { confirmedDate: date, confirmedTime: time }
            : {}),
        })
        .where(
          and(
            eq(appointmentRequests.id, a.id),
            eq(appointmentRequests.status, a.status)
          )
        );
      if ((result[0] as { affectedRows: number }).affectedRows !== 1) {
        res
          .status(409)
          .json({ error: "Статус уже изменился. Обновите список." });
        return;
      }
      await tx.insert(clinicDeskAudit).values({id:randomUUID(),clinicId:a.clinicId,actor:'owner',action:`appointment:${a.status}:${status}`,referenceId:a.id});
      if (status === "cancelled") freed = a;
      });
      if (freed) (await import("./waitlistOffers")).slotFreed(freed);
      if(!res.headersSent)res.json({ok:true});
    })
  );
}
