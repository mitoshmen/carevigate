import type { Express, Request, Response } from "express";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { randomUUID, createHash } from "node:crypto";
import { authenticated, db, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { clinicalAccess } from "./clinicalWorkflow";
import {
  lifePlans,
  smileItems,
  appointmentRequests,
  clinicalStaff,
} from "../drizzle/schema";
const text = (n: number) =>
  z
    .string()
    .trim()
    .max(n)
    .refine(
      v =>
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e]/.test(v)
    );
export const lifePreferences = z
  .object({
    version: z.number().int().min(0),
    monthlyBudget: z.number().int().min(1).max(10000000).nullable(),
    weekdays: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .refine(v => new Set(v).size === v.length),
    timeWindow: z.enum(["any", "morning", "afternoon", "evening"]),
    worries: text(1000),
    importantDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .refine(
        v =>
          !v ||
          (!isNaN(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v)
      ),
    eventNote: text(160),
    submit: z.boolean(),
    consent: z.literal(true),
  })
  .strict();
export const lifeReview = z
  .object({
    version: z.number().int().min(1),
    stepsHash: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(["reviewed", "changes_requested"]),
    note: text(2000).refine(v => v.length >= 3),
    allocations: z
      .array(
        z
          .object({
            itemId: z.string().uuid(),
            month: z
              .string()
              .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
              .nullable(),
          })
          .strict()
      )
      .max(100),
    confirmed: z.literal(true),
  })
  .strict();
export const lifeStepsHash = (items: any[]) =>
  createHash("sha256")
    .update(
      JSON.stringify(
        items
          .map(i => ({
            id: i.id,
            version: i.version,
            label: i.label,
            body: i.body,
            priceKzt: i.priceKzt,
            state: i.state,
            tooth: i.tooth,
          }))
          .sort((a, b) => a.id.localeCompare(b.id))
      )
    )
    .digest("hex");
export function lifeBudget(
  items: { id: string; priceKzt: number | null; state: string }[],
  budget: number | null,
  allocations: { itemId: string; month: string | null }[] = []
) {
  const pending = items.filter(i => i.state !== "done"),
    known = pending.filter(i => i.priceKzt !== null),
    unknown = pending.length - known.length;
  const months: Record<
    string,
    { known: number; unknown: number; count: number; overBudget: boolean }
  > = {};
  for (const item of pending) {
    const month = allocations.find(a => a.itemId === item.id)?.month;
    if (!month) continue;
    const b = (months[month] ||= {
      known: 0,
      unknown: 0,
      count: 0,
      overBudget: false,
    });
    b.count++;
    if (item.priceKzt === null) b.unknown++;
    else b.known += item.priceKzt;
    b.overBudget = budget !== null && b.known > budget;
  }
  return {
    remaining: pending.length,
    knownTotal: known.reduce((s, i) => s + (i.priceKzt ?? 0), 0),
    unknownPrices: unknown,
    unallocated: pending.filter(
      i => !allocations.some(a => a.itemId === i.id && a.month)
    ).length,
    months,
  };
}
const fail = (status: number, msg: string): never => {
  throw Object.assign(Error(msg), { status });
};
const safe = (fn: (r: Request, s: Response) => Promise<unknown>) =>
  guard(async (r, s) => {
    try {
      return await fn(r, s);
    } catch (e) {
      if ((e as any).status) {
        s.status((e as any).status).json({ error: (e as Error).message });
        return;
      }
      throw e;
    }
  });
const array = (v: any) => (typeof v === "string" ? JSON.parse(v) : v || []);
async function steps(d: any, id: string) {
  return d
    .select()
    .from(smileItems)
    .where(
      and(
        eq(smileItems.appointmentId, id),
        eq(smileItems.source, "doctor"),
        eq(smileItems.kind, "step")
      )
    )
    .orderBy(desc(smileItems.createdAt));
}
export function registerLifePlan(app: Express) {
  app.use("/api/life-plan", authenticated);
  app.get(
    "/api/life-plan",
    safe(async (_r, s) => {
      const d = await db();
      s.json({
        appointments: await d
          .select({
            id: appointmentRequests.id,
            clinicName: appointmentRequests.clinicName,
            name: appointmentRequests.name,
            date: appointmentRequests.confirmedDate,
            requestedDate: appointmentRequests.requestedDate,
          })
          .from(appointmentRequests)
          .where(eq(appointmentRequests.userId, s.locals.userId))
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(100),
      });
    })
  );
  app.get(
    "/api/life-plan/:id",
    safe(async (r, s) => {
      const d = await db(),
        access = await clinicalAccess(s.locals.userId, r.params.id, d);
      const [plan] = await d
        .select()
        .from(lifePlans)
        .where(eq(lifePlans.appointmentId, r.params.id))
        .limit(1);
      const items = await steps(d, r.params.id),
        hash = lifeStepsHash(items);
      if (access.role === "doctor" && (!plan || plan.status === "draft")) {
        s.json({
          role: "doctor",
          appointment: access.appointment,
          plan: null,
          items,
          stepsHash: hash,
          budget: lifeBudget(items, null),
        });
        return;
      }
      const allocations = plan ? array(plan.allocations) : [];
      s.json({
        role: access.role,
        appointment: access.appointment,
        plan: plan
          ? {
              ...plan,
              weekdays: array(plan.weekdays),
              allocations,
              effectiveStatus:
                plan.status === "reviewed" && plan.reviewedStepsHash !== hash
                  ? "outdated"
                  : plan.status,
            }
          : null,
        items,
        stepsHash: hash,
        budget: lifeBudget(items, plan?.monthlyBudget ?? null, allocations),
      });
    })
  );
  app.put(
    "/api/life-plan/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = lifePreferences.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({
          error: "Проверьте бюджет, дни, дату и согласие.",
        });
        return;
      }
      const d = await db();
      await d.transaction(async tx => {
        const a = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          false,
          true
        );
        if (a.appointment.userId !== s.locals.userId)
          fail(403, "Изменить пожелания может только владелец записи.");
        const [old] = await tx
          .select()
          .from(lifePlans)
          .where(eq(lifePlans.appointmentId, r.params.id))
          .limit(1)
          .for("update");
        if ((old?.version || 0) !== p.data.version)
          fail(
            409,
            "План уже изменён. Обновите раздел, чтобы не потерять изменения."
          );
        const { version, submit, consent, ...v } = p.data;
        const values = {
          ...v,
          weekdays: v.weekdays,
          status: submit ? ("submitted" as const) : ("draft" as const),
          version: version + 1,
          allocations: [],
          reviewedStepsHash: null,
          reviewedAt: null,
          reviewerName: null,
          reviewNote: null,
          submittedAt: submit ? new Date() : null,
        };
        if (old)
          await tx
            .update(lifePlans)
            .set(values)
            .where(eq(lifePlans.id, old.id));
        else
          await tx
            .insert(lifePlans)
            .values({
              id: randomUUID(),
              appointmentId: r.params.id,
              userId: s.locals.userId,
              ...values,
            });
      });
      s.json({ ok: true });
    })
  );
  app.post(
    "/api/life-plan/:id/review",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = lifeReview.safeParse(r.body);
      if (!p.success) {
        s.status(400).json({
          error: "Проверьте решение, пояснение и подтверждение.",
        });
        return;
      }
      const d = await db();
      await d.transaction(async tx => {
        const a = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          true,
          true
        );
        const [plan] = await tx
          .select()
          .from(lifePlans)
          .where(eq(lifePlans.appointmentId, r.params.id))
          .limit(1)
          .for("update");
        if (!plan || plan.status === "draft")
          fail(409, "Пациент ещё не отправил пожелания на согласование.");
        if (plan.version !== p.data.version)
          fail(409, "Пациент изменил пожелания. Сначала обновите раздел.");
        const items = await steps(tx, r.params.id);
        if (lifeStepsHash(items) !== p.data.stepsHash)
          fail(409, "Этапы или цены изменились. Обновите раздел.");
        const ids = p.data.allocations.map(i => i.itemId);
        if (
          new Set(ids).size !== ids.length ||
          ids.some(
            id => !items.some((i: any) => i.id === id && i.state !== "done")
          )
        )
          fail(
            400,
            "Выберите только актуальные незавершённые этапы этого визита."
          );
        const [staff] = await tx
          .select()
          .from(clinicalStaff)
          .where(
            and(
              eq(clinicalStaff.userId, s.locals.userId),
              eq(clinicalStaff.clinicId, a.appointment.clinicId)
            )
          )
          .limit(1);
        await tx
          .update(lifePlans)
          .set({
            status: p.data.decision,
            allocations:
              p.data.decision === "reviewed" ? p.data.allocations : [],
            reviewNote: p.data.note,
            reviewerName: staff?.verifiedName || "Врач клиники",
            reviewedAt: new Date(),
            reviewedStepsHash: p.data.stepsHash,
            version: plan.version + 1,
          })
          .where(eq(lifePlans.id, plan.id));
      });
      s.json({ ok: true });
    })
  );
  app.delete(
    "/api/life-plan/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      const d = await db();
      await d.transaction(async tx => {
        const a = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          false,
          true
        );
        if (a.appointment.userId !== s.locals.userId)
          fail(403, "Удалить личные пожелания может только владелец записи.");
        await tx
          .delete(lifePlans)
          .where(
            and(
              eq(lifePlans.appointmentId, r.params.id),
              eq(lifePlans.userId, s.locals.userId)
            )
          );
      });
      s.json({ ok: true });
    })
  );
}
