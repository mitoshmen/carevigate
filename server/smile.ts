import type { Express, Request, Response } from "express";
import { and, eq, desc, isNull } from "drizzle-orm";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { authenticated, db, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { clinicalAccess } from "./clinicalWorkflow";
import {
  smileItems,
  smileChecks,
  appointmentRequests,
  clinicalStaff,
  socialUsers,
} from "../drizzle/schema";
export const toothNumbers = [
  ...Array.from({ length: 4 }, (_, q) =>
    Array.from({ length: 8 }, (_, i) => (q + 1) * 10 + i + 1)
  ).flat(),
  ...Array.from({ length: 4 }, (_, q) =>
    Array.from({ length: 5 }, (_, i) => (q + 5) * 10 + i + 1)
  ).flat(),
];
const tooth = z
  .number()
  .int()
  .refine(n => toothNumbers.includes(n))
  .nullable();
const text = (n: number) =>
  z
    .string()
    .trim()
    .max(n)
    .refine(
      x =>
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e]/.test(x)
    );
const planDate = z
  .string()
  .regex(/^20\d{2}-\d{2}-\d{2}$/)
  .refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v))
  .nullable();
const base = z.object({
  tooth,
  label: text(160).refine(s => s.length > 0),
  body: text(2000),
});
export const personalSmileInput = base
  .extend({
    kind: z.enum(["note", "routine"]),
    appointmentId: z.string().uuid().nullable(),
    consent: z.literal(true),
  })
  .strict();
export const clinicalSmileInput = base
  .extend({
    kind: z.enum(["step", "routine"]),
    priceKzt: z.number().int().min(0).max(10000000).nullable(),
    state: z.enum(["planned", "in_progress", "done"]),
    dueDate: planDate.optional(),
    // A course: the same stage several times, a fixed number of days apart.
    repeat: z.object({ count: z.number().int().min(2).max(12), everyDays: z.number().int().min(1).max(366) }).strict().optional(),
  })
  .strict()
  .refine(p => p.kind === "step" || (p.priceKzt === null && !p.dueDate && !p.repeat))
  .refine(p => !p.repeat || (!!p.dueDate && p.label.length <= 150));
/** One row per stage; a course becomes "label 1/6", "label 2/6"… with its dates. */
export function planStages(p: z.infer<typeof clinicalSmileInput>) {
  const { repeat, dueDate = null, ...stage } = p;
  if (!repeat) return [{ ...stage, dueDate }];
  return Array.from({ length: repeat.count }, (_, i) => ({
    ...stage,
    label: `${stage.label} ${i + 1}/${repeat.count}`,
    state: i ? ("planned" as const) : stage.state,
    dueDate: new Date(Date.parse(dueDate!) + i * repeat.everyDays * 86400000).toISOString().slice(0, 10),
  }));
}
const fail = (status: number, message: string): never => {
  throw Object.assign(Error(message), { status });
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
function parse<T>(schema: z.ZodType<T>, r: Request, s: Response) {
  const p = schema.safeParse(r.body);
  if (!p.success) {
    s.status(400).json({
      error: "Проверьте поля: название, дату, стоимость, номер зуба и согласие. Для курса нужны дата первого этапа, от 2 до 12 повторов и промежуток до 366 дней.",
    });
    return null;
  }
  return p.data;
}
export const smileToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
async function author(user: string, clinic: string, d: any) {
  const [m] = await d
    .select()
    .from(clinicalStaff)
    .where(
      and(
        eq(clinicalStaff.userId, user),
        eq(clinicalStaff.clinicId, clinic),
        eq(clinicalStaff.status, "verified")
      )
    )
    .limit(1);
  if (!m?.verifiedName) fail(403, "Нужна проверенная связь врача с клиникой.");
  return m.verifiedName as string;
}
export function registerSmileRoutes(app: Express) {
  app.use("/api/smile", authenticated);
  app.get(
    "/api/smile",
    safe(async (_r, s) => {
      const d = await db();
      s.json({
        today: smileToday(),
        items: await d
          .select()
          .from(smileItems)
          .where(eq(smileItems.userId, s.locals.userId))
          .orderBy(desc(smileItems.updatedAt))
          .limit(200),
        checks: await d
          .select()
          .from(smileChecks)
          .where(
            and(
              eq(smileChecks.userId, s.locals.userId),
              eq(smileChecks.date, smileToday())
            )
          ),
        appointments: await d
          .select({
            id: appointmentRequests.id,
            clinicName: appointmentRequests.clinicName,
            name: appointmentRequests.name,
            confirmedDate: appointmentRequests.confirmedDate,
            confirmedTime: appointmentRequests.confirmedTime,
            requestedDate: appointmentRequests.requestedDate,
            requestedTime: appointmentRequests.requestedTime,
          })
          .from(appointmentRequests)
          .where(eq(appointmentRequests.userId, s.locals.userId))
          .orderBy(desc(appointmentRequests.createdAt))
          .limit(100),
      });
    })
  );
  app.get(
    "/api/smile/appointments/:id",
    safe(async (r, s) => {
      const d = await db(),
        a = await clinicalAccess(s.locals.userId, r.params.id, d);
      s.json({
        today: smileToday(),
        role: a.role,
        appointment: a.appointment,
        items: await d
          .select()
          .from(smileItems)
          .where(eq(smileItems.appointmentId, r.params.id))
          .orderBy(desc(smileItems.updatedAt))
          .limit(200),
      });
    })
  );
  app.post(
    "/api/smile/personal",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(personalSmileInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        await tx
          .select()
          .from(socialUsers)
          .where(eq(socialUsers.id, s.locals.userId))
          .for("update");
        if (p.appointmentId) {
          const a = await clinicalAccess(
            s.locals.userId,
            p.appointmentId,
            tx,
            false,
            true
          );
          if (a.appointment.userId !== s.locals.userId)
            fail(403, "Это не ваш визит.");
        }
        const all = await tx
          .select({ id: smileItems.id })
          .from(smileItems)
          .where(eq(smileItems.userId, s.locals.userId))
          .limit(200);
        if (all.length >= 200)
          fail(409, "У вас уже 200 записей. Удалите ненужную личную запись.");
        await tx
          .insert(smileItems)
          .values({
            id,
            userId: s.locals.userId,
            appointmentId: p.appointmentId,
            kind: p.kind,
            source: "patient",
            tooth: p.tooth,
            label: p.label,
            body: p.body,
          });
      });
      s.status(201).json({ id });
    })
  );
  app.post(
    "/api/smile/appointments/:id/staff",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(clinicalSmileInput, r, s);
      if (!p) return;
      const d = await db(),
        id = randomUUID();
      await d.transaction(async tx => {
        const { appointment: a } = await clinicalAccess(
          s.locals.userId,
          r.params.id,
          tx,
          true,
          true
        );
        const name = await author(s.locals.userId, a.clinicId, tx);
        const all = await tx
          .select({ id: smileItems.id })
          .from(smileItems)
          .where(eq(smileItems.appointmentId, a.id))
          .limit(100);
        const stages = planStages(p);
        if (all.length + stages.length > 100) fail(409, "Для этого визита можно хранить до 100 записей.");
        await tx.insert(smileItems).values(
          stages.map((stage, i) => ({
            ...stage,
            id: i ? randomUUID() : id,
            userId: a.userId,
            appointmentId: a.id,
            source: "doctor" as const,
            authorId: s.locals.userId,
            authorName: name,
          }))
        );
      });
      s.status(201).json({ id });
    })
  );
  app.patch(
    "/api/smile/items/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(
        z
          .object({
            version: z.number().int().min(0),
            label: text(160).refine(s => s.length > 0),
            body: text(2000),
            priceKzt: z.number().int().min(0).max(10000000).nullable(),
            state: z.enum(["planned", "in_progress", "done"]),
            dueDate: planDate.optional(),
          })
          .strict(),
        r,
        s
      );
      if (!p) return;
      const d = await db();
      await d.transaction(async tx => {
        const [item] = await tx
          .select()
          .from(smileItems)
          .where(eq(smileItems.id, r.params.id))
          .limit(1);
        if (!item) fail(404, "Запись недоступна.");
        let name: string | null = null;
        if (item.source === "doctor") {
          if (!item.appointmentId) fail(403, "Нет доступа.");
          const a = await clinicalAccess(
            s.locals.userId,
            item.appointmentId!,
            tx,
            true,
            true
          );
          name = await author(s.locals.userId, a.appointment.clinicId, tx);
        } else if (item.userId !== s.locals.userId)
          fail(404, "Запись недоступна.");
        if (item.kind !== "step" && p.priceKzt !== null)
          fail(400, "Цена задаётся только этапу лечения.");
        if (item.kind !== "step" && p.dueDate)
          fail(400, "Дата задаётся только этапу лечения.");
        const result = await tx
          .update(smileItems)
          .set({
            label: p.label,
            body: p.body,
            priceKzt: p.priceKzt,
            state: item.kind === "step" ? p.state : "planned",
            // Absent on a page loaded before the update: the date stays as it was.
            ...(p.dueDate !== undefined ? { dueDate: p.dueDate } : {}),
            version: item.version + 1,
            ...(name ? { authorId: s.locals.userId, authorName: name } : {}),
          })
          .where(
            and(eq(smileItems.id, item.id), eq(smileItems.version, p.version))
          );
        if ((result[0] as any).affectedRows !== 1)
          fail(409, "Запись уже изменена. Обновите раздел.");
      });
      s.json({ ok: true });
    })
  );
  app.delete(
    "/api/smile/items/:id",
    requireSameOrigin,
    safe(async (r, s) => {
      const d = await db(),
        [item] = await d
          .select()
          .from(smileItems)
          .where(eq(smileItems.id, r.params.id))
          .limit(1);
      if (!item) fail(404, "Запись недоступна.");
      if (item.source === "doctor") {
        const a = await clinicalAccess(
          s.locals.userId,
          item.appointmentId!,
          d,
          true
        );
        await author(s.locals.userId, a.appointment.clinicId, d);
      } else if (item.userId !== s.locals.userId)
        fail(404, "Запись недоступна.");
      await d.delete(smileItems).where(eq(smileItems.id, item.id));
      s.json({ ok: true });
    })
  );
  app.put(
    "/api/smile/routines/:id/check",
    requireSameOrigin,
    safe(async (r, s) => {
      const p = parse(z.object({ checked: z.boolean() }).strict(), r, s);
      if (!p) return;
      const d = await db(),
        [item] = await d
          .select()
          .from(smileItems)
          .where(
            and(
              eq(smileItems.id, r.params.id),
              eq(smileItems.userId, s.locals.userId),
              eq(smileItems.kind, "routine")
            )
          )
          .limit(1);
      if (!item) fail(404, "Задача недоступна.");
      await d
        .insert(smileChecks)
        .values({
          id: randomUUID(),
          itemId: item.id,
          userId: s.locals.userId,
          date: smileToday(),
          checked: p.checked,
        })
        .onDuplicateKeyUpdate({ set: { checked: p.checked } });
      s.json({ ok: true, date: smileToday() });
    })
  );
}
