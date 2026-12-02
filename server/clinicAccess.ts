import { and, eq } from "drizzle-orm";
import { clinicManagers, bookingClinics } from "../drizzle/schema";
export async function verifiedClinicManager(d: any, userId: string, clinicId: string, lock = false) {
  const q = d.select({ id: clinicManagers.id }).from(clinicManagers)
    .innerJoin(bookingClinics, eq(clinicManagers.clinicId, bookingClinics.id))
    .where(and(eq(clinicManagers.userId, userId), eq(clinicManagers.clinicId, clinicId),
      eq(clinicManagers.active, true), eq(bookingClinics.active, true), eq(bookingClinics.agreementConfirmed, true))).limit(1);
  return (await (lock ? q.for("update") : q))[0];
}
