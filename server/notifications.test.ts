import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) =>
    r.headers.origin === r.app.locals.origin ? n() : s.status(403).end(),
}));
import {
  notificationConfigured,
  queueNotificationSnapshot,
  bookingNotificationText,
  appointmentSnapshot,
  dueReminderMinutes,
  registerNotificationRoutes,
  notificationEventValid,
  recallDueDate,
  recallDue,
  recallNotificationText,
  enableServiceReminders,
  canScheduleEmail,
  recallSendAt,
  dispatchNotification,
  reconcileScheduledEmails,
  validEmail,
  emailCodeHash,
  waitlistOfferText,
  rescheduleDeclinedText,
} from "./notifications";
let server: Server, origin: string, queue: any[][], writes: any[];
function database() {
  return {
    select: () => {
      const rows = queue.shift() || [];
      const c: any = {
        from: () => c,
        where: () => c,
        orderBy: () => c,
        limit: () => c,
        innerJoin: () => c,
        then: (y: any, n: any) => Promise.resolve(rows).then(y, n),
      };
      return c;
    },
    update: () => ({
      set: (v: any) => ({
        where: () => {
          writes.push({ update: v });
          return Promise.resolve([{ affectedRows: 1 }]);
        },
      }),
    }),
    insert: () => ({
      values: (v: any) => {
        writes.push(v);
        return { onDuplicateKeyUpdate: () => Promise.resolve() };
      },
    }),
  };
}
beforeEach(async () => {
  vi.stubEnv("TELEGRAM_NOTIFICATION_BOT_TOKEN", "");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("RESEND_FROM", "");
  queue = [];
  writes = [];
  mocks.session.mockResolvedValue({ userId: "account-A" });
  mocks.db.mockResolvedValue(database());
  const app = express();
  app.use(express.json());
  registerNotificationRoutes(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
  app.locals.origin = origin;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const req = (path: string, body?: unknown, method = body ? "POST" : "GET") =>
  fetch(origin + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
describe("Automatic service reminders after booking", () => {
  it("switches on the hour reminder and the linked channels without a separate form", async () => {
    vi.stubEnv("TELEGRAM_NOTIFICATION_BOT_TOKEN", "123456789:" + "n".repeat(35));
    queue = [[{ userId: "account-A", telegramChatId: "42", telegramEnabled: false, emailEnabled: false, hourBefore: false, dayBefore: false, optedOut: false, consentedAt: new Date("2026-01-01") }]];
    await enableServiceReminders("account-A");
    expect(writes[0]).toMatchObject({ telegramEnabled: true, telegramChatId: "42" });
  });
  it("uses the Telegram sign-in as the chat when login and reminders share one bot", async () => {
    const token = "123456789:" + "s".repeat(35);
    vi.stubEnv("TELEGRAM_NOTIFICATION_BOT_TOKEN", token);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", token);
    queue = [[], [{ sub: "777000" }]];
    await enableServiceReminders("account-A");
    expect(writes[0]).toMatchObject({ telegramChatId: "777000", telegramEnabled: true, hourBefore: true, dayBefore: true });
  });
  it("does not link a sign-in chat from a different login bot", async () => {
    vi.stubEnv("TELEGRAM_NOTIFICATION_BOT_TOKEN", "123456789:" + "n".repeat(35));
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "987654321:" + "l".repeat(35));
    queue = [[]];
    await enableServiceReminders("account-A");
    expect(writes[0]).toMatchObject({ telegramChatId: null, telegramEnabled: false, hourBefore: true });
  });
  it("respects a patient who switched every channel off", async () => {
    queue = [[{ userId: "account-A", optedOut: true }]];
    await enableServiceReminders("account-A");
    expect(writes).toHaveLength(0);
  });
  it("writes reminders in Kazakh for Kazakh-language profiles", () => {
    const a = { status: "confirmed", requestedDate: "2026-11-20", requestedTime: "10:00", confirmedDate: "2026-11-20", confirmedTime: "10:00" };
    expect(bookingNotificationText("hour", a, "kk")).toContain("бір сағаттай қалды");
    expect(bookingNotificationText("hour", a, "kk")).toContain("20.11.2026, сағат 10:00");
    expect(recallNotificationText(a, 6, "kk")).toContain("6 ай");
  });
});
describe("Check-up recall reminders", () => {
  it("adds months and clamps to the end of shorter months", () => {
    expect(recallDueDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(recallDueDate("2026-05-15", 6)).toBe("2026-11-15");
    expect(recallDueDate("2026-08-31", 6)).toBe("2027-02-28");
    expect(recallDueDate("2025-12-10", 12)).toBe("2026-12-10");
  });
  it("sends only from the due date for 30 days and only in Almaty daytime", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(recallDue("2026-05-15", 6, at("2026-11-15T06:00:00Z"))).toBe(true); // 11:00 Almaty
    expect(recallDue("2026-05-15", 6, at("2026-11-14T06:00:00Z"))).toBe(false); // a day early
    expect(recallDue("2026-05-15", 6, at("2026-11-15T20:00:00Z"))).toBe(false); // 01:00 Almaty
    expect(recallDue("2026-05-15", 6, at("2026-12-14T06:00:00Z"))).toBe(true);
    expect(recallDue("2026-05-15", 6, at("2026-12-16T06:00:00Z"))).toBe(false); // older than 30 days
    expect(recallDue("2026-05-15", 0, at("2026-11-15T06:00:00Z"))).toBe(false);
  });
  it("names the clinic and visit date without medical details", () => {
    const text = recallNotificationText({ confirmedDate: "2026-05-15", requestedDate: "2026-05-14" }, 6);
    expect(text).toContain("15.05.2026");
    expect(text).not.toContain("Клиника");
    expect(text).toContain("6 мес");
  });
  it("skips a queued recall once the patient booked again or changed the interval", async () => {
    const completed = { id: "visit", userId: "account-A", status: "completed", confirmedDate: "2026-05-15", requestedDate: "2026-05-15", updatedAt: new Date("2026-05-15T10:00:00Z") };
    const event: any = { kind: "recall", referenceId: "visit", userId: "account-A", snapshot: "6" };
    const now = Date.parse("2026-11-16T06:00:00Z");
    queue = [[{ recallMonths: 6 }], [completed]];
    expect(await notificationEventValid(event, now)).toBe(true);
    queue = [[{ recallMonths: 6 }], [completed, { ...completed, id: "next", status: "requested", requestedDate: "2026-11-20", confirmedDate: null }]];
    expect(await notificationEventValid(event, now)).toBe(false);
    queue = [[{ recallMonths: 12 }], [completed]];
    expect(await notificationEventValid(event, now)).toBe(false);
  });
  it("accepts only the offered recall intervals", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("RESEND_FROM", "notify@example.test");
    const p = { emailEnabled: true, telegramEnabled: false, hourBefore: true, dayBefore: false, consent: true };
    queue = [[], [{ email: "fixture@example.test" }]];
    expect((await req("/api/notifications", { ...p, recallMonths: 6 }, "PUT")).status).toBe(200);
    expect(writes[0].recallMonths).toBe(6);
    expect((await req("/api/notifications", { ...p, recallMonths: 5 }, "PUT")).status).toBe(400);
  });
  it("sets a book-again reminder only when a channel is on", async () => {
    queue = [[{ emailEnabled: false, telegramEnabled: false, pushEnabled: false }]];
    const off = await req("/api/notifications/recall", { months: 6 }, "PUT");
    expect(off.status).toBe(409);
    expect((await off.json()).needChannel).toBe(true);
    expect(writes).toHaveLength(0);
    queue = [[{ emailEnabled: false, telegramEnabled: false, pushEnabled: true }]];
    expect((await req("/api/notifications/recall", { months: 6 }, "PUT")).status).toBe(200);
    expect(writes[0]).toEqual({ update: { recallMonths: 6 } });
    expect((await req("/api/notifications/recall", { months: 2 }, "PUT")).status).toBe(400);
  });
});
describe("Opt-in reminders and delivery channels", () => {
  it("skips a queued hour reminder after its delivery window even while the visit is still in the future", async () => {
    const visit=Date.parse("2026-11-20T10:00:00+05:00");
    const appointment={id:"fixture",userId:"user",status:"confirmed",confirmedDate:"2026-11-20",confirmedTime:"10:00"};
    const event:any={kind:"hour",referenceId:"fixture",userId:"user",snapshot:"2026-11-20T10:00"};
    queue=[[appointment]];expect(await notificationEventValid(event,visit-60*60000)).toBe(true);
    queue=[[appointment]];expect(await notificationEventValid(event,visit-51*60000)).toBe(true);
    queue=[[appointment]];expect(await notificationEventValid(event,visit-49*60000)).toBe(false);
    queue=[[appointment]];expect(await notificationEventValid(event,visit-60000)).toBe(false);
  });

  it("keeps the original consent time for an identical settings retry so a just-created booking is not skipped", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("RESEND_FROM", "notify@example.test");
    const consentedAt = new Date("2026-11-10T00:00:00Z");
    const p = {
      emailEnabled: true,
      telegramEnabled: false,
      hourBefore: true,
      dayBefore: false,
    };
    queue = [[{ ...p, consentedAt }], [{ email: "fixture@example.test" }]];
    expect(
      (await req("/api/notifications", { ...p, consent: true }, "PUT")).status
    ).toBe(200);
    expect(writes[0].consentedAt).toEqual(consentedAt);
  });
  it("distinguishes a received request from a confirmed booking and formats the hour reminder", () => {
    const a = {
      status: "requested",
      requestedDate: "2026-11-20",
      requestedTime: "10:00",
      confirmedDate: null as string | null,
      confirmedTime: null as string | null,
      updatedAt: new Date("2026-11-11T00:00:00Z"),
    };
    expect(bookingNotificationText("appointment", a)).toContain(
      "заявка на запись получена"
    );
    expect(bookingNotificationText("appointment", a)).not.toContain(
      "Вы записаны"
    );
    const confirmed = {
      ...a,
      status: "confirmed",
      confirmedDate: a.requestedDate,
      confirmedTime: a.requestedTime,
    };
    expect(bookingNotificationText("appointment", confirmed)).toContain(
      "Вы записаны на приём: 20.11.2026 в 10:00"
    );
    expect(bookingNotificationText("hour", confirmed)).toContain(
      "Напоминание за час"
    );
    expect(appointmentSnapshot(a)).not.toBe(appointmentSnapshot(confirmed));
  });
  it("invalidates same-second status and time changes instead of losing confirmation", () => {
    const a = {
      updatedAt: new Date("2026-11-11T00:00:00Z"),
      status: "confirmed",
      requestedDate: "2026-11-20",
      requestedTime: "10:00",
      confirmedDate: "2026-11-20",
      confirmedTime: "10:00",
    };
    expect(appointmentSnapshot(a)).not.toBe(
      appointmentSnapshot({ ...a, status: "cancelled" })
    );
    expect(appointmentSnapshot(a)).not.toBe(
      appointmentSnapshot({ ...a, confirmedTime: "11:00" })
    );
  });
  it("keeps login bot credentials separate from notification credentials", () => {
    vi.stubEnv(
      "TELEGRAM_BOT_TOKEN",
      "123456789:" + "login_fixture_only".padEnd(40, "_")
    );
    expect(notificationConfigured().telegram).toBe(false);
  });
  it("reports channels unavailable without provider configuration", () =>
    expect(notificationConfigured()).toEqual({
      telegram: false,
      email: false,
      push: false,
    }));
  it("never enables an unconfigured channel or a forged recipient", async () => {
    expect(
      (
        await req(
          "/api/notifications",
          {
            emailEnabled: true,
            telegramEnabled: false,
            hourBefore: true,
            dayBefore: false,
            consent: true,
          },
          "PUT"
        )
      ).status
    ).toBe(409);
    expect(
      (
        await req(
          "/api/notifications",
          {
            emailEnabled: false,
            telegramEnabled: false,
            hourBefore: true,
            dayBefore: false,
            consent: true,
            telegramChatId: "victim",
          },
          "PUT"
        )
      ).status
    ).toBe(400);
    expect(writes).toHaveLength(0);
  });
  it("does not create links or test deliveries without setup and opt-in", async () => {
    expect((await req("/api/notifications/telegram/link", {})).status).toBe(
      503
    );
    expect(
      (
        await req("/api/notifications/test", {
          channel: "telegram",
          consent: true,
        })
      ).status
    ).toBe(409);
    expect(writes).toHaveLength(0);
  });
  it("does not reveal settings to anonymous callers", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await req("/api/notifications")).status).toBe(401);
  });
  it("calculates hour/day windows without delayed or past-visit spam", () => {
    const visit = Date.parse("2026-11-20T10:00:00Z");
    expect(dueReminderMinutes(visit, visit - 3600000, true, false)).toEqual([
      60,
    ]);
    expect(dueReminderMinutes(visit, visit - 86400000, false, true)).toEqual([
      1440,
    ]);
    expect(
      dueReminderMinutes(visit, visit - 3600000 + 11 * 60000, true, true)
    ).toEqual([]);
    expect(dueReminderMinutes(visit, visit + 1, true, true)).toEqual([]);
    expect(dueReminderMinutes(visit, visit - 3600000, false, false)).toEqual(
      []
    );
  });
  it("skips a queued old-time reminder after cancellation or rescheduling", async () => {
    queue = [
      [
        {
          status: "cancelled",
          confirmedDate: "2026-11-20",
          confirmedTime: "10:00",
        },
      ],
    ];
    expect(
      await notificationEventValid({
        kind: "hour",
        referenceId: "a",
        userId: "account-A",
        snapshot: "2026-11-20T10:00",
      } as any)
    ).toBe(false);
    queue = [
      [
        {
          status: "confirmed",
          confirmedDate: "2026-11-21",
          confirmedTime: "11:00",
        },
      ],
    ];
    expect(
      await notificationEventValid({
        kind: "hour",
        referenceId: "a",
        userId: "account-A",
        snapshot: "2026-11-20T10:00",
      } as any)
    ).toBe(false);
  });
});

describe('EmQadam queue notifications',()=>{
  it('invalidates a queued invitation after cancellation, reschedule, completion or disabled clinic',async()=>{
    const now=Date.parse('2026-11-25T05:00:00Z'),q={updatedAt:new Date(now),status:'called',visitDate:'2026-11-25',visitTime:'10:00',destination:'room'};
    const a={status:'confirmed',confirmedDate:'2026-11-25',confirmedTime:'10:00'},event:any={kind:'queue',userId:'account-A',referenceId:'ticket',snapshot:queueNotificationSnapshot(q as any)};
    queue=[[{q,a,enabled:true,active:true,agreement:true}]];expect(await notificationEventValid(event,now)).toBe(true);
    for(const change of [{q:{...q,status:'cancelled'}},{q:{...q,status:'completed'}},{a:{...a,confirmedTime:'11:00'}},{a:{...a,status:'cancelled'}},{enabled:false},{active:false}]){queue=[[{q,a,enabled:true,active:true,agreement:true,...change}]];expect(await notificationEventValid(event,now)).toBe(false);}
  });
  it('invalidates yesterday invitations and changed room snapshots',async()=>{
    const now=Date.parse('2026-11-25T05:00:00Z'),q={updatedAt:new Date(now),status:'called',visitDate:'2026-11-24',visitTime:'10:00',destination:'room'};
    const event:any={kind:'queue',userId:'account-A',referenceId:'ticket',snapshot:queueNotificationSnapshot(q as any)};
    queue=[[{q,a:{status:'confirmed',confirmedDate:q.visitDate,confirmedTime:q.visitTime},enabled:true,active:true,agreement:true}]];expect(await notificationEventValid(event,now)).toBe(false);
    expect(queueNotificationSnapshot({...q,destination:'other'} as any)).not.toBe(event.snapshot);
  });
});

describe("Email reminders scheduled ahead with Resend", () => {
  const visit = {
    id: "a",
    userId: "account-A",
    status: "confirmed",
    confirmedDate: "2026-12-10",
    confirmedTime: "10:00",
    requestedDate: "2026-12-10",
    requestedTime: "10:00",
  };
  const event = {
    id: "e1",
    kind: "hour",
    channel: "email",
    referenceId: "a",
    userId: "account-A",
    snapshot: "2026-12-10T10:00",
    state: "pending",
    scheduledFor: new Date("2026-12-10T09:00:00+05:00"),
    providerId: null,
  } as any;
  const settingsRow = { userId: "account-A", emailEnabled: true, telegramEnabled: false };
  it("only schedules between five minutes and 71 hours ahead", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(canScheduleEmail(now + 2 * 60000, now)).toBe(false);
    expect(canScheduleEmail(now + 3600000, now)).toBe(true);
    expect(canScheduleEmail(now + 71 * 3600000, now)).toBe(true);
    expect(canScheduleEmail(now + 73 * 3600000, now)).toBe(false);
  });
  it("sends a recall at 10:00 Almaty on its due date", () => {
    expect(new Date(recallSendAt("2026-06-15", 6)).toISOString()).toBe("2026-12-15T05:00:00.000Z");
  });
  it("hands a future reminder to Resend with scheduled_at and keeps its id", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("RESEND_FROM", "Carevigate <no-reply@example.com>");
    vi.stubEnv("APP_PUBLIC_ORIGIN", "https://carevigate.com");
    queue = [[settingsRow], [visit], [{ language: "ru" }], [visit], [visit], [{ email: "p@example.com" }]];
    const calls: any[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ id: "resend-1" }), { status: 200 });
    }) as any;
    try {
      await dispatchNotification(event, Date.parse("2026-12-09T12:00:00+05:00"));
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(calls[0].body.scheduled_at).toBe("2026-12-10T04:00:00.000Z");
    expect(writes.at(-1)).toEqual({ update: { state: "scheduled", providerId: "resend-1" } });
  });
  it("cancels a scheduled email once the visit is cancelled", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    queue = [[{ ...event, state: "scheduled", providerId: "resend-1" }], [settingsRow], [{ ...visit, status: "cancelled" }]];
    const calls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: any) => {
      calls.push(String(url));
      return new Response("{}", { status: 200 });
    }) as any;
    try {
      await reconcileScheduledEmails(Date.parse("2026-12-09T12:00:00+05:00"));
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toEqual(["https://api.resend.com/emails/resend-1/cancel"]);
    expect(writes.at(-1)).toEqual({ update: { state: "skipped" } });
  });
  it("marks a scheduled email sent once its time has passed", async () => {
    queue = [[{ ...event, state: "scheduled", providerId: "resend-1" }]];
    await reconcileScheduledEmails(Date.parse("2026-12-10T09:30:00+05:00"));
    expect(writes.at(-1)).toMatchObject({ update: { state: "sent" } });
  });
});

describe("Any email, confirmed with a code", () => {
  const withResend = async (run: (calls: any[]) => Promise<void>) => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("RESEND_FROM", "Carevigate <no-reply@example.com>");
    const calls: any[] = [], real = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      if (String(url).startsWith("https://api.resend.com/")) {
        calls.push({ url: String(url), body: JSON.parse(init.body) });
        return new Response("{}", { status: 200 });
      }
      return real(url, init);
    }) as any;
    try { await run(calls); } finally { globalThis.fetch = real; }
  };
  it("accepts plain addresses only", () => {
    expect(validEmail("aigerim.k@mail.kz")).toBe(true);
    expect(validEmail("a+b@gmail.com")).toBe(true);
    for (const bad of ["no-at.kz", "a@b", "a b@mail.kz", "a@@mail.kz", "x@mail..kz", "<a>@mail.kz", "a@mail.kz\nBcc: c@d.kz"]) expect(validEmail(bad)).toBe(false);
  });
  it("mails a six-digit code and stores only its hash", async () => {
    await withResend(async calls => {
      queue = [[], [{ language: "kk" }]];
      const r = await req("/api/notifications/email/code", { email: "aigerim@mail.kz" });
      expect(r.status).toBe(200);
      expect(calls).toHaveLength(1);
      expect(calls[0].body.to).toEqual(["aigerim@mail.kz"]);
      expect(calls[0].body.subject).toContain("растау");
      const code = /(\d{6})/.exec(calls[0].body.text)![1];
      expect(writes[0]).toMatchObject({ userId: "account-A", optedOut: true, pendingEmail: "aigerim@mail.kz", emailCodeTries: 0, emailCodeSends: 1 });
      expect(writes[0].emailCodeHash).toBe(emailCodeHash("account-A", "aigerim@mail.kz", code));
      expect(JSON.stringify(writes)).not.toContain(code);
    });
  });
  it("waits a minute between codes and caps them per day", async () => {
    await withResend(async calls => {
      queue = [[{ emailCodeSentAt: new Date(Date.now() - 20000), emailCodeSends: 1 }]];
      expect((await req("/api/notifications/email/code", { email: "a@mail.kz" })).status).toBe(429);
      queue = [[{ emailCodeSentAt: new Date(Date.now() - 3600000), emailCodeSends: 5 }]];
      expect((await req("/api/notifications/email/code", { email: "a@mail.kz" })).status).toBe(429);
      queue = [];
      expect((await req("/api/notifications/email/code", { email: "not an email" })).status).toBe(400);
      expect(calls).toHaveLength(0);
    });
  });
  it("confirms the address only with the right code, five tries at most", async () => {
    const row = { pendingEmail: "a@mail.kz", emailCodeHash: emailCodeHash("account-A", "a@mail.kz", "123456"), emailCodeExpiresAt: new Date(Date.now() + 600000), emailCodeTries: 0, contactEmail: null };
    queue = [[row]];
    const wrong = await req("/api/notifications/email/confirm", { code: "654321" });
    expect(wrong.status).toBe(400);
    expect(writes).toEqual([{ update: { emailCodeTries: 1 } }]);
    queue = [[{ ...row, emailCodeTries: 5 }]];
    expect((await req("/api/notifications/email/confirm", { code: "123456" })).status).toBe(400);
    queue = [[{ ...row, emailCodeExpiresAt: new Date(Date.now() - 1000) }]];
    expect((await req("/api/notifications/email/confirm", { code: "123456" })).status).toBe(400);
    writes = [];
    queue = [[row]];
    const ok = await req("/api/notifications/email/confirm", { code: "123456" });
    expect(ok.status).toBe(200);
    expect((await ok.json()).email).toBe("a@mail.kz");
    expect(writes.at(-1)).toEqual({ update: { contactEmail: "a@mail.kz", pendingEmail: null, emailCodeHash: null, emailCodeExpiresAt: null, emailCodeTries: 0 } });
  });
});
describe("Waiting list offer", () => {
  it("tells the patient where, when and by when", () => {
    const until = new Date(Date.parse("2026-12-10T11:00:00+05:00"));
    expect(waitlistOfferText("Dr. Smile", "2026-12-11", "10:00", until)).toBe("В «Dr. Smile» освободилось время: 11.12.2026 в 10:00. Вы первый в листе ожидания. Примите предложение до 11:00 — потом оно перейдёт следующему.");
    expect(waitlistOfferText("Dr. Smile", "2026-12-11", "10:00", until, "kk")).toContain("11.12.2026, 10:00");
  });
});

describe("Declined reschedule notice", () => {
  it("names the asked time and the kept time in each language", () => {
    const asked = { date: "2026-12-20", time: "15:30" };
    const kept = { date: "2026-12-18", time: "10:00" };
    const ru = rescheduleDeclinedText("Дент", asked, kept);
    expect(ru).toContain("не смогла перенести");
    expect(ru).toContain("20.12.2026 в 15:30");
    expect(ru).toContain("18.12.2026 в 10:00");
    expect(rescheduleDeclinedText("Дент", asked, kept, "kk")).toContain("18.12.2026, сағат 10:00");
    expect(rescheduleDeclinedText("Dent", asked, kept, "en")).toContain("stays at the original time: 18.12.2026 at 10:00");
  });
});
