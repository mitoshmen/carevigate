import { emailHtml, emailSubject } from "./emailTemplate";
import { verifiedStaff } from "./clinicalWorkflow";
import type { Express, Request, Response } from "express";
import { randomUUID, randomBytes, randomInt, createHash, timingSafeEqual } from "node:crypto";
import { and, eq, desc, inArray, gt, gte, lte, lt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import {
  notificationSettings as settings,
  notificationEvents as events,
  socialIdentities,
  socialProfiles,
  appointmentRequests,
  clinicalPlans,
  clinicalMessages,
  clinicalGrants,
  hospitalQueue,
  hospitalProfiles,
  bookingClinics,
  careWaitlist,
  clinicReviews,
  medicationReminders,
  medicationDoses,
  careFamily,
  familyDocuments,
  appointmentReschedules,
} from "../drizzle/schema";
import { nextDoseSoon, documentReminderText } from "./familyDocuments";
import { dueDoses, onDay, timesOf, slotAt, medicationText } from "./medications";
import {
  TELEGRAM_TOKEN_RE,
  currentTelegramToken,
  refreshTelegramToken,
  telegramTokenVersion,
} from "./telegramSettings";
import { refreshResendKey, resendApiKey, resendFrom } from "./resendSettings";
import {
  loadPushKeys,
  pushReady,
  pushPublicKey,
  pushDeviceCount,
  savePushSubscription,
  removePushSubscription,
  sendPush,
  validSubscription,
} from "./webPush";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const notificationConfigured = () => ({
  telegram: TELEGRAM_TOKEN_RE.test(currentTelegramToken()),
  email: Boolean(resendApiKey() && resendFrom()),
  push: pushReady(),
});
type Channel = "email" | "telegram" | "push";
const channelOn = (
  p: { emailEnabled: boolean; telegramEnabled: boolean; pushEnabled: boolean; telegramChatId: string | null },
  channel: Channel
) =>
  channel === "email"
    ? p.emailEnabled
    : channel === "push"
      ? p.pushEnabled
      : p.telegramEnabled && !!p.telegramChatId;
const safe = (fn: (r: Request, s: Response) => Promise<unknown>) => guard(fn);
/** An email the patient typed and confirmed with a code wins over the Google one. */
export async function verifiedEmail(userId: string) {
  const [own] = await (await db())
    .select({ email: settings.contactEmail })
    .from(settings)
    .where(eq(settings.userId, userId))
    .limit(1);
  if (own?.email) return own.email;
  const rows = await (
    await db()
  )
    .select({ email: socialIdentities.email })
    .from(socialIdentities)
    .where(
      and(
        eq(socialIdentities.userId, userId),
        eq(socialIdentities.emailVerified, true),
        inArray(socialIdentities.provider, ["google", "email"])
      )
    )
    .limit(1);
  return rows[0]?.email || null;
}
const message = (kind: string) =>
  ({
    hour: "Напоминание: до вашего визита осталось около часа.",
    day: "Напоминание: до вашего визита осталось около суток.",
    appointment:
      "Статус или время записи изменились. Проверьте актуальную запись в аккаунте.",
    plan: "В вашем аккаунте появился план от врача. Откройте Carevigate.",
    reply: "В обсуждении плана появилось новое сообщение.",
    test: "Это проверка уведомлений Carevigate.",
    queue: "Вас пригласили по электронному талону. Откройте Carevigate и проверьте актуальный статус и кабинет.",
    recall: "Пора на профилактический осмотр. Запишитесь в Carevigate.",
    review: "Оцените прошедший визит в Carevigate.",
    medication: "Пора принять лекарство по вашему расписанию.",
    document: "Скоро плановая прививка. Откройте документы семьи в Carevigate.",
    waitlist: "Освободилось время из вашего листа ожидания. Откройте Carevigate, чтобы принять предложение.",
    reschedule: "Клиника не смогла перенести вашу запись. Прежнее время остаётся в силе.",
  })[kind] || "В аккаунте есть обновления.";
export function appointmentSnapshot(a: {
  updatedAt: Date;
  status: string;
  confirmedDate: string | null;
  confirmedTime: string | null;
  requestedDate: string;
  requestedTime: string;
}) {
  return [
    a.updatedAt.toISOString(),
    a.status,
    a.confirmedDate || a.requestedDate,
    a.confirmedTime || a.requestedTime,
  ].join("|");
}
export type NoticeLanguage = "ru" | "kk" | "en";
export function bookingNotificationText(
  kind: string,
  a: {
    status: string;
    confirmedDate: string | null;
    confirmedTime: string | null;
    requestedDate: string;
    requestedTime: string;
  },
  language: NoticeLanguage = "ru"
) {
  const date = a.confirmedDate || a.requestedDate,
    time = a.confirmedTime || a.requestedTime;
  if (language === "kk") {
    const kk = date.split("-").reverse().join(".") + ", сағат " + time + " (Алматы, UTC+5)";
    if (kind === "hour") return "Қабылдауға бір сағаттай қалды. Сіз " + kk + " жазылғансыз.";
    if (kind === "day") return "Қабылдауға бір тәулік қалды. Сіз " + kk + " жазылғансыз.";
    if (a.status === "requested") return "Жазылу өтінішіңіз қабылданды. Қалаған уақыт: " + kk + ". Бұл әлі расталған қабылдау емес — клиниканың растауын күтіңіз.";
    if (a.status === "confirmed" && a.confirmedDate && a.confirmedTime) return "Сіз қабылдауға жазылдыңыз: " + kk + ". Жазылу расталды. Қабылдауға бір сағат қалғанда еске саламыз.";
    if (a.status === "cancelled") return "Жазылуыңыз тоқтатылды. Бұл қабылдау туралы еске салғыштар енді жіберілмейді.";
    if (a.status === "completed") return "Қабылдау аяқталды деп белгіленді. Тарих пен материалдар Carevigate аккаунтында.";
    return "Жазылу мәртебесі жаңартылды. Күні мен уақытын аккаунттан тексеріңіз.";
  }
  const when =
      date.split("-").reverse().join(".") + " в " + time + " (Алматы, UTC+5)";
  if (kind === "hour")
    return "Напоминание за час: до приёма остался примерно час. Вы записаны на " + when + ".";
  if (kind === "day")
    return "Напоминание за сутки до приёма. Вы записаны на " + when + ".";
  if (a.status === "requested")
    return (
      "Ваша заявка на запись получена. Желаемое время: " +
      when +
      ". Это ещё не подтверждённый приём — дождитесь согласования с клиникой."
    );
  if (a.status === "confirmed" && a.confirmedDate && a.confirmedTime)
    return (
      "Вы записаны на приём: " +
      when +
      ". Запись подтверждена. За час до приёма пришлём напоминание."
    );
  if (a.status === "cancelled")
    return "Ваша запись отменена. Напоминания об этом приёме больше не отправляются.";
  if (a.status === "completed")
    return "Визит отмечен завершённым. История и материалы доступны в аккаунте Carevigate.";
  return "Статус записи обновлён. Уточните дату и время в аккаунте.";
}
export const RECALL_MONTHS = [0, 3, 6, 12] as const;
const almatyDate = (t: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(t));
/** The date a check-up invitation becomes due: the visit date plus N months (clamped to the month's last day). */
export function recallDueDate(visitDate: string, months: number) {
  const [y, m, d] = visitDate.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}
/** Send once, from the due date for 30 days, only during daytime in Almaty (10:00–19:59). */
export function recallDue(visitDate: string, months: number, now: number) {
  if (!months || !/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) return false;
  const due = recallDueDate(visitDate, months),
    today = almatyDate(now),
    hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Almaty",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date(now))
    );
  const late = (Date.parse(today) - Date.parse(due)) / 86400000;
  return late >= 0 && late <= 30 && hour >= 10 && hour < 20;
}
/** Email reminders are handed to Resend ahead of time so they arrive even while the server sleeps. */
export const SCHEDULE_AHEAD_MS = 71 * 3600000;
const SCHEDULE_MIN_MS = 5 * 60000;
export function canScheduleEmail(sendAt: number, now: number) {
  return sendAt - now > SCHEDULE_MIN_MS && sendAt - now <= SCHEDULE_AHEAD_MS;
}
/** First moment a recall invitation may go out: 10:00 Almaty on the due date. */
export function recallSendAt(visitDate: string, months: number) {
  return Date.parse(recallDueDate(visitDate, months) + "T10:00:00+05:00");
}
export function recallNotificationText(
  a: { confirmedDate: string | null; requestedDate: string },
  months: number,
  language: NoticeLanguage = "ru"
) {
  const date = (a.confirmedDate || a.requestedDate).split("-").reverse().join(".");
  if (language === "kk")
    return "Профилактикалық тексеруге уақыт келді. Соңғы қабылдаудан (" + date + ") бері " + months + " ай өтті. Стоматологтар тексеру мен тазалауды әр 6–12 ай сайын ұсынады. Ыңғайлы уақытты таңдаңыз — клиника жазылуды растайды.";
  return (
    "Пора на профилактический осмотр. С последнего визита (" +
    date +
    ") прошло " +
    months +
    " мес. Стоматологи советуют осмотр и чистку каждые 6–12 месяцев. Выберите удобное время — клиника подтвердит запись."
  );
}
/** A freed time offered from the waiting list: where, when, and by when to answer. */
export function waitlistOfferText(
  clinic: string,
  date: string,
  time: string,
  expiresAt: Date,
  language: NoticeLanguage = "ru"
) {
  const day = date.split("-").reverse().join("."),
    until = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit" }).format(expiresAt);
  if (language === "kk")
    return `«${clinic}» клиникасында уақыт босады: ${day}, ${time}. Сіз күту тізімінде бірінші тұрсыз. ${until} дейін қабылдаңыз — әйтпесе уақыт келесі адамға ұсынылады.`;
  if (language === "en")
    return `A time opened up at «${clinic}»: ${day} at ${time}. You are first on the waiting list. Accept by ${until} — after that it goes to the next person.`;
  return `В «${clinic}» освободилось время: ${day} в ${time}. Вы первый в листе ожидания. Примите предложение до ${until} — потом оно перейдёт следующему.`;
}
export function reviewRequestText(clinic: string, language: NoticeLanguage = "ru") {
  if (language === "kk") return `«${clinic}» клиникасындағы қабылдау қалай өтті? 1-ден 5-ке дейін бағалаңыз — 10 секунд қана, ал клиникаға жақсаруға көмектеседі.`;
  if (language === "en") return `How was your visit to «${clinic}»? Rate it from 1 to 5 — it takes ten seconds and helps the clinic improve.`;
  return `Как прошёл визит в «${clinic}»? Оцените от 1 до 5 — это займёт 10 секунд и поможет клинике стать лучше.`;
}
/** The clinic said no to a move: the visit stays at the time it had, and the patient may ask for another one. */
export function rescheduleDeclinedText(
  clinic: string,
  asked: { date: string; time: string },
  kept: { date: string; time: string },
  language: NoticeLanguage = "ru"
) {
  const day = (x: string) => x.split("-").reverse().join(".");
  if (language === "kk")
    return `«${clinic}» клиникасы жазылуды ${day(asked.date)}, ${asked.time} уақытына ауыстыра алмады. Қабылдау бұрынғы уақытта қалады: ${day(kept.date)}, сағат ${kept.time} (Алматы, UTC+5). Басқа уақыт керек болса, Carevigate-те жаңа сұрау жіберіңіз.`;
  if (language === "en")
    return `«${clinic}» could not move your visit to ${day(asked.date)} at ${asked.time}. Your visit stays at the original time: ${day(kept.date)} at ${kept.time} (Almaty, UTC+5). If you need another time, send a new request in Carevigate.`;
  return `Клиника «${clinic}» не смогла перенести запись на ${day(asked.date)} в ${asked.time}. Приём остаётся в прежнее время: ${day(kept.date)} в ${kept.time} (Алматы, UTC+5). Если нужно другое время, отправьте новый запрос в Carevigate.`;
}
export async function notifyRescheduleDeclined(userId: string, rescheduleId: string) {
  await enqueue(userId, "reschedule", rescheduleId, null, "reschedule:" + rescheduleId);
}
export async function notifyWaitlistOffer(userId: string, entryId: string, stamp: string) {
  await enqueue(userId, "waitlist", entryId, stamp, "waitlist:" + entryId + ":" + stamp);
}
async function latestCompletedVisit(
  d: Awaited<ReturnType<typeof db>>,
  userId: string
) {
  const rows = await d
    .select()
    .from(appointmentRequests)
    .where(eq(appointmentRequests.userId, userId))
    .orderBy(desc(appointmentRequests.updatedAt))
    .limit(200);
  const dateOf = (a: (typeof rows)[number]) => a.confirmedDate || a.requestedDate;
  const completed = rows
    .filter(a => a.status === "completed")
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)))[0];
  if (!completed) return null;
  // A newer booking (requested, confirmed or completed) means the patient already came back.
  const newer = rows.some(
    a => a.id !== completed.id && a.status !== "cancelled" && dateOf(a) > dateOf(completed)
  );
  return newer ? null : completed;
}
/** The owner may run login and reminders through one bot; then a Telegram sign-in already gives a private chat. */
export const sameTelegramBot = () =>
  !!process.env.TELEGRAM_BOT_TOKEN &&
  process.env.TELEGRAM_BOT_TOKEN === currentTelegramToken();
async function noticeLanguage(userId: string): Promise<NoticeLanguage> {
  const [p] = await (await db())
    .select({ language: socialProfiles.language })
    .from(socialProfiles)
    .where(eq(socialProfiles.userId, userId))
    .limit(1);
  return p?.language === "kk" || p?.language === "en" ? p.language : "ru";
}
/**
 * Booking consent covers service messages about that booking (confirmation, hour/day reminders).
 * Turns on every channel the patient already has, unless they switched all channels off themselves.
 */
export async function enableServiceReminders(userId: string, now = Date.now()) {
  const cfg = notificationConfigured(),
    d = await db(),
    [old] = await d.select().from(settings).where(eq(settings.userId, userId)).limit(1);
  if (old?.optedOut) return old;
  let chatId = old?.telegramChatId || null;
  if (!chatId && cfg.telegram && sameTelegramBot()) {
    const [identity] = await d
      .select({ sub: socialIdentities.providerSubject })
      .from(socialIdentities)
      .where(and(eq(socialIdentities.userId, userId), eq(socialIdentities.provider, "telegram")))
      .limit(1);
    if (identity && /^\d{1,20}$/.test(identity.sub)) chatId = identity.sub;
  }
  const email = cfg.email ? await verifiedEmail(userId) : null;
  const values = {
    telegramChatId: chatId,
    telegramEnabled: !!(old?.telegramEnabled || (cfg.telegram && chatId)),
    emailEnabled: !!(old?.emailEnabled || email),
    hourBefore: old ? old.hourBefore : true,
    dayBefore: old ? old.dayBefore : true,
    consentedAt: old?.consentedAt && +old.consentedAt < now ? old.consentedAt : new Date(now - 5000),
  };
  await d
    .insert(settings)
    .values({ userId, ...values })
    .onDuplicateKeyUpdate({ set: values });
  return values;
}
let lastRecallScan = 0;
let botName = "",
  botUntil = 0,
  telegramOffset = 0,
  tokenVersion = -1,
  workerRunning = false;
/**
 * The link from the server to Telegram drops now and then (ECONNRESET, timeouts). One drop
 * used to mark a reminder as failed for good, so a patient missed it. Retry a dropped
 * connection twice; an answer from Telegram itself (even an error) is not retried.
 */
export async function telegramFetch(url: string, body: string, waits = [1500, 4000], send: typeof fetch = fetch) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(10000),
      });
    } catch (e) {
      if (attempt >= waits.length) throw e;
      await new Promise(done => setTimeout(done, waits[attempt]));
    }
  }
}
async function telegram(method: string, data: Record<string, unknown>) {
  const token = currentTelegramToken();
  if (!notificationConfigured().telegram) throw Error("not_configured");
  if (tokenVersion !== telegramTokenVersion()) {
    tokenVersion = telegramTokenVersion();
    botUntil = 0;
    telegramOffset = 0;
  }
  const r = await telegramFetch("https://api.telegram.org/bot" + token + "/" + method, JSON.stringify(data));
  const value = await r.json();
  if (!r.ok || !value.ok)
    throw Error(
      "telegram_failed " +
        method +
        " " +
        String(value?.error_code ?? r.status) +
        " " +
        String(value?.description ?? "").replace(/[^\w .:,'()-]/g, "").slice(0, 160)
    );
  return value.result;
}
async function enqueue(
  userId: string,
  kind: typeof events.$inferInsert.kind,
  referenceId: string | null,
  snapshot: string | null,
  key: string,
  onlyChannel?: Channel,
  scheduledFor?: Date
) {
  const d = await db(),
    [p] = await d
      .select()
      .from(settings)
      .where(eq(settings.userId, userId))
      .limit(1);
  if (!p) return;
  const ready = notificationConfigured();
  for (const channel of ["email", "telegram", "push"] as const)
    if ((!onlyChannel || onlyChannel === channel) && ready[channel] && channelOn(p, channel)) {
      await d
        .insert(events)
        .values({
          id: randomUUID(),
          eventKey: key + ":" + channel,
          userId,
          kind,
          referenceId,
          snapshot,
          channel,
          scheduledFor: scheduledFor ?? null,
        })
        .onDuplicateKeyUpdate({ set: { eventKey: key + ":" + channel } });
    }
}
export async function notificationEventValid(
  event: typeof events.$inferSelect,
  now = Date.now()
) {
  const d = await db();
  if (event.kind === "test") return true;
  if (event.kind === "document") {
    const [doc] = await d
      .select({ nextDate: familyDocuments.nextDate })
      .from(familyDocuments)
      .where(and(eq(familyDocuments.id, event.referenceId!), eq(familyDocuments.userId, event.userId)))
      .limit(1);
    return !!doc && doc.nextDate === event.snapshot && nextDoseSoon(doc.nextDate, now);
  }
  if (event.kind === "reschedule") {
    const [row] = await d
      .select({ r: appointmentReschedules, a: appointmentRequests })
      .from(appointmentReschedules)
      .innerJoin(appointmentRequests, eq(appointmentReschedules.appointmentId, appointmentRequests.id))
      .where(and(eq(appointmentReschedules.id, event.referenceId!), eq(appointmentReschedules.userId, event.userId)))
      .limit(1);
    // Only while the answer still holds: declined, and the visit is still booked at its old time.
    return (
      !!row &&
      row.r.status === "declined" &&
      row.a.status === "confirmed" &&
      row.a.confirmedDate === row.r.previousDate &&
      row.a.confirmedTime === row.r.previousTime
    );
  }
  if (event.kind === "medication") {
    const [m] = await d
      .select()
      .from(medicationReminders)
      .where(and(eq(medicationReminders.id, event.referenceId!), eq(medicationReminders.userId, event.userId)))
      .limit(1);
    const [day, time] = String(event.snapshot).split("T");
    if (!m || !onDay(m, day) || !timesOf(m).includes(time)) return false;
    const at = slotAt(day, time);
    if (now < at || now > at + 60 * 60000) return false;
    const [taken] = await d
      .select({ id: medicationDoses.id })
      .from(medicationDoses)
      .where(and(eq(medicationDoses.reminderId, m.id), eq(medicationDoses.date, day), eq(medicationDoses.time, time)))
      .limit(1);
    return !taken;
  }
  if (event.kind === "review") {
    const [a] = await d
      .select({ status: appointmentRequests.status })
      .from(appointmentRequests)
      .where(and(eq(appointmentRequests.id, event.referenceId!), eq(appointmentRequests.userId, event.userId)))
      .limit(1);
    const [r] = await d.select({ id: clinicReviews.appointmentId }).from(clinicReviews).where(eq(clinicReviews.appointmentId, event.referenceId!)).limit(1);
    return a?.status === "completed" && !r;
  }
  if (event.kind === "waitlist") {
    const [w] = await d
      .select()
      .from(careWaitlist)
      .where(and(eq(careWaitlist.id, event.referenceId!), eq(careWaitlist.userId, event.userId)))
      .limit(1);
    return (
      !!w &&
      w.status === "offered" &&
      !!w.offerDate &&
      !!w.offerTime &&
      w.offerDate + "T" + w.offerTime === event.snapshot &&
      !!w.expiresAt &&
      +w.expiresAt > now
    );
  }
  if (event.kind === 'queue') {
    const [row] = await d.select({q:hospitalQueue,a:appointmentRequests,enabled:hospitalProfiles.queueEnabled,active:bookingClinics.active,agreement:bookingClinics.agreementConfirmed})
      .from(hospitalQueue).innerJoin(appointmentRequests,eq(hospitalQueue.appointmentId,appointmentRequests.id))
      .innerJoin(hospitalProfiles,eq(hospitalQueue.clinicId,hospitalProfiles.clinicId))
      .innerJoin(bookingClinics,eq(hospitalQueue.clinicId,bookingClinics.id))
      .where(and(eq(hospitalQueue.id,event.referenceId!),eq(hospitalQueue.userId,event.userId))).limit(1);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Almaty',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
    return !!row&&row.enabled&&row.active&&row.agreement&&row.q.status==='called'&&row.a.status==='confirmed'&&row.q.visitDate===today&&row.a.confirmedDate===row.q.visitDate&&row.a.confirmedTime===row.q.visitTime&&queueNotificationSnapshot(row.q)===event.snapshot;
  }
  if (event.kind === "recall") {
    const [p] = await d
      .select()
      .from(settings)
      .where(eq(settings.userId, event.userId))
      .limit(1);
    const months = Number(event.snapshot);
    if (!p || p.recallMonths !== months) return false;
    const a = await latestCompletedVisit(d, event.userId);
    return (
      !!a &&
      a.id === event.referenceId &&
      recallDue(a.confirmedDate || a.requestedDate, months, now)
    );
  }
  if (["hour", "day", "appointment"].includes(event.kind)) {
    const [a] = await d
      .select()
      .from(appointmentRequests)
      .where(
        and(
          eq(appointmentRequests.id, event.referenceId!),
          eq(appointmentRequests.userId, event.userId)
        )
      )
      .limit(1);
    if (!a) return false;
    if (event.kind === "appointment")
      return appointmentSnapshot(a) === event.snapshot;
    return (
      a.status === "confirmed" &&
      a.confirmedDate + "T" + a.confirmedTime === event.snapshot &&
      dueReminderMinutes(
        +new Date(event.snapshot + ":00+05:00"),
        now,
        event.kind === "hour",
        event.kind === "day"
      ).includes(event.kind === "hour" ? 60 : 1440)
    );
  }
  if (event.kind === "plan") {
    const [p] = await d
      .select()
      .from(clinicalPlans)
      .where(
        and(
          eq(clinicalPlans.id, event.referenceId!),
          eq(clinicalPlans.userId, event.userId),
          eq(clinicalPlans.status, "published")
        )
      )
      .limit(1);
    return !!p;
  }
  const [m] = await d
    .select()
    .from(clinicalMessages)
    .where(eq(clinicalMessages.id, event.referenceId!))
    .limit(1);
  if (!m) return false;
  const [p] = await d
    .select()
    .from(clinicalPlans)
    .where(eq(clinicalPlans.id, m.planId))
    .limit(1);
  if (!p || p.status !== "published") return false;
  const [g] = await d
    .select()
    .from(clinicalGrants)
    .where(
      and(
        eq(clinicalGrants.appointmentId, p.appointmentId),
        isNull(clinicalGrants.revokedAt)
      )
    )
    .limit(1);
  return (
    !!g &&
    (event.userId === p.userId ||
      (event.userId === p.authorId &&
        (await verifiedStaff(event.userId, p.clinicId, d))))
  );
}
export async function dispatchNotification(
  event: typeof events.$inferSelect,
  now = Date.now()
) {
  const d = await db();
  const claim = await d
    .update(events)
    .set({ state: "sending" })
    .where(and(eq(events.id, event.id), eq(events.state, "pending")));
  if ((claim[0] as any).affectedRows !== 1) return;
  try {
    const [p] = await d
      .select()
      .from(settings)
      .where(eq(settings.userId, event.userId))
      .limit(1);
    const ready = notificationConfigured();
    const at =
      event.channel === "email" && event.scheduledFor && +event.scheduledFor > now + 60000
        ? +event.scheduledFor
        : 0;
    now = at || now;
    if (
      !p ||
      !ready[event.channel] ||
      !(event.channel === "telegram" ? p.telegramEnabled : channelOn(p, event.channel)) ||
      !(await notificationEventValid(event, now))
    ) {
      await d
        .update(events)
        .set({ state: "skipped" })
        .where(eq(events.id, event.id));
      return;
    }
    const origin = process.env.APP_PUBLIC_ORIGIN || "",
      url = new URL("/demo/", origin);
    if (url.protocol !== "https:") throw Error("invalid_origin");
    url.hash = event.kind==='queue'?'hospitals':"clinical";
    if (event.kind === "recall") {
      url.pathname = "/booking";
      url.hash = "";
      // The booking form opens filled in from that visit: clinic, time and who it is for.
      if (event.referenceId) url.searchParams.set("rebook", event.referenceId);
    }
    if(event.kind==='queue')url.searchParams.set('view','queue');
    if (event.kind === "medication") {
      url.pathname = "/";
      url.hash = "";
      url.searchParams.set("meds", "today");
    }
    if (event.kind === "document") {
      url.pathname = "/";
      url.hash = "";
      if (event.referenceId) url.searchParams.set("docs", event.referenceId);
    }
    if (event.kind === "review") {
      url.pathname = "/visits";
      url.hash = "";
      if (event.referenceId) url.searchParams.set("review", event.referenceId);
    }
    if (event.kind === "reschedule") {
      url.pathname = "/visits";
      url.hash = "";
    }
    if (event.kind === "waitlist") {
      url.pathname = "/visits";
      url.hash = "";
      if (event.referenceId) url.searchParams.set("waitlist", event.referenceId);
    }
    const language = await noticeLanguage(event.userId);
    let notice = message(event.kind);
    if (["appointment", "hour", "day"].includes(event.kind)) {
      const [a] = await d
        .select()
        .from(appointmentRequests)
        .where(
          and(
            eq(appointmentRequests.id, event.referenceId!),
            eq(appointmentRequests.userId, event.userId)
          )
        )
        .limit(1);
      if (!a || !(await notificationEventValid(event, now))) {
        await d
          .update(events)
          .set({ state: "skipped" })
          .where(eq(events.id, event.id));
        return;
      }
      notice = bookingNotificationText(event.kind, a, language);
    }
    if (event.kind === "medication") {
      const [m] = await d
        .select({ m: medicationReminders, who: careFamily.name })
        .from(medicationReminders)
        .leftJoin(careFamily, eq(medicationReminders.familyId, careFamily.id))
        .where(eq(medicationReminders.id, event.referenceId!))
        .limit(1);
      if (!m || !(await notificationEventValid(event, now))) {
        await d.update(events).set({ state: "skipped" }).where(eq(events.id, event.id));
        return;
      }
      notice = medicationText(m.m, m.who, language);
    }
    if (event.kind === "document") {
      if (!(await notificationEventValid(event, now))) {
        await d.update(events).set({ state: "skipped" }).where(eq(events.id, event.id));
        return;
      }
      notice = documentReminderText(String(event.snapshot), language);
    }
    if (event.kind === "review") {
      const [a] = await d
        .select({ clinic: appointmentRequests.clinicName })
        .from(appointmentRequests)
        .where(eq(appointmentRequests.id, event.referenceId!))
        .limit(1);
      if (!a || !(await notificationEventValid(event, now))) {
        await d.update(events).set({ state: "skipped" }).where(eq(events.id, event.id));
        return;
      }
      notice = reviewRequestText(a.clinic, language);
    }
    if (event.kind === "waitlist") {
      const [w] = await d
        .select({ w: careWaitlist, clinic: bookingClinics.name })
        .from(careWaitlist)
        .innerJoin(bookingClinics, eq(careWaitlist.clinicId, bookingClinics.id))
        .where(eq(careWaitlist.id, event.referenceId!))
        .limit(1);
      if (!w || !(await notificationEventValid(event, now))) {
        await d.update(events).set({ state: "skipped" }).where(eq(events.id, event.id));
        return;
      }
      notice = waitlistOfferText(w.clinic, w.w.offerDate!, w.w.offerTime!, w.w.expiresAt!, language);
    }
    if (event.kind === "reschedule") {
      const [row] = await d
        .select({ r: appointmentReschedules, clinic: appointmentRequests.clinicName })
        .from(appointmentReschedules)
        .innerJoin(appointmentRequests, eq(appointmentReschedules.appointmentId, appointmentRequests.id))
        .where(eq(appointmentReschedules.id, event.referenceId!))
        .limit(1);
      if (!row || !(await notificationEventValid(event, now))) {
        await d.update(events).set({ state: "skipped" }).where(eq(events.id, event.id));
        return;
      }
      notice = rescheduleDeclinedText(
        row.clinic,
        { date: row.r.date, time: row.r.time },
        { date: row.r.previousDate, time: row.r.previousTime },
        language
      );
    }
    if (event.kind === "recall") {
      const a = await latestCompletedVisit(d, event.userId);
      if (!a) throw Error("recall_gone");
      notice = recallNotificationText(a, Number(event.snapshot), language);
    }
    const text =
      notice +
      "\n" +
      url.href +
      (language === "kk"
        ? "\nХабарламаларды басқару: Профиль → Жазылу бойынша байланыс\n"
        : "\nИзменения: войдите в аккаунт → Сервисы → История и связь с клиникой.\nУправление сообщениями: Профиль → Связь по записи\n") +
      new URL("/demo/#notifications", origin).href;
    if (event.channel === "push") {
      // A short card on the lock screen: the notice itself, tapping opens the account.
      const ttl = event.kind === "hour" ? 3600 : event.kind === "day" ? 6 * 3600 : event.kind === "queue" ? 1800 : event.kind === "waitlist" ? 7200 : event.kind === "medication" ? 1800 : 86400;
      const delivered = await sendPush(
        event.userId,
        {
          title: "Carevigate",
          body: notice.slice(0, 300),
          url: url.pathname + url.search + url.hash,
          tag: event.kind + (event.referenceId ? "-" + event.referenceId.slice(0, 8) : ""),
        },
        ttl,
        new URL(origin).origin
      );
      if (!delivered) throw Error("push_not_delivered");
    } else if (event.channel === "telegram") {
      if (!p.telegramChatId) throw Error("not_linked");
      await telegram("sendMessage", {
        chat_id: p.telegramChatId,
        text,
        disable_web_page_preview: true,
        protect_content: true,
      });
    } else {
      const email = await verifiedEmail(event.userId);
      if (!email) throw Error("not_verified");
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + resendApiKey(),
          "Content-Type": "application/json",
          "Idempotency-Key": event.id,
        },
        body: JSON.stringify({
          from: resendFrom(),
          to: [email],
          subject: emailSubject(event.kind, language),
          text,
          html: emailHtml({ notice, link: url, manage: new URL("/demo/#notifications", origin), origin: new URL(origin).origin, lang: language, kind: event.kind }),
          ...(at ? { scheduled_at: new Date(at).toISOString() } : {}),
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error("email_failed");
      if (at) {
        const sent = (await r.json().catch(() => ({}))) as { id?: unknown };
        await d
          .update(events)
          .set({
            state: "scheduled",
            providerId: typeof sent.id === "string" ? sent.id.slice(0, 100) : null,
          })
          .where(eq(events.id, event.id));
        return;
      }
    }
    await d
      .update(events)
      .set({ state: "sent", sentAt: new Date() })
      .where(eq(events.id, event.id));
  } catch {
    console.warn("[Notifications] delivery_failed");
    await d
      .update(events)
      .set({ state: "failed" })
      .where(eq(events.id, event.id));
  }
}
async function cancelResendEmail(id: string) {
  const r = await fetch(
    "https://api.resend.com/emails/" + encodeURIComponent(id) + "/cancel",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + resendApiKey() },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!r.ok) throw Error("email_cancel_failed " + r.status);
}
/** Marks scheduled emails sent once their time passes, and cancels those whose booking or settings changed. */
export async function reconcileScheduledEmails(now = Date.now()) {
  const d = await db();
  const rows = await d
    .select()
    .from(events)
    .where(eq(events.state, "scheduled"))
    .limit(200);
  for (const e of rows) {
    const at = e.scheduledFor ? +e.scheduledFor : 0;
    if (!at || at <= now) {
      await d
        .update(events)
        .set({ state: "sent", sentAt: e.scheduledFor ?? new Date(now) })
        .where(and(eq(events.id, e.id), eq(events.state, "scheduled")));
      continue;
    }
    const [p] = await d
      .select()
      .from(settings)
      .where(eq(settings.userId, e.userId))
      .limit(1);
    if (p?.emailEnabled && (await notificationEventValid(e, at))) continue;
    try {
      if (e.providerId) await cancelResendEmail(e.providerId);
      await d
        .update(events)
        .set({ state: "skipped" })
        .where(and(eq(events.id, e.id), eq(events.state, "scheduled")));
    } catch (err) {
      console.warn(
        "[Notifications] cancel_failed",
        err instanceof Error ? err.message : "unknown"
      );
    }
  }
}
/** The address changed or was removed: emails already queued at Resend must not go to the old one. */
async function dropScheduledEmails(userId: string) {
  if (!notificationConfigured().email) return;
  const d = await db();
  const rows = await d
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), eq(events.state, "scheduled")));
  for (const e of rows) {
    try {
      if (e.providerId) await cancelResendEmail(e.providerId);
      await d.update(events).set({ state: "skipped" }).where(and(eq(events.id, e.id), eq(events.state, "scheduled")));
    } catch {
      console.warn("[Notifications] cancel_failed");
    }
  }
}
/** A plain address: one @, a dotted domain, no spaces, quotes or brackets. */
export const validEmail = (e: string) =>
  e.length <= 254 && !e.includes("..") && /^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/.test(e);
export const emailCodeHash = (userId: string, email: string, code: string) =>
  hash("email-code:" + userId + ":" + email.toLowerCase() + ":" + code);
const CODE_COPY = {
  ru: { subject: "Carevigate · Код подтверждения почты", title: "Код подтверждения", body: "Введите этот код в Carevigate, чтобы получать напоминания о записи на эту почту. Код действует 15 минут.", ignore: "Если вы не запрашивали код, просто удалите это письмо." },
  kk: { subject: "Carevigate · Поштаны растау коды", title: "Растау коды", body: "Жазылу туралы еске салуларды осы поштаға алу үшін кодты Carevigate-ке енгізіңіз. Код 15 минут жарамды.", ignore: "Егер сіз код сұрамаған болсаңыз, бұл хатты өшіре салыңыз." },
  en: { subject: "Carevigate · Email confirmation code", title: "Confirmation code", body: "Enter this code in Carevigate to get booking reminders at this address. It is valid for 15 minutes.", ignore: "If you did not ask for a code, just delete this email." },
} as const;
const LOGIN_COPY = {
  ru: { subject: "Carevigate · Код для входа", title: "Код для входа", body: "Введите этот код в Carevigate, чтобы войти. Код действует 10 минут, никому его не сообщайте.", ignore: "Если вы не запрашивали код, просто удалите это письмо." },
  kk: { subject: "Carevigate · Кіру коды", title: "Кіру коды", body: "Кіру үшін кодты Carevigate-ке енгізіңіз. Код 10 минут жарамды, оны ешкімге айтпаңыз.", ignore: "Егер сіз код сұрамаған болсаңыз, бұл хатты өшіре салыңыз." },
  en: { subject: "Carevigate · Sign-in code", title: "Sign-in code", body: "Enter this code in Carevigate to sign in. It is valid for 10 minutes; do not share it with anyone.", ignore: "If you did not ask for a code, just delete this email." },
} as const;
export const loginCodeEmail = (code: string, lang: NoticeLanguage) => codeEmail(code, lang, LOGIN_COPY);
export function codeEmail(
  code: string,
  lang: NoticeLanguage,
  copy: Record<NoticeLanguage, { subject: string; title: string; body: string; ignore: string }> = CODE_COPY
) {
  const c = copy[lang] || copy.ru;
  return {
    subject: c.subject,
    text: `${c.title}: ${code}\n\n${c.body}\n\n${c.ignore}`,
    html: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body style="margin:0;padding:24px 12px;background:#eef3fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#13233d"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:18px;overflow:hidden"><tr><td style="background:#1d4ed8;padding:18px 24px;color:#fff;font-size:20px;font-weight:700">Carevigate</td></tr><tr><td style="padding:24px"><h1 style="margin:0 0 12px;font-size:20px">${c.title}</h1><p style="margin:0 0 18px;font-size:34px;font-weight:700;letter-spacing:8px">${code}</p><p style="margin:0 0 12px;font-size:15px;line-height:1.6">${c.body}</p><p style="margin:0;font-size:12px;color:#5b6b82">${c.ignore}</p></td></tr></table></td></tr></table></body></html>`,
  };
}
/** Called before an account is deleted, so no scheduled email reaches a deleted user. */
export async function cancelScheduledEmails(userId: string) {
  if (!notificationConfigured().email) return;
  const d = await db();
  const rows = await d
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), eq(events.state, "scheduled")));
  for (const e of rows) if (e.providerId) await cancelResendEmail(e.providerId);
}
async function readTelegramLinks() {
  if (!notificationConfigured().telegram) return;
  const updates = await telegram("getUpdates", {
    offset: telegramOffset,
    timeout: 0,
    allowed_updates: ["message"],
    limit: 100,
  });
  for (const u of updates) {
    telegramOffset = Math.max(telegramOffset, u.update_id + 1);
    const m = u.message;
    if (
      m?.chat?.type !== "private" ||
      m.from?.id !== m.chat.id ||
      typeof m.text !== "string"
    )
      continue;
    const match = /^\/start(?:@[A-Za-z0-9_]+)? ([A-Za-z0-9_-]{32})$/.exec(
      m.text
    );
    if (!match) continue;
    await (
      await db()
    )
      .update(settings)
      .set({
        telegramChatId: String(m.chat.id),
        telegramLinkHash: null,
        telegramLinkExpiresAt: null,
        telegramEnabled: true,
        optedOut: false,
      })
      .where(
        and(
          eq(settings.telegramLinkHash, hash(match[1])),
          gt(settings.telegramLinkExpiresAt, new Date())
        )
      );
  }
}
export function dueReminderMinutes(
  visit: number,
  now: number,
  hour: boolean,
  day: boolean
) {
  return [hour ? 60 : 0, day ? 1440 : 0].filter(
    n =>
      n &&
      visit > now &&
      now >= visit - n * 60000 &&
      now - (visit - n * 60000) < 10 * 60000
  );
}
async function generateEvents(now: number) {
  const d = await db(),
    since = new Date(now - 86400000);
  const prefs = await d.select().from(settings);
  const byUser = new Map(
    prefs
      .filter(p => p.emailEnabled || p.telegramEnabled || p.pushEnabled)
      .map(p => [p.userId, p])
  );
  if (!byUser.size) return;
  const users = [...byUser.keys()];
  const changed = await d
    .select()
    .from(appointmentRequests)
    .where(
      and(
        inArray(appointmentRequests.userId, users),
        gte(appointmentRequests.updatedAt, since)
      )
    )
    .orderBy(desc(appointmentRequests.updatedAt))
    .limit(1000);
  for (const a of changed) {
    const p = byUser.get(a.userId)!;
    if (+a.updatedAt >= +p.consentedAt) {
      const snapshot = appointmentSnapshot(a);
      await enqueue(
        a.userId,
        "appointment",
        a.id,
        snapshot,
        "a:" + a.id + ":" + snapshot
      );
    }
  }
  const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(now)),
    tomorrow = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(now + 86400000));
  const ahead = almatyDate(now + SCHEDULE_AHEAD_MS + 86400000);
  const visits = await d
    .select()
    .from(appointmentRequests)
    .where(
      and(
        inArray(appointmentRequests.userId, users),
        eq(appointmentRequests.status, "confirmed"),
        gte(appointmentRequests.confirmedDate, today),
        lte(appointmentRequests.confirmedDate, notificationConfigured().email ? ahead : tomorrow)
      )
    )
    .orderBy(
      appointmentRequests.confirmedDate,
      appointmentRequests.confirmedTime
    )
    .limit(1000);
  for (const a of visits) {
    const p = byUser.get(a.userId)!;
    if (!a.confirmedDate || !a.confirmedTime) continue;
    const snapshot = a.confirmedDate + "T" + a.confirmedTime,
      visit = +new Date(snapshot + ":00+05:00");
    if (p.emailEnabled && notificationConfigured().email)
      for (const n of [p.hourBefore ? 60 : 0, p.dayBefore ? 1440 : 0]) {
        const sendAt = visit - n * 60000;
        if (n && canScheduleEmail(sendAt, now) && +p.consentedAt <= sendAt)
          await enqueue(
            a.userId,
            n === 60 ? "hour" : "day",
            a.id,
            snapshot,
            "reminder:" + a.id + ":" + snapshot + ":" + n,
            "email",
            new Date(sendAt)
          );
      }
    for (const n of dueReminderMinutes(visit, now, p.hourBefore, p.dayBefore))
      if (+p.consentedAt <= visit - n * 60000)
        await enqueue(
          a.userId,
          n === 60 ? "hour" : "day",
          a.id,
          snapshot,
          "reminder:" + a.id + ":" + snapshot + ":" + n
        );
  }
  const scanRecall = now - lastRecallScan >= 15 * 60000;
  if (scanRecall) lastRecallScan = now;
  for (const p of scanRecall ? byUser.values() : []) {
    if (!p.recallMonths) continue;
    const a = await latestCompletedVisit(d, p.userId);
    if (!a) continue;
    const visitDate = a.confirmedDate || a.requestedDate;
    const sendAt = recallSendAt(visitDate, p.recallMonths);
    if (p.emailEnabled && notificationConfigured().email && canScheduleEmail(sendAt, now))
      await enqueue(
        p.userId,
        "recall",
        a.id,
        String(p.recallMonths),
        "recall:" + a.id + ":" + p.recallMonths,
        "email",
        new Date(sendAt)
      );
    if (!recallDue(visitDate, p.recallMonths, now)) continue;
    await enqueue(
      p.userId,
      "recall",
      a.id,
      String(p.recallMonths),
      "recall:" + a.id + ":" + p.recallMonths
    );
  }
  // Medicine on the patient's own schedule: one reminder per dose, within half an hour of its time.
  const meds = await d.select().from(medicationReminders).where(and(inArray(medicationReminders.userId, users), eq(medicationReminders.active, true))).limit(2000);
  for (const m of meds)
    for (const due of dueDoses(m, now))
      await enqueue(m.userId, "medication", m.id, due.day + "T" + due.time, "med:" + m.id + ":" + due.day + "T" + due.time);
  // The day after a finished visit, in daytime hours: one request to rate it.
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Almaty", hour: "2-digit", hourCycle: "h23" }).format(new Date(now)));
  if (scanRecall && hour >= 10 && hour < 20) {
    const done = await d
      .select({ id: appointmentRequests.id, userId: appointmentRequests.userId, updatedAt: appointmentRequests.updatedAt })
      .from(appointmentRequests)
      .where(
        and(
          inArray(appointmentRequests.userId, users),
          eq(appointmentRequests.status, "completed"),
          gte(appointmentRequests.updatedAt, new Date(now - 72 * 3600000)),
          lte(appointmentRequests.updatedAt, new Date(now - 20 * 3600000))
        )
      )
      .limit(500);
    const rated = done.length
      ? new Set((await d.select({ id: clinicReviews.appointmentId }).from(clinicReviews).where(inArray(clinicReviews.appointmentId, done.map(a => a.id)))).map(r => r.id))
      : new Set();
    for (const a of done) {
      const p = byUser.get(a.userId);
      if (p && !rated.has(a.id) && +a.updatedAt >= +p.consentedAt) await enqueue(a.userId, "review", a.id, null, "review:" + a.id);
    }
    // A planned vaccination from the family documents: one reminder in the three days before it.
    const soon = await d
      .select({ id: familyDocuments.id, userId: familyDocuments.userId, nextDate: familyDocuments.nextDate })
      .from(familyDocuments)
      .where(
        and(
          inArray(familyDocuments.userId, users),
          gte(familyDocuments.nextDate, today),
          lte(familyDocuments.nextDate, new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now + 3 * 86400000)))
        )
      )
      .limit(1000);
    for (const doc of soon)
      if (nextDoseSoon(doc.nextDate, now)) await enqueue(doc.userId, "document", doc.id, doc.nextDate, "doc:" + doc.id + ":" + doc.nextDate);
  }
  const called=await d.select().from(hospitalQueue).where(and(inArray(hospitalQueue.userId,users),eq(hospitalQueue.status,'called'),eq(hospitalQueue.visitDate,today),gte(hospitalQueue.updatedAt,since))).limit(1000);
  for(const q of called){const p=byUser.get(q.userId);if(p&&q.updatedAt>=p.consentedAt){const snapshot=queueNotificationSnapshot(q);await enqueue(q.userId,'queue',q.id,snapshot,'queue:'+q.id+':'+snapshot);}}
  const plans = await d
    .select()
    .from(clinicalPlans)
    .where(
      and(
        eq(clinicalPlans.status, "published"),
        gt(clinicalPlans.createdAt, since)
      )
    )
    .limit(1000);
  for (const p of plans) {
    const pref = byUser.get(p.userId);
    if (pref && p.createdAt > pref.consentedAt)
      await enqueue(p.userId, "plan", p.id, null, "plan:" + p.id);
  }
  const msgs = await d
    .select({ m: clinicalMessages, p: clinicalPlans })
    .from(clinicalMessages)
    .innerJoin(clinicalPlans, eq(clinicalMessages.planId, clinicalPlans.id))
    .where(gt(clinicalMessages.createdAt, since))
    .limit(1000);
  for (const { m, p } of msgs) {
    const to = m.authorRole === "doctor" ? p.userId : p.authorId,
      pref = to && byUser.get(to);
    if (to && pref && m.createdAt > pref.consentedAt)
      await enqueue(to, "reply", m.id, null, "reply:" + m.id + ":" + to);
  }
}
export function queueNotificationSnapshot(q: Pick<typeof hospitalQueue.$inferSelect,'updatedAt'|'status'|'visitDate'|'visitTime'|'destination'>){return hash(JSON.stringify([q.updatedAt.toISOString(),q.status,q.visitDate,q.visitTime,q.destination]));}
let lastLinkError = "", lastLinkErrorAt = 0;
export async function notificationTick(now = Date.now()) {
  if (workerRunning || !process.env.DATABASE_URL) return;
  await refreshTelegramToken(now);
  await refreshResendKey(now);
  await loadPushKeys();
  const cfg = notificationConfigured();
  if (!cfg.email && !cfg.telegram && !cfg.push) return;
  workerRunning = true;
  try {
    try {
      await readTelegramLinks();
      lastLinkError = "";
    } catch (e) {
      const detail =
        e instanceof Error
          ? e.message +
            " " +
            String((e as any).cause?.code ?? (e as any).cause?.name ?? "") +
            " " +
            String((e as any).cause?.message ?? "").slice(0, 120)
          : "unknown";
      // The same failure every 30 s floods the log; repeat it at most every 30 minutes.
      if (detail !== lastLinkError || now - lastLinkErrorAt > 30 * 60000) {
        console.warn("[Notifications] telegram_link_check_failed", detail);
        lastLinkError = detail;
        lastLinkErrorAt = now;
      }
    }
    await (await import("./waitlistOffers")).expireAutoOffers(now).catch(() => console.warn("[Waitlist] expire_failed"));
    await generateEvents(now);
    const d = await db();
    const pending = await d
      .select()
      .from(events)
      .where(eq(events.state, "pending"))
      .orderBy(events.createdAt)
      .limit(50);
    for (const e of pending) await dispatchNotification(e, now);
    if (cfg.email) await reconcileScheduledEmails(now);
    await d
      .update(events)
      .set({ state: "failed" })
      .where(
        and(
          eq(events.state, "sending"),
          lt(events.createdAt, new Date(Date.now() - 10 * 60000))
        )
      );
  } catch {
    console.warn("[Notifications] tick_failed");
  } finally {
    workerRunning = false;
  }
}
export function startNotificationWorker() {
  const timer = setInterval(() => void notificationTick(), 30000);
  timer.unref();
  void notificationTick();
  return () => clearInterval(timer);
}
export function registerNotificationRoutes(app: Express) {
  app.use("/api/notifications", authenticated);
  app.get(
    "/api/notifications",
    safe(async (_r, s) => {
      const d = await db(),
        [p] = await d
          .select()
          .from(settings)
          .where(eq(settings.userId, s.locals.userId))
          .limit(1);
      await loadPushKeys();
      s.json({
        configured: notificationConfigured(),
        verifiedEmail: await verifiedEmail(s.locals.userId),
        contactEmail: p?.contactEmail || null,
        pendingEmail: p?.pendingEmail && p.emailCodeExpiresAt && +p.emailCodeExpiresAt > Date.now() && p.emailCodeTries < 5 ? p.pendingEmail : null,
        pushKey: pushPublicKey(),
        pushDevices: await pushDeviceCount(s.locals.userId),
        preferences: {
          emailEnabled: p?.emailEnabled || false,
          telegramEnabled: p?.telegramEnabled || false,
          pushEnabled: p?.pushEnabled || false,
          hourBefore: p?.hourBefore ?? true,
          dayBefore: p?.dayBefore || false,
          recallMonths: p?.recallMonths || 0,
          telegramLinked: !!p?.telegramChatId,
        },
        events: (
          await d
            .select({
              id: events.id,
              kind: events.kind,
              state: events.state,
              channel: events.channel,
              createdAt: events.createdAt,
            })
            .from(events)
            .where(eq(events.userId, s.locals.userId))
            .orderBy(desc(events.createdAt))
            .limit(20)
        ).map(e => ({ ...e, text: message(e.kind) })),
      });
    })
  );
  // "Book again in N months" from a finished visit: only the check-up reminder changes.
  app.put(
    "/api/notifications/recall",
    requireSameOrigin,
    safe(async (r, s) => {
      const parsed = z
        .object({ months: z.union([z.literal(0), z.literal(3), z.literal(6), z.literal(12)]) })
        .strict()
        .safeParse(r.body);
      if (!parsed.success) {
        s.status(400).json({ error: "Выберите срок: 3, 6 или 12 месяцев." });
        return;
      }
      const d = await db(),
        [old] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1);
      if (parsed.data.months && !(old && (old.emailEnabled || old.telegramEnabled || old.pushEnabled))) {
        s.status(409).json({ error: "Чтобы мы напомнили, включите уведомления: на телефоне, в Telegram или по почте.", needChannel: true });
        return;
      }
      if (old) await d.update(settings).set({ recallMonths: parsed.data.months }).where(eq(settings.userId, s.locals.userId));
      s.json({ ok: true, months: parsed.data.months });
    })
  );
  app.put(
    "/api/notifications",
    requireSameOrigin,
    safe(async (r, s) => {
      const parsed = z
        .object({
          emailEnabled: z.boolean(),
          telegramEnabled: z.boolean(),
          pushEnabled: z.boolean().optional(),
          hourBefore: z.boolean(),
          dayBefore: z.boolean(),
          recallMonths: z
            .union([z.literal(0), z.literal(3), z.literal(6), z.literal(12)])
            .optional(),
          consent: z.literal(true),
        })
        .strict()
        .safeParse(r.body);
      if (!parsed.success) {
        s.status(400).json({ error: "Проверьте настройки и согласие." });
        return;
      }
      const p = parsed.data,
        cfg = notificationConfigured(),
        d = await db(),
        [old] = await d
          .select()
          .from(settings)
          .where(eq(settings.userId, s.locals.userId))
          .limit(1);
      if (
        (p.emailEnabled &&
          (!cfg.email || !(await verifiedEmail(s.locals.userId)))) ||
        (p.telegramEnabled && (!cfg.telegram || !old?.telegramChatId)) ||
        (p.pushEnabled && (!cfg.push || !(await pushDeviceCount(s.locals.userId))))
      ) {
        s.status(409).json({
          error:
            "Канал не подключён или не подтверждён. Настройки не включены.",
        });
        return;
      }
      const unchanged =
        old &&
        (
          [
            "emailEnabled",
            "telegramEnabled",
            "hourBefore",
            "dayBefore",
          ] as const
        ).every(key => old[key] === p[key]) &&
        (p.pushEnabled === undefined || old.pushEnabled === p.pushEnabled) &&
        (p.recallMonths === undefined || old.recallMonths === p.recallMonths);
      const pushEnabled = p.pushEnabled ?? old?.pushEnabled ?? false;
      const values = {
        emailEnabled: p.emailEnabled,
        telegramEnabled: p.telegramEnabled,
        pushEnabled,
        hourBefore: p.hourBefore,
        dayBefore: p.dayBefore,
        recallMonths: p.recallMonths ?? old?.recallMonths ?? 0,
        optedOut: !p.emailEnabled && !p.telegramEnabled && !pushEnabled,
        consentedAt: unchanged ? old.consentedAt : new Date(),
      };
      await d
        .insert(settings)
        .values({ userId: s.locals.userId, ...values })
        .onDuplicateKeyUpdate({ set: values });
      s.json({ ok: true });
    })
  );
  // Any address the patient owns: a 6-digit code proves it before anything is sent there.
  app.post(
    "/api/notifications/email/code",
    requireSameOrigin,
    safe(async (r, s) => {
      if (!notificationConfigured().email) {
        s.status(503).json({ error: "Почтовая отправка пока не подключена." });
        return;
      }
      const email = typeof r.body?.email === "string" ? r.body.email.trim() : "";
      if (!validEmail(email)) {
        s.status(400).json({ error: "Проверьте адрес почты." });
        return;
      }
      const d = await db(),
        now = Date.now(),
        [old] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1),
        last = old?.emailCodeSentAt ? +old.emailCodeSentAt : 0;
      if (now - last < 60000) {
        s.status(429).json({ error: "Код уже отправлен. Новый можно запросить через минуту." });
        return;
      }
      const sends = now - last < 86400000 ? old?.emailCodeSends || 0 : 0;
      if (sends >= 5) {
        s.status(429).json({ error: "Слишком много кодов за сутки. Попробуйте завтра." });
        return;
      }
      const code = String(randomInt(0, 1000000)).padStart(6, "0"),
        mail = codeEmail(code, await noticeLanguage(s.locals.userId));
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + resendApiKey(), "Content-Type": "application/json" },
        body: JSON.stringify({ from: resendFrom(), to: [email], ...mail }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (!sent?.ok) {
        s.status(502).json({ error: "Не удалось отправить письмо. Проверьте адрес и попробуйте позже." });
        return;
      }
      const values = {
        pendingEmail: email,
        emailCodeHash: emailCodeHash(s.locals.userId, email, code),
        emailCodeExpiresAt: new Date(now + 15 * 60000),
        emailCodeTries: 0,
        emailCodeSends: sends + 1,
        emailCodeSentAt: new Date(now),
      };
      if (old) await d.update(settings).set(values).where(eq(settings.userId, s.locals.userId));
      else await d.insert(settings).values({ userId: s.locals.userId, optedOut: true, ...values });
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/notifications/email/confirm",
    requireSameOrigin,
    safe(async (r, s) => {
      const code = typeof r.body?.code === "string" ? r.body.code.trim() : "";
      const d = await db(),
        [p] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1);
      if (!p?.pendingEmail || !p.emailCodeHash || !p.emailCodeExpiresAt || +p.emailCodeExpiresAt < Date.now() || p.emailCodeTries >= 5) {
        s.status(400).json({ error: "Код устарел. Запросите новый." });
        return;
      }
      await d.update(settings).set({ emailCodeTries: p.emailCodeTries + 1 }).where(eq(settings.userId, s.locals.userId));
      const want = Buffer.from(p.emailCodeHash, "hex"),
        got = Buffer.from(emailCodeHash(s.locals.userId, p.pendingEmail, /^\d{6}$/.test(code) ? code : "x"), "hex");
      if (want.length !== got.length || !timingSafeEqual(want, got)) {
        const left = 4 - p.emailCodeTries;
        s.status(400).json({ error: left > 0 ? `Неверный код. Осталось попыток: ${left}.` : "Неверный код. Запросите новый." });
        return;
      }
      if (p.contactEmail && p.contactEmail !== p.pendingEmail) await dropScheduledEmails(s.locals.userId);
      await d
        .update(settings)
        .set({ contactEmail: p.pendingEmail, pendingEmail: null, emailCodeHash: null, emailCodeExpiresAt: null, emailCodeTries: 0 })
        .where(eq(settings.userId, s.locals.userId));
      s.json({ ok: true, email: p.pendingEmail });
    })
  );
  app.delete(
    "/api/notifications/email",
    requireSameOrigin,
    safe(async (_r, s) => {
      const d = await db(),
        [p] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1);
      if (!p?.contactEmail) {
        s.json({ ok: true });
        return;
      }
      await dropScheduledEmails(s.locals.userId);
      await d.update(settings).set({ contactEmail: null }).where(eq(settings.userId, s.locals.userId));
      // Without a Google address there is nowhere left to send to.
      if (!(await verifiedEmail(s.locals.userId)))
        await d
          .update(settings)
          .set({ emailEnabled: false, optedOut: !p.telegramEnabled && !p.pushEnabled })
          .where(eq(settings.userId, s.locals.userId));
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/notifications/telegram/link",
    requireSameOrigin,
    safe(async (_r, s) => {
      if (!notificationConfigured().telegram) {
        s.status(503).json({
          error: "Бот уведомлений ещё не подключён владельцем.",
        });
        return;
      }
      try {
        if (Date.now() > botUntil || tokenVersion !== telegramTokenVersion()) {
          const me = await telegram("getMe", {});
          if (!/^[A-Za-z0-9_]{5,32}$/.test(me.username || ""))
            throw Error("bot");
          botName = me.username;
          botUntil = Date.now() + 600000;
        }
        const code = randomBytes(24).toString("base64url"),
          d = await db(),
          values = {
            telegramChatId: null,
            telegramEnabled: false,
            telegramLinkHash: hash(code),
            telegramLinkExpiresAt: new Date(Date.now() + 600000),
          };
        await d
          .insert(settings)
          .values({ userId: s.locals.userId, ...values })
          .onDuplicateKeyUpdate({ set: values });
        s.json({
          url: "https://t.me/" + botName + "?start=" + code,
          expiresIn: 600,
        });
      } catch {
        s.status(503).json({
          error: "Не удалось подключить бота. Проверьте конфигурацию отправки.",
        });
      }
    })
  );
  app.delete(
    "/api/notifications/telegram",
    requireSameOrigin,
    safe(async (_r, s) => {
      await (
        await db()
      )
        .update(settings)
        .set({
          telegramChatId: null,
          telegramEnabled: false,
          telegramLinkHash: null,
          telegramLinkExpiresAt: null,
        })
        .where(eq(settings.userId, s.locals.userId));
      s.json({ ok: true });
    })
  );
  /** This device asked the browser for notifications: remember it and switch the channel on. */
  app.post(
    "/api/notifications/push/subscribe",
    requireSameOrigin,
    safe(async (r, s) => {
      const body = z.object({ subscription: z.unknown() }).strict().safeParse(r.body);
      if (!body.success || !validSubscription(body.data.subscription)) {
        s.status(400).json({ error: "Браузер вернул неподдерживаемую подписку." });
        return;
      }
      if (!(await loadPushKeys())) {
        s.status(503).json({ error: "Уведомления в браузере временно недоступны." });
        return;
      }
      await savePushSubscription(s.locals.userId, body.data.subscription, String(r.get("user-agent") || ""));
      const d = await db(),
        [old] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1);
      const values = { pushEnabled: true, optedOut: false, consentedAt: old?.pushEnabled ? old.consentedAt : new Date() };
      await d
        .insert(settings)
        .values({ userId: s.locals.userId, hourBefore: true, dayBefore: true, ...values })
        .onDuplicateKeyUpdate({ set: values });
      s.json({ ok: true, devices: await pushDeviceCount(s.locals.userId) });
    })
  );
  /** Forget this device (or every device when no address is given). */
  app.delete(
    "/api/notifications/push",
    requireSameOrigin,
    safe(async (r, s) => {
      const endpoint = typeof r.body?.endpoint === "string" ? r.body.endpoint.slice(0, 1000) : undefined;
      await removePushSubscription(s.locals.userId, endpoint);
      const left = await pushDeviceCount(s.locals.userId);
      if (!left) {
        const d = await db(),
          [old] = await d.select().from(settings).where(eq(settings.userId, s.locals.userId)).limit(1);
        if (old)
          await d
            .update(settings)
            .set({ pushEnabled: false, optedOut: !old.emailEnabled && !old.telegramEnabled })
            .where(eq(settings.userId, s.locals.userId));
      }
      s.json({ ok: true, devices: left });
    })
  );
  app.post(
    "/api/notifications/test",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = z
        .object({
          channel: z.enum(["email", "telegram", "push"]),
          consent: z.literal(true),
        })
        .strict()
        .safeParse(r.body);
      if (!p.success) {
        s.status(400).json({ error: "Выберите канал." });
        return;
      }
      const [pref] = await (
        await db()
      )
        .select()
        .from(settings)
        .where(eq(settings.userId, s.locals.userId))
        .limit(1);
      if (
        !notificationConfigured()[p.data.channel] ||
        !pref ||
        !channelOn(pref, p.data.channel)
      ) {
        s.status(409).json({
          error: "Сначала подключите и включите этот канал.",
        });
        return;
      }
      await enqueue(
        s.locals.userId,
        "test",
        null,
        null,
        "test:" + s.locals.userId + ":" + Math.floor(Date.now() / 300000),
        p.data.channel
      );
      const key =
        "test:" +
        s.locals.userId +
        ":" +
        Math.floor(Date.now() / 300000) +
        ":" +
        p.data.channel;
      const [entry] = await (
        await db()
      )
        .select({ state: events.state })
        .from(events)
        .where(eq(events.eventKey, key))
        .limit(1);
      const queued = entry?.state === "pending" || entry?.state === "sending";
      s.json({
        queued,
        note: queued
          ? "Проверка поставлена в очередь; проверьте результат доставки в этом разделе."
          : "Проверка в этом 5-минутном интервале уже выполнялась. Результат показан ниже; для нового теста дождитесь следующего интервала.",
      });
    })
  );
}
