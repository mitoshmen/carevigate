import type { Express, Request, Response, NextFunction } from "express";
import { eq, desc, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, guard } from "./appointments";
import {
  socialUsers,
  socialProfiles,
  clinicalStaff,
  roleAudit,
} from "../drizzle/schema";
export function registerOwnerUsers(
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
    "/api/owner/users",
    owner,
    guard(async (r, s) => {
      const query =
          typeof r.query.q === "string" ? r.query.q.trim().slice(0, 80) : "",
        d = await db();
      s.json({
        users: await d
          .select({
            id: socialUsers.id,
            name: socialProfiles.name,
            role: socialProfiles.role,
            createdAt: socialUsers.createdAt,
          })
          .from(socialUsers)
          .leftJoin(socialProfiles, eq(socialProfiles.userId, socialUsers.id))
          .where(
            query
              ? or(
                  // Lower-cased on both sides: TiDB compares text case-sensitively.
                  sql`lower(${socialProfiles.name}) like ${"%" + query.toLowerCase().replace(/[\\%_]/g, c => "\\" + c) + "%"}`,
                  eq(socialUsers.id, query)
                )
              : undefined
          )
          .orderBy(desc(socialUsers.createdAt))
          .limit(100),
        audit: await d
          .select()
          .from(roleAudit)
          .orderBy(desc(roleAudit.createdAt))
          .limit(50),
      });
    })
  );
  app.put(
    "/api/owner/users/:id/role",
    owner,
    guard(async (r, s) => {
      if (!sameOrigin(r, s)) return;
      const p = z
        .object({
          role: z.enum(["patient", "doctor"]),
          reason: z.string().trim().min(3).max(300),
          confirmed: z.literal(true),
        })
        .strict()
        .safeParse(r.body);
      if (!p.success) {
        s.status(400).json({
          error: "Выберите роль, причину изменения и подтверждение.",
        });
        return;
      }
      const d = await db();
      let found = true;
      await d.transaction(async tx => {
        const [user] = await tx
          .select()
          .from(socialUsers)
          .where(eq(socialUsers.id, r.params.id))
          .limit(1)
          .for("update");
        const [profile] = await tx
          .select()
          .from(socialProfiles)
          .where(eq(socialProfiles.userId, r.params.id))
          .limit(1)
          .for("update");
        if (!user || !profile) {
          found = false;
          return;
        }
        if (profile.role === p.data.role) return;
        await tx
          .update(socialProfiles)
          .set({ role: p.data.role, roleLocked: true })
          .where(eq(socialProfiles.userId, user.id));
        if (p.data.role === "patient")
          await tx
            .update(clinicalStaff)
            .set({ status: "revoked", verifiedAt: null, verifiedName: null })
            .where(eq(clinicalStaff.userId, user.id));
        await tx
          .insert(roleAudit)
          .values({
            id: randomUUID(),
            userId: user.id,
            fromRole: profile.role,
            toRole: p.data.role,
            reason: p.data.reason,
          });
      });
      if (!found) {
        s.status(404).json({
          error: "Профиль ещё не заполнен или аккаунт не найден.",
        });
        return;
      }
      s.json({ ok: true });
    })
  );
}
