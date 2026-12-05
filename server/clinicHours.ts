import type { ClinicSchedule } from "./clinicScheduling";

/**
 * Opening hours read from the clinic's own doctor schedule: the clinic counts
 * as open while at least one active doctor works (breaks excluded).
 * Times are Almaty, UTC+5.
 */
const ALMATY = 5 * 3600000;
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const toClock = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

/** Merged working intervals of one weekday (0 = Sunday), in minutes from midnight. */
export function dayIntervals(schedule: ClinicSchedule, weekday: number) {
  const parts: [number, number][] = [];
  for (const p of schedule.providers) {
    if (!p.active || !p.days.includes(weekday)) continue;
    const start = toMin(p.start), end = toMin(p.end);
    if (p.breakStart && p.breakEnd) {
      parts.push([start, toMin(p.breakStart)], [toMin(p.breakEnd), end]);
    } else parts.push([start, end]);
  }
  parts.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of parts) {
    if (e <= s) continue;
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}
export type ClinicHours =
  | { known: false }
  | { known: true; openNow: true; closesAt: string }
  | { known: true; openNow: false; opensAt: string | null; opensInDays: number | null };

export function clinicHours(schedule: ClinicSchedule | null, now = Date.now()): ClinicHours {
  if (!schedule || !schedule.providers.some(p => p.active)) return { known: false };
  const local = new Date(now + ALMATY);
  const weekday = local.getUTCDay(), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const today = dayIntervals(schedule, weekday);
  const current = today.find(([s, e]) => minute >= s && minute < e);
  if (current) return { known: true, openNow: true, closesAt: toClock(current[1]) };
  const later = today.find(([s]) => s > minute);
  if (later) return { known: true, openNow: false, opensAt: toClock(later[0]), opensInDays: 0 };
  for (let d = 1; d <= 7; d++) {
    const next = dayIntervals(schedule, (weekday + d) % 7)[0];
    if (next) return { known: true, openNow: false, opensAt: toClock(next[0]), opensInDays: d };
  }
  return { known: true, openNow: false, opensAt: null, opensInDays: null };
}
