import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { careFamily, medicationDoses, medicationReminders } from "../drizzle/schema";

/**
 * Medicine on a schedule: the patient (or a parent for a child) writes what
 * to take and at what times; at each time a reminder comes by the channels
 * they switched on, and the dose is ticked off in the app. The name stays
 * out of the notification unless the patient asks for it, since a lock
 * screen is seen by others. This is a reminder the patient sets, not a
 * prescription: the doctor's instructions come first.
 */
export const MAX_REMINDERS = 20;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
export const medicationInput = z
  .object({
    name: z.string().transform(clean).pipe(z.string().min(1).max(80)),
    dose: z.string().transform(clean).pipe(z.string().max(60)).optional(),
    times: z
      .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
      .min(1)
      .max(6)
      .transform(t => [...new Set(t)].sort()),
    startDate: date,
    endDate: date.nullable().optional(),
    familyId: z.string().uuid().nullable().optional(),
    showName: z.boolean().default(false),
  })
  .strict()
  .refine(p => !p.endDate || (p.endDate >= p.startDate && +new Date(p.endDate) - +new Date(p.startDate) <= 366 * 86400000), {
    message: "dates",
  });

export const almatyDay = (now: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
export const slotAt = (day: string, time: string) => +new Date(day + "T" + time + ":00+05:00");
export const timesOf = (r: { times: string }) => r.times.split(",").filter(t => /^\d{2}:\d{2}$/.test(t));
export const onDay = (r: { startDate: string; endDate: string | null; active: boolean }, day: string) =>
  r.active && r.startDate <= day && (!r.endDate || r.endDate >= day);

/** Doses whose time has come within the last half hour: one reminder each. */
export function dueDoses(r: { times: string; startDate: string; endDate: string | null; active: boolean }, now: number) {
  const day = almatyDay(now);
  if (!onDay(r, day)) return [];
  return timesOf(r).filter(t => now >= slotAt(day, t) && now < slotAt(day, t) + 30 * 60000).map(t => ({ day, time: t }));
}

export function medicationText(
  r: { name: string; dose: string | null; showName: boolean },
  who: string | null,
  language: "ru" | "kk" | "en" = "ru"
) {
  if (!r.showName)
    return language === "kk"
      ? "Кесте бойынша дәрі қабылдау уақыты келді. Қабылдағаныңызды белгілеу үшін Carevigate-ті ашыңыз."
      : language === "en"
        ? "Time for a dose on your schedule. Open Carevigate to tick it off."
        : "Пора принять лекарство по вашему расписанию. Откройте Carevigate, чтобы отметить приём.";
  const what = r.name + (r.dose ? " — " + r.dose : "") + (who ? " · " + who : "");
  return language === "kk" ? "Қабылдау уақыты: " + what : language === "en" ? "Time to take: " + what : "Время принять: " + what;
}

async function memberName(d: any, userId: string, familyId: string | null | undefined) {
  if (!familyId) return null;
  const [m] = await d
    .select({ name: careFamily.name })
    .from(careFamily)
    .where(and(eq(careFamily.id, familyId), eq(careFamily.userId, userId)))
    .limit(1);
  return m ? (m.name as string) : undefined;
}

export function registerMedicationRoutes(app: Express) {
  app.use("/api/meds", authenticated);
  app.get(
    "/api/meds",
    guard(async (_r, s) => {
      {
        const d = await db(),
          userId = s.locals.userId as string,
          now = Date.now(),
          day = almatyDay(now);
        const rows = await d
          .select({ r: medicationReminders, who: careFamily.name })
          .from(medicationReminders)
          .leftJoin(careFamily, eq(medicationReminders.familyId, careFamily.id))
          .where(eq(medicationReminders.userId, userId))
          .orderBy(desc(medicationReminders.createdAt))
          .limit(MAX_REMINDERS);
        const ids = rows.map(x => x.r.id);
        const taken = ids.length
          ? await d
              .select({ reminderId: medicationDoses.reminderId, time: medicationDoses.time })
              .from(medicationDoses)
              .where(and(inArray(medicationDoses.reminderId, ids), eq(medicationDoses.date, day)))
          : [];
        const today = rows
          .filter(x => onDay(x.r, day))
          .flatMap(x =>
            timesOf(x.r).map(t => ({
              id: x.r.id,
              time: t,
              name: x.r.name,
              dose: x.r.dose,
              who: x.who,
              taken: taken.some(k => k.reminderId === x.r.id && k.time === t),
              due: now >= slotAt(day, t),
            }))
          )
          .sort((a, b) => a.time.localeCompare(b.time));
        s.json({
          day,
          reminders: rows.map(x => ({ ...x.r, times: timesOf(x.r), who: x.who })),
          today,
        });
      }
    })
  );
  const save = (id?: string) =>
    guard(async (r, s) => {
      const p = medicationInput.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Проверьте название, время приёма (до 6 раз в день) и даты курса (до года)." });
        return;
      }
      const d = await db(),
        userId = s.locals.userId as string;
      const who = await memberName(d, userId, p.data.familyId);
      if (who === undefined) {
        s.status(404).json({ error: "Семейный профиль не найден." });
        return;
      }
      const values = {
        name: p.data.name,
        dose: p.data.dose || null,
        times: p.data.times.join(","),
        startDate: p.data.startDate,
        endDate: p.data.endDate || null,
        familyId: p.data.familyId || null,
        showName: p.data.showName,
      };
      if (id) {
        const result = await d
          .update(medicationReminders)
          .set(values)
          .where(and(eq(medicationReminders.id, id), eq(medicationReminders.userId, userId)));
        if ((result[0] as { affectedRows: number }).affectedRows !== 1) {
          s.status(404).json({ error: "Напоминание не найдено." });
          return;
        }
        s.json({ id });
        return;
      }
      const count = await d.select({ id: medicationReminders.id }).from(medicationReminders).where(eq(medicationReminders.userId, userId)).limit(MAX_REMINDERS);
      if (count.length >= MAX_REMINDERS) {
        s.status(409).json({ error: "Можно добавить до 20 лекарств. Удалите законченные курсы." });
        return;
      }
      const newId = randomUUID();
      await d.insert(medicationReminders).values({ id: newId, userId, ...values });
      s.status(201).json({ id: newId });
    });
  app.post("/api/meds", requireSameOrigin, save());
  app.put("/api/meds/:id", requireSameOrigin, (r, s) => save(String(r.params.id))(r, s));
  app.delete(
    "/api/meds/:id",
    requireSameOrigin,
    guard(async (r, s) => {
      await (await db())
        .delete(medicationReminders)
        .where(and(eq(medicationReminders.id, String(r.params.id)), eq(medicationReminders.userId, s.locals.userId)));
      s.json({ ok: true });
    })
  );
  // Tick a dose of today off (or undo it). Only today's own doses, at a time on the schedule.
  app.post(
    "/api/meds/:id/taken",
    requireSameOrigin,
    guard(async (r, s) => {
      const p = z.object({ time: z.string().regex(/^\d{2}:\d{2}$/), taken: z.boolean() }).strict().safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Неверное время приёма." });
        return;
      }
      const d = await db(),
        userId = s.locals.userId as string,
        day = almatyDay(Date.now());
      const [m] = await d
        .select()
        .from(medicationReminders)
        .where(and(eq(medicationReminders.id, String(r.params.id)), eq(medicationReminders.userId, userId)))
        .limit(1);
      if (!m || !onDay(m, day) || !timesOf(m).includes(p.data.time)) {
        s.status(404).json({ error: "Такого приёма сегодня нет." });
        return;
      }
      if (p.data.taken)
        await d
          .insert(medicationDoses)
          .values({ id: randomUUID(), reminderId: m.id, userId, date: day, time: p.data.time })
          .onDuplicateKeyUpdate({ set: { time: p.data.time } });
      else
        await d
          .delete(medicationDoses)
          .where(and(eq(medicationDoses.reminderId, m.id), eq(medicationDoses.date, day), eq(medicationDoses.time, p.data.time)));
      s.json({ ok: true, taken: p.data.taken });
    })
  );
}
