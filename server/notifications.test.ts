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
