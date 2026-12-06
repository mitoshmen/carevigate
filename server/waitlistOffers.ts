import { and, asc, eq, gte, isNull, lte, ne, or, lt } from "drizzle-orm";
import { db } from "./appointments";
import { appointmentRequests, bookingClinics, careWaitlist } from "../drizzle/schema";
import { notifyWaitlistOffer } from "./notifications";

/**
 * A confirmed visit was cancelled or moved: its time is free. The patient who
 * has waited longest for that clinic, day and time of day gets it offered at
 * once, with a notification. If they do not answer in time, the offer passes
 * to the next one in line. Accepting still creates a request for the clinic
 * to confirm, as an offer from the administrator does.
 */
const OFFER_MS = 2 * 3600000;
export const slotStamp = (date: string, time: string) => date + "T" + time;
const visitAt = (date: string, time: string) => +new Date(date + "T" + time + ":00+05:00");

/** Answer by two hours from now, and at least an hour before the visit itself. */
export function offerExpiry(date: string, time: string, now = Date.now()) {
  return Math.min(now + OFFER_MS, visitAt(date, time) - 3600000);
}

export async function offerFreedSlot(clinicId: string, date: string, time: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  // Too late to offer: under 30 minutes to answer before the visit.
  if (offerExpiry(date, time, now) - now < 30 * 60000) return null;
  const d = await db();
  const [clinic] = await d
    .select({ id: bookingClinics.id })
    .from(bookingClinics)
    .where(and(eq(bookingClinics.id, clinicId), eq(bookingClinics.active, true)))
    .limit(1);
  if (!clinic) return null;
  // Someone else already holds this time.
  const [taken] = await d
    .select({ id: appointmentRequests.id })
    .from(appointmentRequests)
    .where(eq(appointmentRequests.slotKey, `${clinicId}:${date}:${time}`))
    .limit(1);
  if (taken) return null;
  const stamp = slotStamp(date, time);
  const [already] = await d
    .select({ id: careWaitlist.id })
    .from(careWaitlist)
    .where(and(eq(careWaitlist.clinicId, clinicId), eq(careWaitlist.status, "offered"), eq(careWaitlist.offerDate, date), eq(careWaitlist.offerTime, time)))
    .limit(1);
  if (already) return null;
  const candidates = await d
    .select()
    .from(careWaitlist)
    .where(
      and(
        eq(careWaitlist.clinicId, clinicId),
        eq(careWaitlist.status, "waiting"),
        lte(careWaitlist.dateFrom, date),
        gte(careWaitlist.dateTo, date),
        lte(careWaitlist.timeFrom, time),
        gte(careWaitlist.timeTo, time),
        or(isNull(careWaitlist.skipSlot), ne(careWaitlist.skipSlot, stamp))
      )
    )
    .orderBy(asc(careWaitlist.createdAt))
    .limit(5);
  for (const w of candidates) {
    const result = await d
      .update(careWaitlist)
      .set({ status: "offered", offerDate: date, offerTime: time, expiresAt: new Date(offerExpiry(date, time, now)), autoOffer: true })
      .where(and(eq(careWaitlist.id, w.id), eq(careWaitlist.status, "waiting")));
    if ((result[0] as { affectedRows: number }).affectedRows !== 1) continue;
    await notifyWaitlistOffer(w.userId, w.id, stamp).catch(() => console.warn("[Waitlist] notify_failed"));
    return w.id;
  }
  return null;
}

/** The visit as it was before a cancel or a move: only a confirmed time was really held. */
export function freedSlotOf(a: { clinicId: string; status: string; confirmedDate: string | null; confirmedTime: string | null }) {
  return a.status === "confirmed" && a.confirmedDate && a.confirmedTime
    ? { clinicId: a.clinicId, date: a.confirmedDate, time: a.confirmedTime }
    : null;
}
/** Called after the change is saved; a failure here never undoes the cancel or the move. */
export function slotFreed(a: Parameters<typeof freedSlotOf>[0]) {
  const slot = freedSlotOf(a);
  if (!slot) return;
  void offerFreedSlot(slot.clinicId, slot.date, slot.time).catch(() => console.warn("[Waitlist] offer_failed"));
}

/** An automatic offer nobody took: the patient keeps waiting and the time goes to the next in line. */
export async function expireAutoOffers(now = Date.now()) {
  const d = await db();
  const rows = await d
    .select()
    .from(careWaitlist)
    .where(and(eq(careWaitlist.status, "offered"), eq(careWaitlist.autoOffer, true), lt(careWaitlist.expiresAt, new Date(now))))
    .limit(50);
  for (const w of rows) {
    const result = await d
      .update(careWaitlist)
      .set({ status: "waiting", offerDate: null, offerTime: null, expiresAt: null, autoOffer: false, skipSlot: w.offerDate && w.offerTime ? slotStamp(w.offerDate, w.offerTime) : null })
      .where(and(eq(careWaitlist.id, w.id), eq(careWaitlist.status, "offered")));
    if ((result[0] as { affectedRows: number }).affectedRows === 1 && w.offerDate && w.offerTime)
      await offerFreedSlot(w.clinicId, w.offerDate, w.offerTime, now).catch(() => null);
  }
}
