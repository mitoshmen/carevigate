import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard, transitionInput, validVisitDate } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { bookingClinics, appointmentRequests, appointmentReschedules, socialUsers, socialProfiles, clinicManagers, clinicDeskAudit } from "../drizzle/schema";

// Operational access is independent of the self-selected patient/doctor role.
// It never grants access to clinical plans, images, grants or medical documents.
async function membership(d: any, userId: string, clinicId: string, lock = false) {
  const q = d.select({ id: clinicManagers.id }).from(clinicManagers)
    .innerJoin(bookingClinics, eq(clinicManagers.clinicId, bookingClinics.id))
    .where(and(eq(clinicManagers.userId, userId), eq(clinicManagers.clinicId, clinicId),
      eq(clinicManagers.active, true), eq(bookingClinics.active, true), eq(bookingClinics.agreementConfirmed, true))).limit(1);
  return (await (lock ? q.for("update") : q))[0];
}
const bookingFields = {
  id: appointmentRequests.id, name: appointmentRequests.name, phone: appointmentRequests.phone,
  status: appointmentRequests.status, requestedDate: appointmentRequests.requestedDate,
  requestedTime: appointmentRequests.requestedTime, confirmedDate: appointmentRequests.confirmedDate,
  confirmedTime: appointmentRequests.confirmedTime, createdAt: appointmentRequests.createdAt,
};
export function registerClinicDesk(app: Express) {
  app.use("/api/clinic-desk", authenticated);
  app.get("/api/clinic-desk", guard(async (_r, s) => {
    const d = await db();
    s.json({ clinics: await d.select({ id: bookingClinics.id, name: bookingClinics.name })
      .from(clinicManagers).innerJoin(bookingClinics, eq(clinicManagers.clinicId, bookingClinics.id))
      .where(and(eq(clinicManagers.userId, s.locals.userId), eq(clinicManagers.active, true),
        eq(bookingClinics.active, true), eq(bookingClinics.agreementConfirmed, true))) });
  }));
  app.get("/api/clinic-desk/:clinicId/appointments", guard(async (r, s) => {
    const d = await db();
    if (!await membership(d, s.locals.userId, r.params.clinicId)) {
      s.status(403).json({ error: "Кабинет этой клиники недоступен." }); return;
    }
    s.json({ appointments: await d.select(bookingFields).from(appointmentRequests)
      .where(eq(appointmentRequests.clinicId, r.params.clinicId)).orderBy(desc(appointmentRequests.createdAt)).limit(200),
      reschedules: await d.select({ id: appointmentReschedules.id, name: appointmentRequests.name,
        date: appointmentReschedules.date, time: appointmentReschedules.time,
        previousDate: appointmentReschedules.previousDate, previousTime: appointmentReschedules.previousTime })
        .from(appointmentReschedules).innerJoin(appointmentRequests, eq(appointmentReschedules.appointmentId, appointmentRequests.id))
        .where(and(eq(appointmentRequests.clinicId, r.params.clinicId), eq(appointmentReschedules.clinicId, r.params.clinicId),
          eq(appointmentReschedules.status, "pending"), eq(appointmentRequests.status, "confirmed"))).limit(100) });
  }));
  app.post("/api/clinic-desk/:clinicId/reschedules/:id", requireSameOrigin, guard(async (r, s) => {
    const p = z.object({ decision: z.enum(["approved", "declined"]), availabilityConfirmed: z.literal(true) }).strict().safeParse(r.body);
    if (!p.success) { s.status(400).json({ error: "Подтвердите решение и согласование времени." }); return; }
    const result = await (await db()).transaction(async tx => {
      if (!await membership(tx, s.locals.userId, r.params.clinicId, true)) return { code: 403, error: "Кабинет этой клиники недоступен." };
      const [initial] = await tx.select().from(appointmentReschedules)
        .where(and(eq(appointmentReschedules.id, r.params.id), eq(appointmentReschedules.clinicId, r.params.clinicId))).limit(1);
      if (!initial) return { code: 404, error: "Запрос переноса не найден." };
      // Use the same appointment -> reschedule lock order as patient and doctor workflows.
      const [a] = await tx.select().from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, initial.appointmentId), eq(appointmentRequests.clinicId, r.params.clinicId))).limit(1).for("update");
      const [move] = await tx.select().from(appointmentReschedules).where(eq(appointmentReschedules.id, initial.id)).limit(1).for("update");
      if (!a || !move || move.status !== "pending" || a.status !== "confirmed") return { code: 409, error: "Запись или запрос уже изменились." };
      if (p.data.decision === "approved") {
        if (a.confirmedDate !== move.previousDate || a.confirmedTime !== move.previousTime || !validVisitDate(move.date) ||
          +new Date(move.date + "T" + move.time + ":00+05:00") <= Date.now()) return { code: 409, error: "Время изменилось или запрос устарел." };
        await tx.update(appointmentRequests).set({ confirmedDate: move.date, confirmedTime: move.time,
          slotKey: `${a.clinicId}:${move.date}:${move.time}` }).where(eq(appointmentRequests.id, a.id));
      }
      await tx.update(appointmentReschedules).set({ status: p.data.decision, pendingKey: null }).where(eq(appointmentReschedules.id, move.id));
      await tx.insert(clinicDeskAudit).values({ id: randomUUID(), clinicId: a.clinicId, actor: s.locals.userId,
        action: `reschedule:${p.data.decision}`, referenceId: move.id });
      return { code: 200 };
    });
    s.status(result.code).json(result.error ? { error: result.error } : { ok: true });
  }));
  app.patch("/api/clinic-desk/:clinicId/appointments/:id", requireSameOrigin, guard(async (r, s) => {
    const p = transitionInput.safeParse(r.body);
    if (!p.success) { s.status(400).json({ error: "Проверьте статус, дату и время." }); return; }
    const result = await (await db()).transaction(async tx => {
      if (!await membership(tx, s.locals.userId, r.params.clinicId, true))
        return { code: 403, error: "Доступ менеджера отозван или клиника отключена." };
      const [a] = await tx.select().from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, r.params.id), eq(appointmentRequests.clinicId, r.params.clinicId))).limit(1).for("update");
      if (!a) return { code: 404, error: "Запись не найдена в этой клинике." };
      const status = p.data.status, date = p.data.date || a.requestedDate, time = p.data.time || a.requestedTime;
      if ((status === "confirmed" && a.status !== "requested") ||
        (status === "completed" && a.status !== "confirmed") ||
        (status === "cancelled" && !["requested", "confirmed"].includes(a.status)))
        return { code: 409, error: "Статус уже изменился. Обновите список." };
      if (status === "confirmed" && (!validVisitDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        +new Date(date + "T" + time + ":00+05:00") <= Date.now()))
        return { code: 400, error: "Укажите согласованную будущую дату и время." };
      await tx.update(appointmentRequests).set({ status,
        slotKey: status === "confirmed" ? `${a.clinicId}:${date}:${time}` : null,
        ...(status === "confirmed" ? { confirmedDate: date, confirmedTime: time } : {}),
      }).where(and(eq(appointmentRequests.id, a.id), eq(appointmentRequests.clinicId, r.params.clinicId)));
      await tx.insert(clinicDeskAudit).values({ id: randomUUID(), clinicId: a.clinicId,
        actor: s.locals.userId, action: `appointment:${a.status}:${status}`, referenceId: a.id });
      return { code: 200 };
    });
    s.status(result.code).json(result.error ? { error: result.error } : { ok: true });
  }));
}

export function registerClinicDeskOwner(app: Express, authorized: (r: Request) => boolean, sameOrigin: (r: Request, s: Response) => boolean) {
  const owner = (r: Request, s: Response, n: NextFunction) => {
    s.set("Cache-Control", "no-store");
    if (!authorized(r)) { s.status(401).json({ error: "Войдите в панель владельца." }); return; } n();
  };
  app.get("/api/owner/clinic-desk", owner, guard(async (_r, s) => {
    const d = await db();
    s.json({ clinics: await d.select({ id: bookingClinics.id, name: bookingClinics.name }).from(bookingClinics)
      .where(and(eq(bookingClinics.active, true), eq(bookingClinics.agreementConfirmed, true))),
      managers: await d.select({ id: clinicManagers.id, userId: clinicManagers.userId, clinicId: clinicManagers.clinicId,
        active: clinicManagers.active, name: socialProfiles.name, clinicName: bookingClinics.name })
        .from(clinicManagers).innerJoin(bookingClinics, eq(clinicManagers.clinicId, bookingClinics.id))
        .leftJoin(socialProfiles, eq(clinicManagers.userId, socialProfiles.userId)).limit(200),
      audit: await d.select().from(clinicDeskAudit).orderBy(desc(clinicDeskAudit.createdAt)).limit(50) });
  }));
  app.put("/api/owner/clinic-desk", owner, guard(async (r, s) => {
    if (!sameOrigin(r, s)) return;
    const p = z.object({ userId: z.string().uuid(), clinicId: z.string().uuid(), active: z.boolean(),
      reason: z.string().trim().min(3).max(300), authorityChecked: z.literal(true) }).strict().safeParse(r.body);
    if (!p.success) { s.status(400).json({ error: "Выберите аккаунт, клинику и подтвердите полномочия." }); return; }
    const result = await (await db()).transaction(async tx => {
      const [user] = await tx.select({ id: socialUsers.id }).from(socialUsers).where(eq(socialUsers.id, p.data.userId)).limit(1);
      const [clinic] = await tx.select().from(bookingClinics).where(eq(bookingClinics.id, p.data.clinicId)).limit(1);
      if (!user || !clinic || (p.data.active && (!clinic.active || !clinic.agreementConfirmed))) return false;
      await tx.insert(clinicManagers).values({ id: randomUUID(), userId: p.data.userId, clinicId: p.data.clinicId, active: p.data.active })
        .onDuplicateKeyUpdate({ set: { active: p.data.active } });
      await tx.insert(clinicDeskAudit).values({ id: randomUUID(), clinicId: p.data.clinicId, actor: "owner",
        action: p.data.active ? "manager:granted" : "manager:revoked", referenceId: p.data.userId, reason: p.data.reason });
      return true;
    });
    s.status(result ? 200 : 409).json(result ? { ok: true } : { error: "Нужны существующий аккаунт и подключённая клиника." });
  }));
}
