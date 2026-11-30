import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID, randomBytes } from "node:crypto";
import { and, eq, asc, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, authenticated, guard } from "./appointments";
import { requireSameOrigin } from "./socialAuth";
import { verifiedStaff } from "./clinicalWorkflow";
import {
  hospitalProfiles,
  hospitalQueue,
  bookingClinics,
  appointmentRequests,
} from "../drizzle/schema";
import { queueAhead, checkInWindow } from "../shared/hospital-routing";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(s => !/[\p{Cc}\p{Cf}]/u.test(s));
const node = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
    label: text(100),
    floor: z.number().int().min(-5).max(100),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    kind: z.enum([
      "entrance",
      "reception",
      "room",
      "lift",
      "stairs",
      "corridor",
    ]),
  })
  .strict();
export const hospitalMapInput = z
  .object({
    nodes: z.array(node).min(2).max(200),
    zones:z.array(z.object({floor:node.shape.floor,label:text(100),tone:z.enum(["mint","blue","lavender","neutral"]),points:z.array(z.tuple([node.shape.x,node.shape.y])).min(3).max(32)}).strict()).max(80).optional(),
    areas: z.array(z.object({floor:node.shape.floor,x:node.shape.x,y:node.shape.y,w:z.number().positive().max(100),h:z.number().positive().max(100),label:text(100),tone:z.enum(["mint","blue","lavender","neutral"]),door:z.number().min(0).max(100).optional()}).strict()).max(200).optional(),
    edges: z
      .array(
        z
          .object({
            from: node.shape.id,
            to: node.shape.id,
            meters: z.number().positive().max(5000),
            stairs: z.boolean(),
            closed: z.boolean().optional(),
          })
          .strict()
      )
      .min(1)
      .max(600),
  })
  .strict()
  .superRefine((m, ctx) => {
    for(const zone of m.zones||[])if(!m.nodes.some(n=>n.floor===zone.floor))ctx.addIssue({code:"custom",message:"Неизвестный этаж зоны"});
    for(const a of m.areas||[]) {
      if(a.x+a.w>100||a.y+a.h>100||!m.nodes.some(n=>n.floor===a.floor)||a.door!==undefined&&(a.door<a.x+4||a.door>a.x+a.w-4))ctx.addIssue({code:"custom",message:"Проверьте границы помещений, этаж и положение двери"});
    }
    const ids = new Set(m.nodes.map(n => n.id)),
      pairs = new Set<string>();
    if (ids.size !== m.nodes.length)
      ctx.addIssue({ code: "custom", message: "Повторяющиеся точки" });
    for (const e of m.edges) {
      const a = m.nodes.find(n => n.id === e.from),
        b = m.nodes.find(n => n.id === e.to),
        key = [e.from, e.to].sort().join("|");
      if (
        !ids.has(e.from) ||
        !ids.has(e.to) ||
        e.from === e.to ||
        pairs.has(key)
      )
        ctx.addIssue({ code: "custom", message: "Проверьте соединения" });
      if (
        a &&
        b &&
        a.floor !== b.floor &&
        !(
          (a.kind === "lift" && b.kind === "lift" && !e.stairs) ||
          (a.kind === "stairs" && b.kind === "stairs" && e.stairs)
        )
      )
        ctx.addIssue({
          code: "custom",
          message: "Между этажами нужны лифт или лестница",
        });
      if ((a?.kind === "stairs" || b?.kind === "stairs") && !e.stairs)
        ctx.addIssue({ code: "custom", message: "Отметьте лестницу" });
      pairs.add(key);
    }
  });
export const hospitalInput = z
  .object({
    kind: z.enum(["hospital", "clinic", "oncology"]),
    queueEnabled: z.boolean(),
    remoteQueueEnabled: z.boolean().default(false),
    checkInBefore: z.number().int().min(0).max(240).default(60),
    checkInAfter: z.number().int().min(15).max(360).default(120),
    published: z.boolean(),
    map: hospitalMapInput.nullable(),
    verifiedByStaff: z.boolean(),
  })
  .strict()
  .refine(v => !v.published || (v.map !== null && v.verifiedByStaff), {
    message: "Для публикации нужна проверенная схема",
  }).refine(v=>!v.remoteQueueEnabled||v.queueEnabled,{message:"Сначала включите электронную очередь"});
export const queueTransitionInput = z
  .object({
    status: z.enum(["arrived", "called", "completed", "skipped", "cancelled"]),
    priority: z.number().int().min(0).max(5).optional(),
    destination: node.shape.id.optional(),
  })
  .strict();
export function canMoveQueue(from: string, to: string) {
  return (
    (
      {
        waiting: ["arrived", "called", "skipped", "cancelled"],
        called: ["completed", "skipped", "cancelled"],
        skipped: [],
        completed: [],
        cancelled: [],
      } as Record<string, string[]>
    )[from]?.includes(to) || false
  );
}
export const hospitalToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const idInput = z.string().uuid();
type ReadDatabase = Pick<Awaited<ReturnType<typeof db>>, "select">;
async function activeClinic(clinicId: string, d: ReadDatabase) {
  const [c] = await d
    .select()
    .from(bookingClinics)
    .where(
      and(
        eq(bookingClinics.id, clinicId),
        eq(bookingClinics.active, true),
        eq(bookingClinics.agreementConfirmed, true)
      )
    )
    .limit(1);
  return c;
}
async function currentQueue(clinicId: string, d: ReadDatabase) {
  const rows = await d
    .select({
      id: hospitalQueue.id,
      appointmentId: hospitalQueue.appointmentId,
      ticket: hospitalQueue.ticket,
      status: hospitalQueue.status,
      priority: hospitalQueue.priority,
      visitDate: hospitalQueue.visitDate,
      visitTime: hospitalQueue.visitTime,
      createdAt: hospitalQueue.createdAt,
      destination: hospitalQueue.destination,
      arrivedAt: hospitalQueue.arrivedAt,
      confirmedDate: appointmentRequests.confirmedDate,
      confirmedTime: appointmentRequests.confirmedTime,
      appointmentStatus: appointmentRequests.status,
    })
    .from(hospitalQueue)
    .innerJoin(
      appointmentRequests,
      eq(hospitalQueue.appointmentId, appointmentRequests.id)
    )
    .where(
      and(
        eq(hospitalQueue.clinicId, clinicId),
        eq(hospitalQueue.visitDate, hospitalToday())
      )
    );
  return rows.filter(
    q =>
      (q.appointmentStatus === "confirmed" ||
        (q.appointmentStatus === "completed" && q.status === "completed")) &&
      q.confirmedDate === q.visitDate &&
      q.confirmedTime === q.visitTime
  );
}
export function registerHospitalRoutes(app: Express) {
  app.use("/api/hospitals", (_r, s, n) => {
    s.set("Cache-Control", "no-store");
    n();
  });
  app.get(
    "/api/hospitals",
    guard(async (_r, s) => {
      const rows = await (
        await db()
      )
        .select({
          id: bookingClinics.id,
          name: bookingClinics.name,
          address: bookingClinics.address,
          phone: bookingClinics.phone,
          kind: hospitalProfiles.kind,
          queueEnabled: hospitalProfiles.queueEnabled,
          remoteQueueEnabled: hospitalProfiles.remoteQueueEnabled,
          checkInBefore: hospitalProfiles.checkInBefore,
          checkInAfter: hospitalProfiles.checkInAfter,
          mapPublished: hospitalProfiles.published,
        })
        .from(hospitalProfiles)
        .innerJoin(
          bookingClinics,
          eq(bookingClinics.id, hospitalProfiles.clinicId)
        )
        .where(
          and(
            eq(bookingClinics.active, true),
            eq(bookingClinics.agreementConfirmed, true)
          )
        );
      s.json({ hospitals: rows });
    })
  );
  app.get(
    "/api/hospitals/:id/map",
    guard(async (r, s) => {
      if (!idInput.safeParse(r.params.id).success) {
        s.status(400).json({ error: "Неверный идентификатор." });
        return;
      }
      const d = await db();
      if (!(await activeClinic(r.params.id, d))) {
        s.status(404).json({ error: "Больница не подключена." });
        return;
      }
      const [p] = await d
        .select()
        .from(hospitalProfiles)
        .where(
          and(
            eq(hospitalProfiles.clinicId, r.params.id),
            eq(hospitalProfiles.published, true)
          )
        )
        .limit(1);
      if (!p?.map) {
        s.status(404).json({
          error: "Проверенная схема ещё не опубликована больницей.",
        });
        return;
      }
      s.json({ map: p.map, verifiedAt: p.verifiedAt, updatedAt: p.updatedAt });
    })
  );
  app.get(
    "/api/hospitals/my/queue",
    authenticated,
    guard(async (_r, s) => {
      const d = await db(),
        own = await d
          .select()
          .from(hospitalQueue)
          .where(
            and(
              eq(hospitalQueue.userId, s.locals.userId),
              eq(hospitalQueue.visitDate, hospitalToday())
            )
          );
      const tickets = [];
      for (const q of own) {
        const rows = await currentQueue(q.clinicId, d);
        const valid = rows.find(x => x.id === q.id);
        if (!valid) continue;
        const { ahead } = queueAhead(rows.filter(x=>x.arrivedAt||x.status!=="waiting"), q.id);
        let destinationLabel: string | null = null;
        if (q.destination) {
          const [profile] = await d
            .select({
              published: hospitalProfiles.published,
              map: hospitalProfiles.map,
            })
            .from(hospitalProfiles)
            .where(eq(hospitalProfiles.clinicId, q.clinicId))
            .limit(1);
          destinationLabel = profile?.published
            ? profile.map?.nodes.find(n => n.id === q.destination)?.label ||
              null
            : null;
        }
        tickets.push({
          ...q,
          destinationLabel,
          ahead: ahead < 0 ? null : ahead,
        });
      }
      s.json({ tickets });
    })
  );
  app.post(
    "/api/hospitals/check-in",
    requireSameOrigin,
    authenticated,
    guard(async (r, s) => {
      const input = z
        .object({ appointmentId: idInput, consent: z.literal(true), mode:z.enum(["online","arrival"]).default("arrival") })
        .strict()
        .safeParse(r.body);
      if (!input.success) {
        s.status(400).json({
          error: "Выберите запись и подтвердите прибытие.",
        });
        return;
      }
      const d = await db();
      const result = await d.transaction(async tx => {
        const [a] = await tx
          .select()
          .from(appointmentRequests)
          .where(
            and(
              eq(appointmentRequests.id, input.data.appointmentId),
              eq(appointmentRequests.userId, s.locals.userId)
            )
          )
          .limit(1)
          .for("update");
        if (
          !a ||
          a.status !== "confirmed" ||
          a.confirmedDate !== hospitalToday() ||
          !a.confirmedTime
        )
          return {
            error:
              "Отметить прибытие можно только по подтверждённой записи на сегодня.",
          };
        if (!(await activeClinic(a.clinicId, tx)))
          return { error: "Больница не подключена." };
        const [p] = await tx
          .select()
          .from(hospitalProfiles)
          .where(eq(hospitalProfiles.clinicId, a.clinicId))
          .limit(1)
          .for("update");
        if (!p?.queueEnabled)
          return { error: "Больница ещё не включила электронную очередь." };
        const [old] = await tx
          .select()
          .from(hospitalQueue)
          .where(eq(hospitalQueue.appointmentId, a.id))
          .limit(1);
        const remote=input.data.mode==='online';
        if(remote&&!p.remoteQueueEnabled)return {error:'Клиника не включила получение талона онлайн. Отметьте прибытие на месте.'};
        if(old&&old.visitDate===a.confirmedDate&&old.visitTime===a.confirmedTime&&(old.arrivedAt||old.status!=='waiting'))return {ticket:old};
        const window=checkInWindow(a,p.checkInBefore,p.checkInAfter);
        if(window.state==='late'||(!remote&&window.state!=='open'))return {error:'Сейчас отметка недоступна. Проверьте время записи или обратитесь в регистратуру.'};
        if(old&&old.visitDate===a.confirmedDate&&old.visitTime===a.confirmedTime){
          if(!remote&&!old.arrivedAt&&old.status==='waiting'){const arrivedAt=new Date();await tx.update(hospitalQueue).set({arrivedAt}).where(eq(hospitalQueue.id,old.id));return {ticket:{...old,arrivedAt}};}
          return {ticket:old};
        }
        const ticket = {
          id: old?.id || randomUUID(),
          appointmentId: a.id,
          userId: s.locals.userId,
          clinicId: a.clinicId,
          ticket: "EQ-" + randomBytes(4).toString("hex").toUpperCase(),
          status: "waiting" as const,
          priority: 0,
          visitDate: a.confirmedDate,
          visitTime: a.confirmedTime,
          destination: null,
          arrivedAt:remote?null:new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        if (old)
          await tx
            .update(hospitalQueue)
            .set(ticket)
            .where(eq(hospitalQueue.id, old.id));
        else await tx.insert(hospitalQueue).values(ticket);
        return { ticket };
      });
      if ("error" in result) {
        s.status(409).json(result);
        return;
      }
      s.json(result);
    })
  );
  app.post(
    "/api/hospitals/queue/:id/cancel",
    requireSameOrigin,
    authenticated,
    guard(async (r, s) => {
      await (
        await db()
      )
        .update(hospitalQueue)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(hospitalQueue.id, r.params.id),
            eq(hospitalQueue.userId, s.locals.userId),
            inArray(hospitalQueue.status, ["waiting", "called"])
          )
        );
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/hospitals/:id/staff-queue",
    authenticated,
    guard(async (r, s) => {
      if (!(await verifiedStaff(s.locals.userId, r.params.id))) {
        s.status(403).json({
          error: "Нужен подтверждённый доступ к этой клинике.",
        });
        return;
      }
      s.json({ queue: await currentQueue(r.params.id, await db()) });
    })
  );
  app.post(
    "/api/hospitals/:id/queue/:ticket/transition",
    requireSameOrigin,
    authenticated,
    guard(async (r, s) => {
      if (!(await verifiedStaff(s.locals.userId, r.params.id))) {
        s.status(403).json({
          error: "Нужен подтверждённый доступ к этой клинике.",
        });
        return;
      }
      await moveTicket(r, s, r.params.id, r.params.ticket, s.locals.userId);
    })
  );
}
async function moveTicket(
  r: Request,
  s: Response,
  clinicId: string,
  ticketId: string,
  actor: string
) {
  const input = queueTransitionInput.safeParse(r.body);
  if (!input.success) {
    s.status(400).json({ error: "Проверьте статус и кабинет." });
    return;
  }
  const result = await (
    await db()
  ).transaction(async tx => {
    const [p] = await tx
      .select()
      .from(hospitalProfiles)
      .where(eq(hospitalProfiles.clinicId, clinicId))
      .limit(1)
      .for("update");
    if (!p) return "Больница не настроена.";
    const [q] = await tx
      .select()
      .from(hospitalQueue)
      .where(
        and(
          eq(hospitalQueue.id, ticketId),
          eq(hospitalQueue.clinicId, clinicId)
        )
      )
      .limit(1)
      .for("update");
    if (!q || !canMoveQueue(q.status, input.data.status))
      return "Статус уже изменился. Обновите очередь.";
    if (!(await currentQueue(clinicId, tx)).some(x => x.id === q.id))
      return "Запись отменена, перенесена или устарела.";
    if(input.data.status==='arrived'){
      await tx.update(hospitalQueue).set({arrivedAt:q.arrivedAt||new Date(),lastActor:actor}).where(eq(hospitalQueue.id,q.id));return null;
    }
    if (
      input.data.destination &&
      (!p.published || !p.map?.nodes.some(n => n.id === input.data.destination))
    )
      return "Кабинет не найден на опубликованной схеме.";
    if (input.data.status === "called" && !q.arrivedAt) return "Пациент ещё не подтвердил прибытие в клинику.";
    if (input.data.status === "called") {
      const others = (await currentQueue(clinicId, tx)).some(
        x =>
          x.id !== q.id &&
          x.status === "called" &&
          x.destination === (input.data.destination || null)
      );
      if (others)
        return "В этот кабинет уже приглашён пациент. Завершите его талон.";
    }
    await tx
      .update(hospitalQueue)
      .set({ ...input.data, status:input.data.status, lastActor: actor })
      .where(eq(hospitalQueue.id, q.id));
    return null;
  });
  if (result) {
    s.status(409).json({ error: result });
    return;
  }
  s.json({ ok: true });
}
export function registerHospitalOwner(
  app: Express,
  authorized: (r: Request) => boolean,
  sameOrigin: (r: Request, s: Response) => boolean
) {
  const owner = (r: Request, s: Response, n: NextFunction) => {
    s.set("Cache-Control", "no-store");
    if (!authorized(r)) {
      s.status(401).json({ error: "Войдите в панель владельца." });
      return;
    }
    n();
  };
  app.get(
    "/api/owner/hospitals",
    owner,
    guard(async (_r, s) => {
      const d = await db();
      s.json({
        clinics: await d.select().from(bookingClinics),
        profiles: await d.select().from(hospitalProfiles),
      });
    })
  );
  app.put(
    "/api/owner/hospitals/:id",
    owner,
    guard(async (r, s) => {
      if (!sameOrigin(r, s)) return;
      const v = hospitalInput.safeParse(r.body);
      if (!idInput.safeParse(r.params.id).success || !v.success) {
        s.status(400).json({
          error:
            "Проверьте схему: уникальные точки, соединения, этажи и подтверждение проверки.",
        });
        return;
      }
      const d = await db(),
        [c] = await d
          .select()
          .from(bookingClinics)
          .where(eq(bookingClinics.id, r.params.id))
          .limit(1);
      if (!c || !c.agreementConfirmed) {
        s.status(409).json({
          error: "Сначала подключите клинику с её согласием.",
        });
        return;
      }
      const { verifiedByStaff, ...data } = v.data;
      const value = {
        clinicId: c.id,
        ...data,
        verifiedAt: verifiedByStaff ? new Date() : null,
      };
      await d
        .insert(hospitalProfiles)
        .values(value)
        .onDuplicateKeyUpdate({ set: value });
      s.json({ ok: true });
    })
  );
  app.get(
    "/api/owner/hospitals/:id/queue",
    owner,
    guard(async (r, s) => {
      const rows = await currentQueue(r.params.id, await db());
      s.json({
        queue: rows,
        metrics: {
          checkedIn: rows.length,
          waiting: rows.filter(x => x.status === "waiting").length,
          completed: rows.filter(x => x.status === "completed").length,
          skipped: rows.filter(x => x.status === "skipped").length,
        },
      });
    })
  );
  app.post(
    "/api/owner/hospitals/:id/queue/:ticket/transition",
    owner,
    guard(async (r, s) => {
      if (!sameOrigin(r, s)) return;
      await moveTicket(r, s, r.params.id, r.params.ticket, "owner");
    })
  );
}
