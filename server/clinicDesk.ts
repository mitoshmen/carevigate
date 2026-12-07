import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard, transitionInput, validVisitDate } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { bookingClinics, appointmentRequests, appointmentReschedules, appointmentAttendance, clinicSchedules, socialUsers, socialProfiles, clinicManagers, clinicDeskAudit } from "../drizzle/schema";
import { delaysFor } from "./runningLate";
import { loadClinicSchedule, scheduleAssignment, scheduleInput, attendanceCurrent, validateProviderTime } from "./clinicScheduling";

// Operational access is independent of the self-selected patient/doctor role.
// It never grants access to clinical plans, images, grants or medical documents.
import { verifiedClinicManager as membership } from "./clinicAccess";
import { registerClinicCrm } from "./clinicCrm";
const bookingFields = {
  id: appointmentRequests.id, name: appointmentRequests.name, phone: appointmentRequests.phone,
  status: appointmentRequests.status, requestedDate: appointmentRequests.requestedDate,
  requestedTime: appointmentRequests.requestedTime, confirmedDate: appointmentRequests.confirmedDate,
  confirmedTime: appointmentRequests.confirmedTime, createdAt: appointmentRequests.createdAt,
  providerKey: appointmentRequests.providerKey, serviceKey: appointmentRequests.serviceKey, durationMinutes: appointmentRequests.durationMinutes,
  attendanceStamp: appointmentAttendance.slotStamp,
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
    const rows=await d.select(bookingFields).from(appointmentRequests).leftJoin(appointmentAttendance,eq(appointmentRequests.id,appointmentAttendance.appointmentId))
      .where(eq(appointmentRequests.clinicId, r.params.clinicId)).orderBy(desc(appointmentRequests.createdAt)).limit(200);
    const late = await delaysFor(rows);
    s.json({ appointments: rows.map(({attendanceStamp,...a})=>({...a,attendanceConfirmed:attendanceCurrent(a,attendanceStamp),lateMinutes:late.get(a.id)?.minutes??null,lateReportedAt:late.get(a.id)?.reportedAt??null})),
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
      const configuration = await loadClinicSchedule(tx,r.params.clinicId);
      // Use the same appointment -> reschedule lock order as patient and doctor workflows.
      const [a] = await tx.select().from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, initial.appointmentId), eq(appointmentRequests.clinicId, r.params.clinicId))).limit(1).for("update");
      const [move] = await tx.select().from(appointmentReschedules).where(eq(appointmentReschedules.id, initial.id)).limit(1).for("update");
      if (!a || !move || move.status !== "pending" || a.status !== "confirmed") return { code: 409, error: "Запись или запрос уже изменились." };
      if (p.data.decision === "approved") {
        if (a.confirmedDate !== move.previousDate || a.confirmedTime !== move.previousTime || !validVisitDate(move.date) ||
          +new Date(move.date + "T" + move.time + ":00+05:00") <= Date.now()) return { code: 409, error: "Время изменилось или запрос устарел." };
        const assignment=await scheduleAssignment(tx,a,move.date,move.time,configuration);
        await tx.update(appointmentRequests).set({ confirmedDate: move.date, confirmedTime: move.time,
          slotKey: `${a.clinicId}:${move.date}:${move.time}`, ...assignment }).where(eq(appointmentRequests.id, a.id));
      }
      await tx.update(appointmentReschedules).set({ status: p.data.decision, pendingKey: null }).where(eq(appointmentReschedules.id, move.id));
      await tx.insert(clinicDeskAudit).values({ id: randomUUID(), clinicId: a.clinicId, actor: s.locals.userId,
        action: `reschedule:${p.data.decision}`, referenceId: move.id });
      return { code: 200, freed: p.data.decision === "approved" ? a : null };
    });
    if ("freed" in result && result.freed) (await import("./waitlistOffers")).slotFreed(result.freed);
    s.status(result.code).json(result.error ? { error: result.error } : { ok: true });
  }));
  app.patch("/api/clinic-desk/:clinicId/appointments/:id", requireSameOrigin, guard(async (r, s) => {
    const p = transitionInput.safeParse(r.body);
    if (!p.success) { s.status(400).json({ error: "Проверьте статус, дату и время." }); return; }
    const result = await (await db()).transaction(async tx => {
      if (!await membership(tx, s.locals.userId, r.params.clinicId, true))
        return { code: 403, error: "Доступ менеджера отозван или клиника отключена." };
      const configuration = await loadClinicSchedule(tx,r.params.clinicId);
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
      const assignment=status==='confirmed'?await scheduleAssignment(tx,a,date,time,configuration,p.data):{};
      await tx.update(appointmentRequests).set({ status,
        slotKey: status === "confirmed" ? `${a.clinicId}:${date}:${time}` : null,
        ...assignment,
        ...(status === "confirmed" ? { confirmedDate: date, confirmedTime: time } : {}),
      }).where(and(eq(appointmentRequests.id, a.id), eq(appointmentRequests.clinicId, r.params.clinicId)));
      await tx.insert(clinicDeskAudit).values({ id: randomUUID(), clinicId: a.clinicId,
        actor: s.locals.userId, action: `appointment:${a.status}:${status}`, referenceId: a.id });
      return { code: 200, freed: status === "cancelled" ? a : null };
    });
    if ("freed" in result && result.freed) (await import("./waitlistOffers")).slotFreed(result.freed);
    s.status(result.code).json(result.error ? { error: result.error } : { ok: true });
  }));
  registerScheduleRoutes(app,'/api/clinic-desk',false);
  registerClinicCrm(app,'/api/clinic-desk');
}

function registerScheduleRoutes(app:Express,prefix:string,isOwner:boolean,ownerMiddleware?:any){
  const access=ownerMiddleware||((_r:Request,_s:Response,n:NextFunction)=>n());
  app.get(prefix+'/:clinicId/schedule',access,guard(async(r,s)=>{
    const d=await db();
    if(!isOwner&&!await membership(d,s.locals.userId,r.params.clinicId)){s.status(403).json({error:'Нет доступа к этой клинике.'});return;}
    s.json({configuration:await loadClinicSchedule(d,r.params.clinicId,false)});
  }));
  app.put(prefix+'/:clinicId/schedule',access,requireSameOrigin,guard(async(r,s)=>{
    const p=scheduleInput.safeParse(r.body);
    if(!p.success){s.status(400).json({error:'Проверьте врачей, рабочие дни, часы, перерывы, длительность услуг (5–180 минут) и цены (целое число тенге, «до» не меньше «от»).'});return;}
    const result=await(await db()).transaction(async tx=>{
      if(!isOwner&&!await membership(tx,s.locals.userId,r.params.clinicId,true))return {code:403,error:'Доступ отозван.'};
      const[clinic]=await tx.select().from(bookingClinics).where(eq(bookingClinics.id,r.params.clinicId)).limit(1).for('update');
      if(!clinic||!clinic.active||!clinic.agreementConfirmed)return {code:409,error:'Нужна подключённая клиника.'};
      await loadClinicSchedule(tx,r.params.clinicId);
      const rows=await tx.select().from(appointmentRequests).where(and(eq(appointmentRequests.clinicId,r.params.clinicId),eq(appointmentRequests.status,'confirmed'))).for('update');
      for(const a of rows){
        if(!a.providerKey||!a.confirmedDate||!a.confirmedTime||+new Date(a.confirmedDate+'T'+a.confirmedTime+':00+05:00')<=Date.now())continue;
        if(!p.data.services.some(v=>v.id===a.serviceKey&&v.active))return {code:409,error:'Услуга используется в будущем визите. Сначала перенесите или отмените запись.'};
        validateProviderTime(p.data,a.providerKey,a.confirmedDate,a.confirmedTime,a.durationMinutes||30);
      }
      await tx.insert(clinicSchedules).values({clinicId:r.params.clinicId,configuration:p.data}).onDuplicateKeyUpdate({set:{configuration:p.data}});
      await tx.insert(clinicDeskAudit).values({id:randomUUID(),clinicId:r.params.clinicId,actor:isOwner?'owner':s.locals.userId,action:'schedule:updated',referenceId:r.params.clinicId});
      return {code:200};
    });
    s.status(result.code).json(result.error?{error:result.error}:{ok:true});
  }));
}

export function registerClinicDeskOwner(app: Express, authorized: (r: Request) => boolean, sameOrigin: (r: Request, s: Response) => boolean) {
  const owner = (r: Request, s: Response, n: NextFunction) => {
    s.set("Cache-Control", "no-store");
    if (!authorized(r)) { s.status(401).json({ error: "Войдите в панель владельца." }); return; } n();
  };
  registerScheduleRoutes(app,'/api/owner/clinic-desk',true,owner);
  registerClinicCrm(app,'/api/owner/clinic-desk',owner);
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
