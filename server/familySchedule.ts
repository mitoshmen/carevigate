import type { Express } from "express";
import { and, eq, asc, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { authenticated, db, guard } from "./appointments";
import {
  appointmentRequests,
  bookingClinics,
  careFamily,
} from "../drizzle/schema";
export function scheduleMonthBounds(month: unknown) {
  const p = z
    .string()
    .regex(/^(20\d{2})-(0[1-9]|1[0-2])$/)
    .safeParse(month);
  if (!p.success) return null;
  const [y, m] = p.data.split("-").map(Number);
  return {
    month: p.data,
    start: p.data + "-01",
    end: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10),
  };
}
export function registerFamilySchedule(app: Express) {
  app.get(
    "/api/family-schedule",
    authenticated,
    guard(async (r, s) => {
      const p = z.object({ month: z.string() }).strict().safeParse(r.query);
      const range = p.success ? scheduleMonthBounds(p.data.month) : null;
      if (!range) {
        s.status(400).json({ error: "Выберите месяц в формате ГГГГ-ММ." });
        return;
      }
      const d = await db();
      const date = sql<string>`case when ${appointmentRequests.status} <> 'requested' and ${appointmentRequests.confirmedDate} is not null and ${appointmentRequests.confirmedTime} is not null then ${appointmentRequests.confirmedDate} else ${appointmentRequests.requestedDate} end`;
      const time = sql<string>`case when ${appointmentRequests.status} <> 'requested' and ${appointmentRequests.confirmedTime} is not null then ${appointmentRequests.confirmedTime} else ${appointmentRequests.requestedTime} end`;
      const [members, rows] = await Promise.all([
        d
          .select({
            id: careFamily.id,
            name: careFamily.name,
            relationship: careFamily.relationship,
          })
          .from(careFamily)
          .where(eq(careFamily.userId, s.locals.userId))
          .orderBy(asc(careFamily.createdAt))
          .limit(10),
        d
          .select({
            id: appointmentRequests.id,
            familyId: appointmentRequests.familyId,
            name: appointmentRequests.name,
            clinicName: appointmentRequests.clinicName,
            clinicAddress: bookingClinics.address,
            clinicPhone: bookingClinics.phone,
            status: appointmentRequests.status,
            requestedDate: appointmentRequests.requestedDate,
            requestedTime: appointmentRequests.requestedTime,
            confirmedDate: appointmentRequests.confirmedDate,
            confirmedTime: appointmentRequests.confirmedTime,
            date,
            time,
          })
          .from(appointmentRequests)
          .leftJoin(
            bookingClinics,
            eq(appointmentRequests.clinicId, bookingClinics.id)
          )
          .where(
            and(
              eq(appointmentRequests.userId, s.locals.userId),
              gte(date, range.start),
              lt(date, range.end)
            )
          )
          .orderBy(asc(date), asc(time), asc(appointmentRequests.id))
          .limit(501),
      ]);
      s.json({
        month: range.month,
        timeZone: "Asia/Almaty",
        members,
        appointments: rows.slice(0, 500),
        truncated: rows.length > 500,
      });
    })
  );
}
