import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import { and, desc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { emailLoginCodes, socialIdentities, socialProfiles, socialUsers } from "../drizzle/schema";
import { getDb } from "./db";
import { loginCodeEmail, validEmail } from "./notifications";
import { refreshResendKey, resendApiKey, resendFrom } from "./resendSettings";
import { createApiLimiter } from "./security";
import { createSession, requireSameOrigin } from "./socialAuth";

/**
 * Sign-up and sign-in with a 6-digit code sent by email: no password to store,
 * forget or steal. The code proves the address, so an account that already
 * signed in with Google under the same verified address is the same account.
 */
const CODE_TTL_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PER_ADDRESS_A_DAY = 10;
/** The free email plan sends 100 a day, shared with booking reminders. */
const ALL_A_DAY = 60;
const MAX_TRIES = 5;

export type Language = "ru" | "kk" | "en";
export type Registration = {
  firstName: string;
  lastName: string;
  phone: string | null;
  city: string | null;
  role: "patient" | "doctor";
  language: Language;
};

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return validEmail(email) ? email : null;
}

/** null: nothing entered. undefined: entered, but not a phone number. */
export function normalizePhone(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > 30 || /[^\d\s()+-]/.test(value)) return undefined;
  const text = value.trim(),
    digits = text.replace(/\D/g, "");
  if (!digits || (text.startsWith("+7") && digits === "7")) return null;
  if (text.startsWith("+")) {
    if (digits.startsWith("7")) return digits.length === 11 ? "+" + digits : undefined;
    return digits.length >= 8 && digits.length <= 15 ? "+" + digits : undefined;
  }
  if (digits.length === 11 && /^[78]/.test(digits)) return "+7" + digits.slice(1);
  return digits.length === 10 ? "+7" + digits : undefined;
}

function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  return text && text.length <= max && /\p{L}/u.test(text) && !/[\p{Cc}\p{Cf}<>]/u.test(text) ? text : null;
}

export function parseRegistration(body: unknown): Registration | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const firstName = cleanName(b.firstName, 40),
    lastName = cleanName(b.lastName, 39),
    phone = normalizePhone(b.phone),
    cityText = typeof b.city === "string" ? b.city.trim() : "",
    city = cityText ? cleanName(cityText, 80) : null;
  if (!firstName || !lastName || phone === undefined || (cityText && !city)) return null;
  if (!(b.role === "patient" || b.role === "doctor")) return null;
  if (!(b.language === "ru" || b.language === "kk" || b.language === "en")) return null;
  return { firstName, lastName, phone, city, role: b.role, language: b.language };
}

const fallbackSecret = randomBytes(32).toString("hex");
export const loginCodeHash = (email: string, code: string) =>
  createHmac("sha256", process.env.APP_SETTINGS_KEY || fallbackSecret)
    .update("login-code:" + email + ":" + code)
    .digest("hex");

const affected = (result: unknown) =>
  ((Array.isArray(result) ? result[0] : result) as { affectedRows?: number } | undefined)?.affectedRows ?? 0;

let dayStart = 0,
  sentToday = 0;

export async function emailSignInReady(): Promise<boolean> {
  if (!process.env.DATABASE_URL?.trim()) return false;
  await refreshResendKey();
  return Boolean(resendApiKey());
}

/** The account that owns this proven address, creating one for a new address. */
async function accountFor(email: string, fullName: string | null): Promise<{ userId: string; created: boolean }> {
  const db = (await getDb())!;
  const bySubject = () =>
    db
      .select()
      .from(socialIdentities)
      .where(and(eq(socialIdentities.provider, "email"), eq(socialIdentities.providerSubject, email)))
      .limit(1);
  const [own] = await bySubject();
  if (own) {
    await db.update(socialIdentities).set({ lastSignedIn: new Date() }).where(eq(socialIdentities.id, own.id));
    return { userId: own.userId, created: false };
  }
  // Only an address Google itself verified: an unverified one must never open someone's account.
  const [google] = await db
    .select()
    .from(socialIdentities)
    .where(
      and(
        eq(socialIdentities.provider, "google"),
        eq(socialIdentities.emailVerified, true),
        sql`lower(${socialIdentities.email}) = ${email}`
      )
    )
    .orderBy(desc(socialIdentities.lastSignedIn))
    .limit(1);
  const userId = google?.userId ?? randomUUID();
  try {
    await db.transaction(async tx => {
      if (!google) await tx.insert(socialUsers).values({ id: userId, displayName: fullName });
      await tx.insert(socialIdentities).values({
        userId,
        provider: "email",
        providerSubject: email,
        email,
        emailVerified: true,
        displayName: google ? google.displayName : fullName,
      });
    });
  } catch (error) {
    const [raced] = await bySubject();
    if (raced) return { userId: raced.userId, created: false };
    // The Google account already carries another email sign-in: keep it and just sign in.
    if (!google) throw error;
  }
  return { userId, created: !google };
}

async function saveRegistration(userId: string, data: Registration): Promise<void> {
  const db = (await getDb())!;
  const [profile] = await db.select().from(socialProfiles).where(eq(socialProfiles.userId, userId)).limit(1);
  if (!profile) {
    const name = `${data.firstName} ${data.lastName}`;
    await db.update(socialUsers).set({ displayName: name }).where(eq(socialUsers.id, userId));
    await db
      .insert(socialProfiles)
      .values({ userId, name, role: data.role, roleLocked: true, language: data.language, phone: data.phone, city: data.city });
    return;
  }
  // An existing account keeps its name and role; only empty contact details are filled in.
  await db
    .update(socialProfiles)
    .set({ phone: profile.phone ?? data.phone, city: profile.city ?? data.city })
    .where(eq(socialProfiles.userId, userId));
}

export function registerEmailAuthRoutes(app: Express): void {
  const codeLimiter = createApiLimiter({ limit: 10, windowMs: 10 * 60 * 1000, maxKeys: 10000 });

  app.post("/api/auth/email/code", requireSameOrigin, codeLimiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const fail = (status: number, code: string, error: string) => void res.status(status).json({ error, code });
    try {
      const email = normalizeEmail(req.body?.email);
      if (!email) return fail(400, "email", "Проверьте адрес почты.");
      const registering = req.body?.intent === "register";
      const data = registering ? parseRegistration(req.body) : null;
      if (registering && !data) return fail(400, "fields", "Проверьте имя, фамилию и телефон.");
      const db = await getDb();
      if (!db || !(await emailSignInReady())) return fail(503, "unavailable", "Вход по почте пока не подключён.");

      const now = Date.now();
      if (now - dayStart >= DAY_MS) {
        dayStart = now;
        sentToday = 0;
      }
      if (sentToday >= ALL_A_DAY) return fail(429, "daily", "Сегодня отправлено слишком много кодов. Войдите через Google или Telegram.");
      await db.delete(emailLoginCodes).where(lt(emailLoginCodes.sentAt, new Date(now - DAY_MS)));
      const [old] = await db.select().from(emailLoginCodes).where(eq(emailLoginCodes.email, email)).limit(1);
      // A used code (empty hash) does not hold up the next sign-in.
      if (old && old.codeHash && now - old.sentAt.getTime() < COOLDOWN_MS) return fail(429, "cooldown", "Код уже отправлен. Новый можно запросить через минуту.");
      if (old && old.sends >= PER_ADDRESS_A_DAY) return fail(429, "daily", "Слишком много кодов за сутки. Попробуйте завтра.");

      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      const values = {
        codeHash: loginCodeHash(email, code),
        expiresAt: new Date(now + CODE_TTL_MS),
        tries: 0,
        sends: (old?.sends ?? 0) + 1,
        sentAt: new Date(now),
        pending: data ? JSON.stringify(data) : null,
      };
      // Two requests at once: only one may take the slot and send a letter.
      let taken = 1;
      if (old) {
        taken = affected(
          await db
            .update(emailLoginCodes)
            .set(values)
            .where(and(eq(emailLoginCodes.email, email), eq(emailLoginCodes.codeHash, old.codeHash), eq(emailLoginCodes.sends, old.sends)))
        );
      } else {
        try {
          await db.insert(emailLoginCodes).values({ email, ...values });
        } catch {
          taken = 0;
        }
      }
      if (taken !== 1) return fail(429, "cooldown", "Код уже отправлен. Новый можно запросить через минуту.");

      const language: Language = req.body?.language === "kk" || req.body?.language === "en" ? req.body.language : "ru";
      sentToday++;
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + resendApiKey(), "Content-Type": "application/json" },
        body: JSON.stringify({ from: resendFrom(), to: [email], ...loginCodeEmail(code, language) }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (!sent?.ok) {
        console.warn("[EmailAuth] code_send_failed", sent?.status ?? "network");
        // Allow an immediate second attempt.
        await db.update(emailLoginCodes).set({ sentAt: new Date(now - COOLDOWN_MS) }).where(eq(emailLoginCodes.email, email));
        return fail(502, "send_failed", "Не удалось отправить письмо. Проверьте адрес и попробуйте позже.");
      }
      res.json({ ok: true });
    } catch (error) {
      console.warn("[EmailAuth] code_failed", error instanceof Error ? error.name : "unknown");
      fail(503, "unavailable", "Не удалось отправить код. Попробуйте позже.");
    }
  });

  app.post("/api/auth/email/verify", requireSameOrigin, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const fail = (status: number, code: string, error: string) => void res.status(status).json({ error, code });
    try {
      const email = normalizeEmail(req.body?.email);
      const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      if (!email || !/^\d{6}$/.test(code)) return fail(400, "wrong_code", "Введите 6 цифр из письма.");
      const db = await getDb();
      if (!db) return fail(503, "unavailable", "Вход временно недоступен.");
      // Count the attempt first, in one statement, so parallel guesses cannot exceed the limit.
      const counted = affected(
        await db
          .update(emailLoginCodes)
          .set({ tries: sql`${emailLoginCodes.tries} + 1` })
          .where(
            and(
              eq(emailLoginCodes.email, email),
              ne(emailLoginCodes.codeHash, ""),
              lt(emailLoginCodes.tries, MAX_TRIES),
              gt(emailLoginCodes.expiresAt, new Date())
            )
          )
      );
      if (counted !== 1) return fail(400, "expired", "Код устарел. Запросите новый.");
      const [row] = await db.select().from(emailLoginCodes).where(eq(emailLoginCodes.email, email)).limit(1);
      const want = Buffer.from(row.codeHash, "hex"),
        got = Buffer.from(loginCodeHash(email, code), "hex");
      if (want.length !== got.length || !timingSafeEqual(want, got)) return fail(400, "wrong_code", "Неверный код.");
      const used = affected(
        await db
          .update(emailLoginCodes)
          .set({ codeHash: "", pending: null })
          .where(and(eq(emailLoginCodes.email, email), eq(emailLoginCodes.codeHash, row.codeHash)))
      );
      if (used !== 1) return fail(400, "expired", "Код уже использован. Запросите новый.");

      const data = row.pending ? (JSON.parse(row.pending) as Registration) : null;
      const account = await accountFor(email, data ? `${data.firstName} ${data.lastName}` : null);
      if (data) await saveRegistration(account.userId, data);
      await createSession(account.userId, req, res);
      res.json({ status: "success", existing: Boolean(data) && !account.created });
    } catch (error) {
      console.warn("[EmailAuth] verify_failed", error instanceof Error ? error.name : "unknown");
      fail(503, "unavailable", "Не удалось войти. Попробуйте ещё раз.");
    }
  });
}
