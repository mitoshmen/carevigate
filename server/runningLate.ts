import type { Express } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { appointmentDelays, appointmentRequests, clinicManagers, notificationSettings, socialProfiles } from "../drizzle/schema";
import { sendPush } from "./webPush";

/**
 * "I'm running late": on the day of a confirmed visit the patient tells the
 * clinic how late they will be. The note belongs to that exact time slot, so
 * after a reschedule it no longer shows.
 */
export const LATE_MINUTES = [5, 10, 15, 20, 30] as const;
const visitAt = (date: string, time: string) => +new Date(date + "T" + time + ":00+05:00");
export const slotOf = (a: { confirmedDate: string | null; confirmedTime: string | null }) =>
  a.confirmedDate && a.confirmedTime ? a.confirmedDate + "T" + a.confirmedTime : "";
/** From three hours before the visit until half an hour after it starts. */
export function lateWindowOpen(a: { status: string; confirmedDate: string | null; confirmedTime: string | null }, now = Date.now()) {
  if (a.status !== "confirmed" || !a.confirmedDate || !/^\d{2}:\d{2}$/.test(a.confirmedTime || "")) return false;
  const at = visitAt(a.confirmedDate, a.confirmedTime!);
  return now >= at - 3 * 3600000 && now <= at + 30 * 60000;
}
/** The current delay for each appointment, keyed by id; stale slots are left out. */
export async function delaysFor(appointments: { id: string; confirmedDate: string | null; confirmedTime: string | null }[]) {
  const ids = appointments.map(a => a.id);
  const out = new Map<string, { minutes: number; reportedAt: Date }>();
  if (!ids.length) return out;
  const rows = await (await db()).select().from(appointmentDelays).where(inArray(appointmentDelays.appointmentId, ids));
  for (const r of rows) {
    const a = appointments.find(x => x.id === r.appointmentId);
    if (a && slotOf(a) === r.slot) out.set(r.appointmentId, { minutes: r.minutes, reportedAt: r.reportedAt });
  }
  return out;
}
const TEXT = {
  ru: (name: string, m: number, t: string) => ({ title: "Пациент опаздывает", body: `${name} опоздает примерно на ${m} мин. Приём в ${t}.` }),
  kk: (name: string, m: number, t: string) => ({ title: "Пациент кешігеді", body: `${name} шамамен ${m} минутқа кешігеді. Қабылдау ${t}-да.` }),
  en: (name: string, m: number, t: string) => ({ title: "Patient running late", body: `${name} will be about ${m} min late. Visit at ${t}.` }),
};
/** Tells the clinic's managers who have notifications on this device. Best effort: the note is saved either way. */
async function tellClinic(a: typeof appointmentRequests.$inferSelect, minutes: number) {
  const d = await db();
  const managers = await d
    .select({ userId: clinicManagers.userId, push: notificationSettings.pushEnabled, language: socialProfiles.language })
    .from(clinicManagers)
    .innerJoin(notificationSettings, eq(notificationSettings.userId, clinicManagers.userId))
    .leftJoin(socialProfiles, eq(socialProfiles.userId, clinicManagers.userId))
    .where(and(eq(clinicManagers.clinicId, a.clinicId), eq(clinicManagers.active, true)))
    .limit(20);
  const origin = process.env.APP_PUBLIC_ORIGIN || "";
  if (!/^https:\/\//.test(origin)) return;
  for (const m of managers) {
    if (!m.push) continue;
    const l = m.language === "kk" || m.language === "en" ? m.language : "ru";
    const text = TEXT[l](a.name.slice(0, 60), minutes, a.confirmedTime || "");
    await sendPush(m.userId, { ...text, url: "/demo/#clinic-desk", tag: "late-" + a.id.slice(0, 8) }, 3600, new URL(origin).origin).catch(() => 0);
  }
}
export function registerRunningLate(app: Express) {
  app.post(
    "/api/booking/appointments/:id/late",
    requireSameOrigin,
    authenticated,
    guard(async (req, res) => {
      const p = z
        .object({ minutes: z.number().int().refine(n => (LATE_MINUTES as readonly number[]).includes(n)) })
        .strict()
        .safeParse(req.body);
      if (!p.success) {
        res.status(400).json({ error: "Выберите, на сколько минут опоздаете." });
        return;
      }
      const d = await db();
      const [a] = await d
        .select()
        .from(appointmentRequests)
        .where(and(eq(appointmentRequests.id, req.params.id), eq(appointmentRequests.userId, res.locals.userId)))
        .limit(1);
      if (!a) {
        res.status(404).json({ error: "Запись не найдена." });
        return;
      }
      if (!lateWindowOpen(a)) {
        res.status(409).json({ error: "Сообщить об опоздании можно в день визита, за 3 часа до приёма и до 30 минут после начала. Иначе позвоните в клинику." });
        return;
      }
      const slot = slotOf(a);
      const [old] = await d.select().from(appointmentDelays).where(eq(appointmentDelays.appointmentId, a.id)).limit(1);
      if (old && old.slot === slot && old.minutes === p.data.minutes) {
        res.json({ ok: true, minutes: old.minutes });
        return;
      }
      await d
        .insert(appointmentDelays)
        .values({ appointmentId: a.id, userId: res.locals.userId, slot, minutes: p.data.minutes })
        .onDuplicateKeyUpdate({ set: { slot, minutes: p.data.minutes, reportedAt: new Date() } });
      void tellClinic(a, p.data.minutes).catch(() => {});
      res.json({ ok: true, minutes: p.data.minutes });
    })
  );
}
