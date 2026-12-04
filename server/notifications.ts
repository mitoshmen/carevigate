import { verifiedStaff } from "./clinicalWorkflow";
import type { Express, Request, Response } from "express";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { and, eq, desc, inArray, gt, gte, lte, lt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import {
  notificationSettings as settings,
  notificationEvents as events,
  socialIdentities,
  appointmentRequests,
  clinicalPlans,
  clinicalMessages,
  clinicalGrants,
  hospitalQueue,
  hospitalProfiles,
  bookingClinics,
} from "../drizzle/schema";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const notificationConfigured = () => ({
  telegram: /^\d{5,20}:[A-Za-z0-9_-]{20,}$/.test(
    process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN || ""
  ),
  email: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM),
});
const safe = (fn: (r: Request, s: Response) => Promise<unknown>) => guard(fn);
export async function verifiedEmail(userId: string) {
  const rows = await (
    await db()
  )
    .select({ email: socialIdentities.email })
    .from(socialIdentities)
    .where(
      and(
        eq(socialIdentities.userId, userId),
        eq(socialIdentities.emailVerified, true),
        eq(socialIdentities.provider, "google")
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
export function bookingNotificationText(
  kind: string,
  a: {
    status: string;
    confirmedDate: string | null;
    confirmedTime: string | null;
    requestedDate: string;
    requestedTime: string;
  }
) {
  const date = a.confirmedDate || a.requestedDate,
    time = a.confirmedTime || a.requestedTime,
    when =
      date.split("-").reverse().join(".") + " в " + time + " (Алматы, UTC+5)";
  if (kind === "hour")
    return "Напоминание за час до приёма. Вы записаны на " + when + ".";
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
      ". Запись подтверждена. Если время менялось, используйте эту актуальную дату."
    );
  if (a.status === "cancelled")
    return "Ваша запись отменена. Напоминания об этом приёме больше не отправляются.";
  if (a.status === "completed")
    return "Визит отмечен завершённым. История и материалы доступны в аккаунте Carevigate.";
  return "Статус записи обновлён. Уточните дату и время в аккаунте.";
}
let botName = "",
  botUntil = 0,
  telegramOffset = 0,
  workerRunning = false;
async function telegram(method: string, data: Record<string, unknown>) {
  const token = process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN;
  if (!notificationConfigured().telegram) throw Error("not_configured");
  const r = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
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
  onlyChannel?: "email" | "telegram"
) {
  const d = await db(),
    [p] = await d
      .select()
      .from(settings)
      .where(eq(settings.userId, userId))
      .limit(1);
  if (!p) return;
  const ready = notificationConfigured();
  for (const channel of ["email", "telegram"] as const)
    if (
      (!onlyChannel || onlyChannel === channel) &&
      ready[channel] &&
      (channel === "email"
        ? p.emailEnabled
        : p.telegramEnabled && p.telegramChatId)
    ) {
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
  if (event.kind === 'queue') {
    const [row] = await d.select({q:hospitalQueue,a:appointmentRequests,enabled:hospitalProfiles.queueEnabled,active:bookingClinics.active,agreement:bookingClinics.agreementConfirmed})
      .from(hospitalQueue).innerJoin(appointmentRequests,eq(hospitalQueue.appointmentId,appointmentRequests.id))
      .innerJoin(hospitalProfiles,eq(hospitalQueue.clinicId,hospitalProfiles.clinicId))
      .innerJoin(bookingClinics,eq(hospitalQueue.clinicId,bookingClinics.id))
      .where(and(eq(hospitalQueue.id,event.referenceId!),eq(hospitalQueue.userId,event.userId))).limit(1);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Almaty',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
    return !!row&&row.enabled&&row.active&&row.agreement&&row.q.status==='called'&&row.a.status==='confirmed'&&row.q.visitDate===today&&row.a.confirmedDate===row.q.visitDate&&row.a.confirmedTime===row.q.visitTime&&queueNotificationSnapshot(row.q)===event.snapshot;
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
    if (
      !p ||
      !ready[event.channel] ||
      !(event.channel === "email" ? p.emailEnabled : p.telegramEnabled) ||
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
    if(event.kind==='queue')url.searchParams.set('view','queue');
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
      notice = bookingNotificationText(event.kind, a);
    }
    const text =
      notice +
      "\n" +
      url.href +
      "\nИзменения: войдите в аккаунт → Сервисы → История и связь с клиникой.\nУправление подпиской: Профиль → Связь по записи\n" +
      new URL("/demo/#notifications", origin).href;
    if (event.channel === "telegram") {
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
          Authorization: "Bearer " + process.env.RESEND_API_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": event.id,
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM,
          to: [email],
          subject: "Carevigate — уведомление",
          text,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error("email_failed");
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
        telegramEnabled: false,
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
      .filter(p => p.emailEnabled || p.telegramEnabled)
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
  const visits = await d
    .select()
    .from(appointmentRequests)
    .where(
      and(
        inArray(appointmentRequests.userId, users),
        eq(appointmentRequests.status, "confirmed"),
        gte(appointmentRequests.confirmedDate, today),
        lte(appointmentRequests.confirmedDate, tomorrow)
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
export async function notificationTick(now = Date.now()) {
  if (workerRunning || !process.env.DATABASE_URL) return;
  const cfg = notificationConfigured();
  if (!cfg.email && !cfg.telegram) return;
  workerRunning = true;
  try {
    try {
      await readTelegramLinks();
    } catch (e) {
      console.warn(
        "[Notifications] telegram_link_check_failed",
        e instanceof Error
          ? e.message +
              " " +
              String((e as any).cause?.code ?? (e as any).cause?.name ?? "") +
              " " +
              String((e as any).cause?.message ?? "").slice(0, 120)
          : "unknown"
      );
    }
    await generateEvents(now);
    const d = await db();
    const pending = await d
      .select()
      .from(events)
      .where(eq(events.state, "pending"))
      .orderBy(events.createdAt)
      .limit(50);
    for (const e of pending) await dispatchNotification(e, now);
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
async function egressProbe() {
  const { lookup } = await import("node:dns/promises");
  const { connect } = await import("node:net");
  for (const host of ["api.telegram.org", "api.resend.com", "oauth2.googleapis.com"]) {
    try {
      const ips = await lookup(host, { all: true });
      for (const { address, family } of ips.slice(0, 4)) {
        const ok = await new Promise<string>(done => {
          const s = connect({ host: address, port: 443, family });
          const t = setTimeout(() => (s.destroy(), done("timeout")), 5000);
          s.once("connect", () => (clearTimeout(t), s.destroy(), done("ok")));
          s.once("error", e => (clearTimeout(t), done((e as any).code || "error")));
        });
        console.log("[Notifications] egress", host, "v" + family, address, ok);
      }
    } catch (e) {
      console.log("[Notifications] egress", host, "dns", (e as any)?.code || "error");
    }
  }
}
export function startNotificationWorker() {
  if (process.env.NODE_ENV === "production") void egressProbe().catch(() => {});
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
      s.json({
        configured: notificationConfigured(),
        verifiedEmail: await verifiedEmail(s.locals.userId),
        preferences: {
          emailEnabled: p?.emailEnabled || false,
          telegramEnabled: p?.telegramEnabled || false,
          hourBefore: p?.hourBefore ?? true,
          dayBefore: p?.dayBefore || false,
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
  app.put(
    "/api/notifications",
    requireSameOrigin,
    safe(async (r, s) => {
      const parsed = z
        .object({
          emailEnabled: z.boolean(),
          telegramEnabled: z.boolean(),
          hourBefore: z.boolean(),
          dayBefore: z.boolean(),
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
        (p.telegramEnabled && (!cfg.telegram || !old?.telegramChatId))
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
        ).every(key => old[key] === p[key]);
      const values = {
        emailEnabled: p.emailEnabled,
        telegramEnabled: p.telegramEnabled,
        hourBefore: p.hourBefore,
        dayBefore: p.dayBefore,
        consentedAt: unchanged ? old.consentedAt : new Date(),
      };
      await d
        .insert(settings)
        .values({ userId: s.locals.userId, ...values })
        .onDuplicateKeyUpdate({ set: values });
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
        if (Date.now() > botUntil) {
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
  app.post(
    "/api/notifications/test",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = z
        .object({
          channel: z.enum(["email", "telegram"]),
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
        !(p.data.channel === "email" ? pref.emailEnabled : pref.telegramEnabled)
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
