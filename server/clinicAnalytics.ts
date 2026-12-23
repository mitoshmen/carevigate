import type { Express } from "express";
import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { db, authenticated, guard } from "./appointments";
import { verifiedClinicManager } from "./clinicAccess";
import { visitSlot } from "./clinicCrm";
import { appointmentAttendance, appointmentRequests, clinicCrmCases, clinicReviews } from "../drizzle/schema";

/**
 * The clinic's own numbers for a period: how many requests came and from
 * where (the QR poster, a repeat booking, the waitlist, the site), how many
 * were confirmed, cancelled or finished, how many past visits were never
 * closed, how many patients did not come, and which days and hours are busiest. Only
 * counts: no names or phones leave this endpoint.
 */
export type AnalyticsRow = {
  id: string;
  status: "requested" | "confirmed" | "cancelled" | "completed";
  source: "site" | "qr" | "rebook" | "waitlist";
  requestedDate: string;
  requestedTime: string;
  confirmedDate: string | null;
  confirmedTime: string | null;
  createdAt: Date;
  /** The staff marked that the patient did not come at the agreed time. */
  missed?: boolean;
};
export const PERIODS = [7, 30, 90] as const;
const almatyDay = (t: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));

/** A calendar month in Almaty time: its first moment, the first moment of the next month, its length in days. */
export function monthRange(month: string) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]),
    mo = Number(m[2]);
  const start = Date.parse(`${m[1]}-${m[2]}-01T00:00:00+05:00`);
  const next = Date.parse(`${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-01T00:00:00+05:00`);
  return { start, end: next, days: Math.round((next - start) / 86400000) };
}
export const previousMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

/** `end` is the last moment the per-day chart covers (now, or a past month's end); `now` decides what is past or upcoming. */
export function clinicAnalytics(rows: AnalyticsRow[], attended: Set<string>, ratings: number[], now: number, days: number, end = now) {
  const today = almatyDay(now);
  const by = <K extends string>(keys: readonly K[], pick: (r: AnalyticsRow) => K) =>
    Object.fromEntries(keys.map(k => [k, rows.filter(r => pick(r) === k).length])) as Record<K, number>;
  const status = by(["requested", "confirmed", "cancelled", "completed"] as const, r => r.status);
  const source = by(["site", "qr", "rebook", "waitlist"] as const, r => r.source);
  const visitDate = (r: AnalyticsRow) => r.confirmedDate || r.requestedDate;
  const visitTime = (r: AnalyticsRow) => r.confirmedTime || r.requestedTime;
  // Visits already behind us: finished or missed (today included), or "confirmed" on an earlier day with no outcome.
  const missed = (r: AnalyticsRow) => r.status === "confirmed" && !!r.missed;
  const past = rows.filter(r => r.status === "completed" || missed(r) || (r.status === "confirmed" && visitDate(r) < today));
  const noShow = past.filter(missed).length;
  const unclosed = past.filter(r => r.status === "confirmed").length - noShow;
  const closed = past.length - unclosed;
  const heldOrBooked = rows.filter(r => r.status === "confirmed" || r.status === "completed");
  // Busy days and hours: weekday (Mon = 0) × hour, by the agreed (or wished) visit time.
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const r of heldOrBooked) {
    const d = new Date(visitDate(r) + "T00:00:00Z"),
      h = Number(visitTime(r).slice(0, 2));
    if (Number.isNaN(+d) || !(h >= 0 && h < 24)) continue;
    heat[(d.getUTCDay() + 6) % 7][h]++;
  }
  const hours = heat.reduce((a, row) => row.map((v, i) => v + a[i]), Array(24).fill(0) as number[]);
  const used = hours.map((v, h) => [h, v]).filter(([, v]) => v > 0);
  const first = used.length ? Math.min(8, used[0][0]) : 8,
    last = used.length ? Math.max(19, used[used.length - 1][0]) : 19;
  const peak = used.length ? used.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  // Requests per day of the period, oldest first.
  const created = new Map<string, number>();
  for (const r of rows) {
    const day = almatyDay(+r.createdAt);
    created.set(day, (created.get(day) || 0) + 1);
  }
  const perDay = Array.from({ length: days }, (_, i) => {
    const day = almatyDay(end - (days - 1 - i) * 86400000);
    return { day, count: created.get(day) || 0 };
  });
  const decided = status.confirmed + status.completed + status.cancelled;
  return {
    days,
    total: rows.length,
    status,
    source,
    confirmRate: decided ? Math.round(((status.confirmed + status.completed) / decided) * 100) : null,
    cancelRate: rows.length ? Math.round((status.cancelled / rows.length) * 100) : null,
    past: past.length,
    unclosed,
    noShow,
    closed,
    // Only visits with a known outcome: an unmarked visit is not proof that nobody came.
    noShowRate: closed ? Math.round((noShow / closed) * 100) : null,
    attendanceConfirmed: heldOrBooked.filter(r => attended.has(r.id)).length,
    upcoming: rows.filter(r => r.status === "confirmed" && !missed(r) && visitDate(r) >= today).length,
    heat: heat.map(row => row.slice(first, last + 1)),
    hourFrom: first,
    peak: peak ? { hour: peak[0], count: peak[1] } : null,
    perDay,
    rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    ratingCount: ratings.length,
  };
}

export function registerClinicAnalytics(app: Express) {
  app.get(
    "/api/clinic-desk/:clinicId/analytics",
    authenticated,
    guard(async (r, s) => {
      const d = await db(),
        clinicId = String(r.params.clinicId);
      if (!(await verifiedClinicManager(d, s.locals.userId, clinicId))) {
        s.status(403).json({ error: "Кабинет этой клиники недоступен." });
        return;
      }
      const now = Date.now();
      // Either the last 7/30/90 days, or one calendar month (?month=YYYY-MM) compared with the month before it.
      const month = typeof r.query.month === "string" ? r.query.month : "";
      const range = month ? monthRange(month) : null;
      if (month && (!range || range.start > now)) {
        s.status(400).json({ error: "Выберите прошедший или текущий месяц." });
        return;
      }
      const load = async (from: number, to: number) => {
        const rows = (
          await d
          .select({
            id: appointmentRequests.id,
            status: appointmentRequests.status,
            source: appointmentRequests.source,
            requestedDate: appointmentRequests.requestedDate,
            requestedTime: appointmentRequests.requestedTime,
            confirmedDate: appointmentRequests.confirmedDate,
            confirmedTime: appointmentRequests.confirmedTime,
            createdAt: appointmentRequests.createdAt,
            noShowSlot: clinicCrmCases.noShowSlot,
          })
          .from(appointmentRequests)
          .leftJoin(clinicCrmCases, eq(appointmentRequests.id, clinicCrmCases.appointmentId))
          .where(and(eq(appointmentRequests.clinicId, clinicId), gte(appointmentRequests.createdAt, new Date(from)), lt(appointmentRequests.createdAt, new Date(to))))
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(5000)).map(({ noShowSlot, ...v }) => ({ ...v, missed: !!noShowSlot && noShowSlot === visitSlot(v) })) as AnalyticsRow[];
        const ids = rows.map(x => x.id);
        const attended = new Set<string>(
          ids.length
            ? (await d.select({ id: appointmentAttendance.appointmentId }).from(appointmentAttendance).where(inArray(appointmentAttendance.appointmentId, ids.slice(0, 1000)))).map(x => x.id)
            : []
        );
        const ratings = (
          await d
            .select({ rating: clinicReviews.rating })
            .from(clinicReviews)
            .where(and(eq(clinicReviews.clinicId, clinicId), gte(clinicReviews.createdAt, new Date(from)), lt(clinicReviews.createdAt, new Date(to))))
            .limit(5000)
        ).map(x => x.rating);
        return { rows, attended, ratings };
      };
      if (range) {
        const cur = await load(range.start, range.end);
        const before = monthRange(previousMonth(month))!;
        const prev = await load(before.start, before.end);
        const p = clinicAnalytics(prev.rows, prev.attended, prev.ratings, now, before.days, before.end - 1);
        s.json({
          ...clinicAnalytics(cur.rows, cur.attended, cur.ratings, now, range.days, range.end - 1),
          month,
          previous: { month: previousMonth(month), total: p.total, confirmRate: p.confirmRate, cancelRate: p.cancelRate, noShowRate: p.noShowRate, rating: p.rating, source: p.source },
        });
        return;
      }
      const days = (PERIODS as readonly number[]).includes(Number(r.query.days)) ? Number(r.query.days) : 30;
      const cur = await load(now - days * 86400000, now + 60000);
      s.json(clinicAnalytics(cur.rows, cur.attended, cur.ratings, now, days));
    })
  );
}
