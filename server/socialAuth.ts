import { createApiLimiter, isTrustedOrigin } from './security';
import {ownerPanelVisible} from './ownerVisibility';
import {cleanAvatar} from './profileAvatar';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { parse as parseCookieHeader } from "cookie";
import { and, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  emailLoginCodes,
  oauthAttempts,
  socialIdentities,
  socialSessions,
  socialUsers,
  socialProfiles,
  socialAvatars,
  type OAuthAttempt,
  type SocialIdentity,
} from "../drizzle/schema";
import { getDb } from "./db";
import { verifyTelegramWidget, telegramWidgetPage } from "./telegramWidget";

type Provider = "google" | "telegram";
// "email" identities are made by emailAuth.ts; only the OAuth providers have /start and /callback routes.
type Intent = "login" | "link" | "reauth";
type UserClaims = {
  sub: string;
  name?: string;
  email?: string;
  email_verified?: boolean | string;
  nonce?: string;
};

const SESSION_COOKIE = "dentalx_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_TTL_MS = 10 * 60 * 1000;
const REAUTH_WINDOW_MS = 5 * 60 * 1000;
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const TELEGRAM_JWKS = createRemoteJWKSet(new URL("https://oauth.telegram.org/.well-known/jwks.json"));
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TELEGRAM_AUTH_URL = "https://oauth.telegram.org/auth";
const TELEGRAM_TOKEN_URL = "https://oauth.telegram.org/token";
const TELEGRAM_SDK_STATE_COOKIE = "dentalx_telegram_sdk_state";
const authLimiter = createApiLimiter({limit:60, windowMs:10*60*1000, maxKeys:10000});
const PROVIDERS = new Set<Provider>(["google", "telegram"]);

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function randomUrlToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

function secureEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseProvider(value: unknown): Provider | null {
  return typeof value === "string" && PROVIDERS.has(value as Provider)
    ? (value as Provider)
    : null;
}

function parseIntent(value: unknown): Intent | null {
  return value === "login" || value === "link" || value === "reauth" ? value : null;
}

function publicOrigin(): string {
  const configured = process.env.APP_PUBLIC_ORIGIN?.trim() || "";
  const parsed = new URL(configured);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") {
    throw new Error("APP_PUBLIC_ORIGIN must use HTTPS");
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error("APP_PUBLIC_ORIGIN must be an origin only");
  }
  return parsed.origin;
}

function telegramWidgetReady(){return /^\d+:[A-Za-z0-9_-]+$/.test(process.env.TELEGRAM_BOT_TOKEN||'')&&/^[A-Za-z0-9_]{5,32}$/.test(process.env.TELEGRAM_BOT_USERNAME||'');}
function providerReady(provider: Provider): boolean {
  if(provider==='telegram' && process.env.TELEGRAM_LOGIN_ENABLED==='false')return false;
  if (!process.env.DATABASE_URL?.trim() || !process.env.APP_PUBLIC_ORIGIN?.trim()) return false;
  let origin: URL;
  try { origin = new URL(publicOrigin()); } catch { return false; }
  // A template origin can never receive real OAuth callbacks.
  if (/(^|\.)(example|invalid|test|example\.(com|net|org))$/i.test(origin.hostname)) return false;
  const local = origin.hostname === 'localhost' || origin.hostname.endsWith('.localhost') || origin.hostname === '[::1]' || /^127\./.test(origin.hostname);
  if (process.env.NODE_ENV === 'production' && local) return false;
  if (provider === 'google') {
    return /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(providerClientId(provider)) && Boolean(providerClientSecret(provider));
  }
  return telegramWidgetReady() || (/^\d+$/.test(providerClientId(provider)) && Boolean(providerClientSecret(provider)));
}

function providerClientId(provider: Provider): string {
  return (provider === "google" ? process.env.GOOGLE_CLIENT_ID : process.env.TELEGRAM_CLIENT_ID)?.trim() ?? "";
}

function providerClientSecret(provider: Provider): string {
  return (provider === "google" ? process.env.GOOGLE_CLIENT_SECRET : process.env.TELEGRAM_CLIENT_SECRET)?.trim() ?? "";
}

function callbackUri(provider: Provider): string {
  return `${publicOrigin()}/api/auth/${provider}/callback`;
}

function stateCookieName(provider: Provider): string {
  return `dentalx_oauth_state_${provider}`;
}

function telegramSdkStateCookieName(intent: Intent): string {
  return `${TELEGRAM_SDK_STATE_COOKIE}_${intent}`;
}

function setStateCookie(res: Response, provider: Provider, state: string): void {
  res.cookie(stateCookieName(provider), state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: `/api/auth/${provider}/callback`,
    maxAge: OAUTH_TTL_MS,
  });
}

function clearStateCookie(res: Response, provider: Provider): void {
  res.clearCookie(stateCookieName(provider), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: `/api/auth/${provider}/callback`,
  });
}

function setTelegramSdkStateCookie(res: Response, intent: Intent, state: string): void {
  res.cookie(telegramSdkStateCookieName(intent), state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/auth/telegram/sdk",
    maxAge: OAUTH_TTL_MS,
  });
}

function clearTelegramSdkStateCookie(res: Response, intent: Intent): void {
  res.clearCookie(telegramSdkStateCookieName(intent), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/auth/telegram/sdk",
  });
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });
}

function getCookie(req: Request, name: string): string | undefined {
  return parseCookieHeader(req.headers.cookie ?? "")[name];
}

function applyAuthRateLimit(req: Request, res: Response, next: NextFunction): void {
  // "Who am I" is read on every page load; it stays under the general API limit, not the sign-in one.
  if (req.method === "GET" && (req.path === "/me" || req.path === "/providers")) { next(); return; }
  authLimiter(req, res, next);
}

export function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  let expected: string;
  try {
    expected = publicOrigin();
  } catch {
    res.status(503).json({ error: "Вход временно не настроен." });
    return;
  }
  const origin = req.get("origin");
  let refererOrigin = "";
  try {
    refererOrigin = new URL(req.get("referer") ?? "").origin;
  } catch {
    // A missing or malformed Referer cannot authorize a state-changing request.
  }
  const verifiedSameOriginFetch = req.get("sec-fetch-site") === "same-origin" && isTrustedOrigin(refererOrigin, expected);
  if (origin !== undefined ? !isTrustedOrigin(origin, expected) : !verifiedSameOriginFetch) {
    res.status(403).json({ error: "Запрос с другого сайта отклонён." });
    return;
  }
  next();
}

async function insertOAuthAttempt(
  provider: Provider,
  intent: Intent,
  userId: string | null,
  sessionId: string | null
): Promise<{ state: string; nonce: string; codeVerifier: string }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const state = randomUrlToken();
  const nonce = randomUrlToken();
  const codeVerifier = randomUrlToken(48);
  const now = new Date();
  await db.delete(oauthAttempts).where(lt(oauthAttempts.expiresAt, now));
  await db.insert(oauthAttempts).values({
    stateHash: sha256(state),
    provider,
    intent,
    userId,
    sessionId,
    nonce,
    codeVerifier,
    expiresAt: new Date(now.getTime() + OAUTH_TTL_MS),
  });
  return { state, nonce, codeVerifier };
}

async function consumeOAuthAttempt(provider: Provider, state: string): Promise<OAuthAttempt | null> {
  const db = await getDb();
  if (!db) return null;
  const stateHash = sha256(state);
  return db.transaction(async tx => {
    const rows = await tx.select().from(oauthAttempts).where(eq(oauthAttempts.stateHash, stateHash)).limit(1);
    const attempt = rows[0];
    if (!attempt || attempt.provider !== provider || attempt.consumedAt || attempt.expiresAt.getTime() <= Date.now()) {
      return null;
    }
    const result: unknown = await tx
      .update(oauthAttempts)
      .set({ consumedAt: new Date() })
      .where(and(eq(oauthAttempts.id, attempt.id), isNull(oauthAttempts.consumedAt), gt(oauthAttempts.expiresAt, new Date())));
    const header = Array.isArray(result) ? result[0] : result;
    const affectedRows = (header as { affectedRows?: number } | undefined)?.affectedRows;
    return affectedRows === 1 ? attempt : null;
  });
}

export async function getSession(req: Request) {
  const db = await getDb();
  const token = getCookie(req, SESSION_COOKIE);
  if (!db || !token) return null;
  const rows = await db
    .select()
    .from(socialSessions)
    .where(and(eq(socialSessions.tokenHash, sha256(token)), gt(socialSessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export async function createSession(userId: string, req: Request, res: Response): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const previous = getCookie(req, SESSION_COOKIE);
  if (previous) await db.delete(socialSessions).where(eq(socialSessions.tokenHash, sha256(previous)));
  const token = randomUrlToken(32);
  const now = new Date();
  await db.insert(socialSessions).values({
    id: randomUUID(),
    userId,
    tokenHash: sha256(token),
    authenticatedAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
  });
  setSessionCookie(res, token);
}

async function readUser(userId: string) {
  const db = await getDb();
  if (!db) return null;
  const users = await db.select().from(socialUsers).where(eq(socialUsers.id, userId)).limit(1);
  const user = users[0];
  if (!user) return null;
  const identities = await db.select().from(socialIdentities).where(eq(socialIdentities.userId, userId));
  let accountProfile = (await db.select().from(socialProfiles).where(eq(socialProfiles.userId,userId)).limit(1))[0] ?? null;
  return {
    id: user.id,
    ownerPanelVisible: ownerPanelVisible(identities),
    avatar:(await db.select().from(socialAvatars).where(eq(socialAvatars.userId,userId)).limit(1))[0]?.image || null,
    displayName: user.displayName,
    createdAt: user.createdAt,
    profile: accountProfile,
    identities: identities.map(identity => ({
      provider: identity.provider,
      email: identity.email,
      emailVerified: identity.emailVerified,
      displayName: identity.displayName,
      linkedAt: identity.createdAt,
      lastSignedIn: identity.lastSignedIn,
    })),
  };
}

async function getIdentity(provider: Provider, providerSubject: string): Promise<SocialIdentity | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(socialIdentities)
    .where(and(eq(socialIdentities.provider, provider), eq(socialIdentities.providerSubject, providerSubject)))
    .limit(1);
  return rows[0] ?? null;
}

export async function finishLogin(profile: UserClaims, provider: Provider): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const emailVerified = profile.email_verified === true || profile.email_verified === "true";
  try {
    return await db.transaction(async tx => {
      const existing = await tx
        .select()
        .from(socialIdentities)
        .where(and(eq(socialIdentities.provider, provider), eq(socialIdentities.providerSubject, profile.sub)))
        .limit(1);
      if (existing[0]) {
        await tx.update(socialIdentities).set({ lastSignedIn: new Date() }).where(eq(socialIdentities.id, existing[0].id));
        return existing[0].userId;
      }
      // Signed up with a code first, then pressed Google with the same verified address: one account.
      const address = emailVerified ? profile.email?.trim().toLowerCase() : "";
      if (provider === "google" && address) {
        const [byCode] = await tx
          .select()
          .from(socialIdentities)
          .where(and(eq(socialIdentities.provider, "email"), eq(socialIdentities.providerSubject, address)))
          .limit(1);
        if (byCode) {
          const [google] = await tx
            .select()
            .from(socialIdentities)
            .where(and(eq(socialIdentities.userId, byCode.userId), eq(socialIdentities.provider, "google")))
            .limit(1);
          if (!google) {
            await tx.insert(socialIdentities).values({
              userId: byCode.userId,
              provider,
              providerSubject: profile.sub,
              email: profile.email,
              emailVerified,
              displayName: profile.name ?? null,
            });
            return byCode.userId;
          }
        }
      }
      const userId = randomUUID();
      await tx.insert(socialUsers).values({ id: userId, displayName: profile.name ?? null });
      await tx.insert(socialIdentities).values({
        userId,
        provider,
        providerSubject: profile.sub,
        email: profile.email ?? null,
        emailVerified,
        displayName: profile.name ?? null,
      });
      return userId;
    });
  } catch (error) {
    // A concurrent first login may win the unique (provider, subject) index.
    const raced = await getIdentity(provider, profile.sub);
    if (raced) return raced.userId;
    throw error;
  }
}

async function linkIdentity(profile: UserClaims, provider: Provider, attempt: OAuthAttempt): Promise<void> {
  if (!attempt.userId || !attempt.sessionId) throw new Error("link_session_missing");
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const emailVerified = profile.email_verified === true || profile.email_verified === "true";
  try {
    await db.transaction(async tx => {
      const sessionRows = await tx
        .select()
        .from(socialSessions)
        .where(and(eq(socialSessions.id, attempt.sessionId!), eq(socialSessions.userId, attempt.userId!), gt(socialSessions.expiresAt, new Date())))
        .limit(1);
      if (!sessionRows[0]) throw new Error("link_session_expired");

      const byProvider = await tx
        .select()
        .from(socialIdentities)
        .where(and(eq(socialIdentities.provider, provider), eq(socialIdentities.providerSubject, profile.sub)))
        .limit(1);
      if (byProvider[0]) {
        if (byProvider[0].userId === attempt.userId) return;
        throw new Error("identity_already_linked_elsewhere");
      }
      const byUserProvider = await tx
        .select()
        .from(socialIdentities)
        .where(and(eq(socialIdentities.userId, attempt.userId!), eq(socialIdentities.provider, provider)))
        .limit(1);
      if (byUserProvider[0]) throw new Error("provider_already_linked");

      await tx.insert(socialIdentities).values({
        userId: attempt.userId!,
        provider,
        providerSubject: profile.sub,
        email: profile.email ?? null,
        emailVerified,
        displayName: profile.name ?? null,
      });
    });
  } catch (error) {
    if (error instanceof Error && ["identity_already_linked_elsewhere", "provider_already_linked", "link_session_expired"].includes(error.message)) throw error;
    const raced = await getIdentity(provider, profile.sub);
    if (raced?.userId === attempt.userId) return;
    if (raced) throw new Error("identity_already_linked_elsewhere");
    throw error;
  }
}

async function finishReauth(profile: UserClaims, provider: Provider, attempt: OAuthAttempt): Promise<void> {
  if (!attempt.userId || !attempt.sessionId) throw new Error("reauth_session_missing");
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const identity = await getIdentity(provider, profile.sub);
  if (!identity || identity.userId !== attempt.userId) throw new Error("reauth_identity_mismatch");
  await db
    .update(socialSessions)
    .set({ authenticatedAt: new Date() })
    .where(and(eq(socialSessions.id, attempt.sessionId), eq(socialSessions.userId, attempt.userId), gt(socialSessions.expiresAt, new Date())));
}

async function exchangeCode(provider: Provider, code: string, verifier: string): Promise<string> {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: providerClientId(provider),
    redirect_uri: callbackUri(provider),
    code_verifier: verifier,
  });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (provider === "google") {
    form.set("client_secret", providerClientSecret(provider));
  } else {
    headers.Authorization = `Basic ${Buffer.from(`${providerClientId(provider)}:${providerClientSecret(provider)}`).toString("base64")}`;
  }
  const response = await fetch(provider === "google" ? GOOGLE_TOKEN_URL : TELEGRAM_TOKEN_URL, {
    method: "POST",
    headers,
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("token_exchange_failed");
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string" || !body.id_token) throw new Error("id_token_missing");
  return body.id_token;
}

async function verifyIdToken(provider: Provider, idToken: string, nonce: string): Promise<UserClaims> {
  const expectedIssuer = provider === "google" ? ["https://accounts.google.com", "accounts.google.com"] : "https://oauth.telegram.org";
  const jwks = provider === "google" ? GOOGLE_JWKS : TELEGRAM_JWKS;
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: expectedIssuer,
    audience: providerClientId(provider),
    algorithms: ["RS256"],
  });
  if (typeof payload.sub !== "string" || !payload.sub || payload.nonce !== nonce) {
    throw new Error("id_token_claims_invalid");
  }
  return {
    sub: payload.sub,
    name: typeof payload.name === "string" ? payload.name.slice(0, 255) : undefined,
    email: typeof payload.email === "string" ? payload.email.slice(0, 320) : undefined,
    email_verified: payload.email_verified === true || payload.email_verified === "true",
    nonce: typeof payload.nonce === "string" ? payload.nonce : undefined,
  };
}

function redirectStatus(res: Response, status: string, provider?: Provider): void {
  const destination = new URL(process.env.SOCIAL_AUTH_RETURN_PATH === "/demo/" ? "/demo/" : "/", publicOrigin());
  destination.searchParams.set("auth", status);
  if (provider) destination.searchParams.set("provider", provider);
  res.redirect(303, destination.toString());
}

function beginLogin(provider: Provider, intent: Intent, attempt: { state: string; nonce: string; codeVerifier: string }): string {
  const destination = new URL(provider === "google" ? GOOGLE_AUTH_URL : TELEGRAM_AUTH_URL);
  destination.searchParams.set("client_id", providerClientId(provider));
  destination.searchParams.set("redirect_uri", callbackUri(provider));
  destination.searchParams.set("response_type", "code");
  destination.searchParams.set("scope", provider === "google" ? "openid email profile" : "openid profile");
  destination.searchParams.set("state", attempt.state);
  destination.searchParams.set("nonce", attempt.nonce);
  destination.searchParams.set("code_challenge", createHash("sha256").update(attempt.codeVerifier).digest("base64url"));
  destination.searchParams.set("code_challenge_method", "S256");
  if (provider === "google") destination.searchParams.set("prompt", "select_account");
  return destination.toString();
}

function readQuery(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

export function registerSocialAuthRoutes(app: Express): void {
  app.use("/api/auth", applyAuthRateLimit);

  app.get("/api/auth/providers", async (_req, res) => {
    const email = await (await import("./emailAuth")).emailSignInReady().catch(() => false);
    res.set("Cache-Control", "no-store").json({
      google: providerReady("google"),
      telegram: providerReady("telegram"),
      email,
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    try {
      const session = await getSession(req);
      if (!session) {
        res.set("Cache-Control", "no-store").json({ user: null });
        return;
      }
      const user = await readUser(session.userId);
      if (!user) {
        res.set("Cache-Control", "no-store").json({ user: null });
        return;
      }
      res.set("Cache-Control", "no-store").json({
        user,
        recentAuthentication: Date.now() - session.authenticatedAt.getTime() <= REAUTH_WINDOW_MS,
      });
    } catch {
      res.status(503).set("Cache-Control", "no-store").json({ error: "Не удалось проверить сессию." });
    }
  });

  app.put('/api/auth/avatar',requireSameOrigin,async(req,res)=>{
    res.set('Cache-Control','no-store');
    try{
      const session=await getSession(req);if(!session){res.status(401).json({error:'Сначала войдите в аккаунт.'});return;}
      let image;try{if(!req.body||Object.keys(req.body).some(k=>k!=='image'))throw Error();image=cleanAvatar(req.body.image);}catch{res.status(400).json({error:'Выберите JPG, PNG или WebP. Фото будет подготовлено до 256×256 пикселей.'});return;}
      const db=await getDb();if(!db)throw Error();
      if(image===null)await db.delete(socialAvatars).where(eq(socialAvatars.userId,session.userId));
      else await db.insert(socialAvatars).values({userId:session.userId,image}).onDuplicateKeyUpdate({set:{image}});
      res.json({avatar:image});
    }catch{res.status(503).json({error:'Не удалось сохранить аватар. Повторите позже.'});}
  });

  app.put("/api/auth/profile", requireSameOrigin, async(req,res)=>{
    try {
      const session=await getSession(req);if(!session){res.status(401).json({error:"Сначала войдите в аккаунт."});return;}
      const input=parseAccountProfile(req.body);if(!input){res.status(400).json({error:"Укажите имя (1–80 символов), роль пациента или врача и язык интерфейса."});return;}
      const db=await getDb();if(!db){res.status(503).json({error:"База аккаунтов временно недоступна."});return;}
      await db.transaction(async tx=>{
        await tx.select({id:socialUsers.id}).from(socialUsers).where(eq(socialUsers.id,session.userId)).for('update');
        const [existing]=await tx.select().from(socialProfiles).where(eq(socialProfiles.userId,session.userId)).limit(1).for('update');
        if(existing&&existing.role!==input.role)throw Object.assign(new Error('Роль закреплена при регистрации. Изменить её может только администратор.'),{code:'ROLE_LOCKED'});
        await tx.update(socialUsers).set({displayName:input.name}).where(eq(socialUsers.id,session.userId));
        await tx.insert(socialProfiles).values({userId:session.userId,...input,roleLocked:true}).onDuplicateKeyUpdate({set:{name:input.name,language:input.language}});
      });
      res.set("Cache-Control","no-store").json({profile:{...input,roleLocked:true}});
    }catch(error){if((error as any)?.code==='ROLE_LOCKED'){res.status(403).json({error:(error as Error).message,code:'ROLE_LOCKED'});return;}res.status(503).json({error:"Не удалось сохранить профиль. Повторите позже."});}
  });

  app.post("/api/auth/logout", requireSameOrigin, async (req, res) => {
    try {
      const token = getCookie(req, SESSION_COOKIE);
      const db = await getDb();
      if (token && db) await db.delete(socialSessions).where(eq(socialSessions.tokenHash, sha256(token)));
      clearSessionCookie(res);
      res.clearCookie('dentalx_owner',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api/owner'});
      res.set("Cache-Control", "no-store").json({ ok: true });
    } catch {
      res.status(503).json({ error: "Не удалось завершить сессию." });
    }
  });

  app.delete("/api/auth/account", requireSameOrigin, async (req, res) => {
    try {
      const session = await getSession(req);
      const db = await getDb();
      if (!session || !db) {
        res.status(401).json({ error: "Сначала войдите в удаляемый аккаунт." });
        return;
      }
      if (Date.now() - session.authenticatedAt.getTime() > REAUTH_WINDOW_MS) {
        res.status(403).json({ error: "Сначала подтвердите вход ещё раз, затем повторите удаление.", code: "reauth_required" });
        return;
      }
      if (req.body?.confirmation !== "DELETE") {
        res.status(400).json({ error: "Для удаления введите DELETE." });
        return;
      }
      try {
        await (await import("./notifications")).cancelScheduledEmails(session.userId);
      } catch {
        console.warn("[Auth] scheduled_email_cancel_failed");
      }
      await db.transaction(async tx => {
        const account = await tx.select().from(socialUsers).where(eq(socialUsers.id, session.userId)).limit(1).for("update");
        if (!account[0]) throw new Error("account_missing");
        // Lock the authenticated session again so a revoked/expired session cannot delete an account.
        const active = await tx.select().from(socialSessions).where(and(
          eq(socialSessions.id, session.id), eq(socialSessions.userId, session.userId),
          gt(socialSessions.expiresAt, new Date())
        )).limit(1).for("update");
        if (!active[0] || Date.now() - active[0].authenticatedAt.getTime() > REAUTH_WINDOW_MS) {
          throw new Error("session_expired");
        }
        const sessions = await tx.select({ id: socialSessions.id }).from(socialSessions).where(eq(socialSessions.userId, session.userId));
        const ids = sessions.map(item => item.id);
        await tx.delete(oauthAttempts).where(or(
          eq(oauthAttempts.userId, session.userId),
          ...(ids.length ? [inArray(oauthAttempts.sessionId, ids)] : [])
        ));
        const mails = await tx
          .select({ email: socialIdentities.email })
          .from(socialIdentities)
          .where(and(eq(socialIdentities.userId, session.userId), eq(socialIdentities.provider, "email")));
        for (const { email } of mails) if (email) await tx.delete(emailLoginCodes).where(eq(emailLoginCodes.email, email));
        // Foreign keys cascade to social_identities and all social_sessions.
        await tx.delete(socialUsers).where(eq(socialUsers.id, session.userId));
      });
      clearSessionCookie(res);
      res.set("Cache-Control", "no-store").json({ ok: true, deleted: true });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "session_expired") {
        res.status(401).json({ error: "Сессия завершена. Войдите ещё раз." });
      } else if (code === "account_missing") {
        res.status(404).json({ error: "Аккаунт уже удалён." });
      } else {
        res.status(503).json({ error: "Не удалось удалить аккаунт. Данные не подтверждены как удалённые; повторите попытку." });
      }
    }
  });

  app.post("/api/auth/identities/:provider/unlink", requireSameOrigin, async (req, res) => {
    const provider = parseProvider(req.params.provider);
    if (!provider) {
      res.status(404).json({ error: "Способ входа не найден." });
      return;
    }
    try {
      const session = await getSession(req);
      const db = await getDb();
      if (!session || !db) {
        res.status(401).json({ error: "Сначала войдите в аккаунт." });
        return;
      }
      if (Date.now() - session.authenticatedAt.getTime() > REAUTH_WINDOW_MS) {
        res.status(403).json({ error: "Для отвязки нужно заново подтвердить вход." });
        return;
      }
      await db.transaction(async tx => {
        const lockedUsers = await tx.select().from(socialUsers).where(eq(socialUsers.id, session.userId)).limit(1).for("update");
        if (!lockedUsers[0]) throw new Error("account_missing");
        const identities = await tx.select().from(socialIdentities).where(eq(socialIdentities.userId, session.userId));
        if (identities.length < 2) throw new Error("last_identity");
        const target = identities.find(identity => identity.provider === provider);
        if (!target) throw new Error("identity_not_linked");
        await tx.delete(socialIdentities).where(and(eq(socialIdentities.id, target.id), eq(socialIdentities.userId, session.userId)));
      });
      res.set("Cache-Control", "no-store").json({ ok: true });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "last_identity") {
        res.status(409).json({ error: "Нельзя отвязать последний способ входа." });
      } else if (code === "identity_not_linked") {
        res.status(404).json({ error: "Этот способ входа не привязан." });
      } else {
        res.status(503).json({ error: "Не удалось отвязать способ входа." });
      }
    }
  });

  app.post("/api/auth/telegram/sdk/start", requireSameOrigin, async (req, res) => {
    const intent = parseIntent(req.body?.intent ?? "login");
    if (!intent) {
      res.status(400).json({ error: "Действие авторизации не распознано." });
      return;
    }
    if (!providerReady("telegram")) {
      res.status(503).json({ error: "Вход через Telegram ещё не настроен." });
      return;
    }
    const clientId = providerClientId("telegram");
    if (!/^\d+$/.test(clientId) || !Number.isSafeInteger(Number(clientId))) {
      res.status(503).json({ error: "Client ID Telegram задан неверно." });
      return;
    }
    try {
      let userId: string | null = null;
      let sessionId: string | null = null;
      if (intent !== "login") {
        const session = await getSession(req);
        if (!session) {
          res.status(401).json({ error: "Войдите в аккаунт перед привязкой." });
          return;
        }
        userId = session.userId;
        sessionId = session.id;
      }
      const attempt = await insertOAuthAttempt("telegram", intent, userId, sessionId);
      setTelegramSdkStateCookie(res, intent, attempt.state);
      res.set("Cache-Control", "no-store").json({ nonce: attempt.nonce, clientId });
    } catch (error) {
      const code = (error as { code?: unknown })?.code;
      const safeCode = typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code) ? code : error instanceof Error ? error.name : "unknown";
      console.warn("[SocialAuth] Could not prepare Telegram Login", safeCode);
      res.status(503).json({ error: "Не удалось подготовить вход через Telegram." });
    }
  });

  app.post("/api/auth/telegram/sdk/complete", requireSameOrigin, async (req, res) => {
    const intent = parseIntent(req.body?.intent);
    const idToken = req.body?.idToken;
    if (!intent || typeof idToken !== "string" || idToken.length < 20 || idToken.length > 32_768) {
      res.status(400).json({ error: "Ответ Telegram не распознан. Повторите вход." });
      return;
    }
    const state = getCookie(req, telegramSdkStateCookieName(intent));
    clearTelegramSdkStateCookie(res, intent);
    if (!state) {
      res.status(400).json({ error: "Срок авторизации истёк. Повторите вход через Telegram." });
      return;
    }
    try {
      const attempt = await consumeOAuthAttempt("telegram", state);
      if (!attempt || attempt.intent !== intent) {
        res.status(400).json({ error: "Попытка входа недействительна или уже использована." });
        return;
      }
      if (intent !== "login") {
        const current = await getSession(req);
        if (!current || current.id !== attempt.sessionId || current.userId !== attempt.userId) {
          res.status(401).json({ error: "Сессия аккаунта изменилась. Обновите страницу и повторите." });
          return;
        }
      }
      const profile = await verifyIdToken("telegram", idToken, attempt.nonce);
      if (intent === "login") {
        const userId = await finishLogin(profile, "telegram");
        await createSession(userId, req, res);
      } else if (intent === "link") {
        await linkIdentity(profile, "telegram", attempt);
      } else {
        await finishReauth(profile, "telegram", attempt);
      }
      res.set("Cache-Control", "no-store").json({ status: intent === "login" ? "success" : intent === "link" ? "linked" : "reauthenticated" });
    } catch (error) {
      const code = error instanceof Error ? error.message : "unknown";
      console.warn("[SocialAuth] Telegram Login verification failed", ["identity_already_linked_elsewhere", "provider_already_linked"].includes(code) ? code : "verification_or_storage_error");
      if (code === "identity_already_linked_elsewhere" || code === "provider_already_linked") {
        res.status(409).json({ error: "Этот Telegram уже связан с другим профилем." });
        return;
      }
      res.status(401).json({ error: "Не удалось подтвердить Telegram. Повторите вход." });
    }
  });

  app.get("/api/auth/:provider/start", async (req, res) => {
    const provider = parseProvider(req.params.provider);
    const intent = parseIntent(readQuery(req, "intent") ?? "login");
    if (!provider || !intent) {
      res.status(404).json({ error: "Способ входа или действие не найдено." });
      return;
    }
    if (!providerReady(provider)) {
      res.status(503).json({ error: "Вход этого провайдера ещё не настроен." });
      return;
    }
    try {
      if(process.env.NODE_ENV==='production' && req.hostname!==new URL(publicOrigin()).hostname){res.redirect(303,publicOrigin()+req.originalUrl);return;}
      publicOrigin();
      let userId: string | null = null;
      let sessionId: string | null = null;
      if (intent !== "login") {
        const session = await getSession(req);
        if (!session) {
          res.status(401).json({ error: "Войдите в аккаунт перед привязкой." });
          return;
        }
        userId = session.userId;
        sessionId = session.id;
      }
      const attempt = await insertOAuthAttempt(provider, intent, userId, sessionId);
      setStateCookie(res, provider, attempt.state);
      if(provider==='telegram'&&telegramWidgetReady()){
        res.set('Cache-Control','no-store').type('html').send(telegramWidgetPage(process.env.TELEGRAM_BOT_USERNAME!,callbackUri(provider)+'?state='+encodeURIComponent(attempt.state)));return;
      }
      res.redirect(302, beginLogin(provider, intent, attempt));
    } catch (error) {
      console.warn("[SocialAuth] Could not begin provider flow", provider, error instanceof Error ? error.name : "unknown");
      res.status(503).json({ error: "Не удалось начать вход. Проверьте серверную настройку провайдера." });
    }
  });

  app.get("/api/auth/:provider/callback", async (req, res) => {
    const provider = parseProvider(req.params.provider);
    if (!provider) {
      res.status(404).send("Способ входа не найден.");
      return;
    }
    clearStateCookie(res, provider);
    const state = readQuery(req, "state");
    const browserState = getCookie(req, stateCookieName(provider));
    const code = readQuery(req, "code");
    if (readQuery(req, "error")) {
      redirectStatus(res, "cancelled", provider);
      return;
    }
    if (!state || !browserState || !secureEqual(state, browserState) || (!code&&!(provider==='telegram'&&telegramWidgetReady()))) {
      redirectStatus(res, "error", provider);
      return;
    }

    try {
      const attempt = await consumeOAuthAttempt(provider, state);
      if (!attempt) {
        redirectStatus(res, "error", provider);
        return;
      }
      if (attempt.intent !== "login") {
        const current = await getSession(req);
        if (!current || current.id !== attempt.sessionId || current.userId !== attempt.userId) {
          redirectStatus(res, "error", provider);
          return;
        }
      }
      const profile:UserClaims=provider==='telegram'&&telegramWidgetReady()
        ? verifyTelegramWidget(req.query,process.env.TELEGRAM_BOT_TOKEN!)
        : await verifyIdToken(provider,await exchangeCode(provider,code!,attempt.codeVerifier),attempt.nonce);

      if (attempt.intent === "login") {
        const userId = await finishLogin(profile, provider);
        await createSession(userId, req, res);
        redirectStatus(res, "success", provider);
        return;
      }
      if (attempt.intent === "link") {
        await linkIdentity(profile, provider, attempt);
        redirectStatus(res, "linked", provider);
        return;
      }
      await finishReauth(profile, provider, attempt);
      redirectStatus(res, "reauthenticated", provider);
    } catch (error) {
      const codeName = error instanceof Error ? error.message : "unknown";
      const linkError = codeName === "identity_already_linked_elsewhere" || codeName === "provider_already_linked";
      console.warn("[SocialAuth] Provider callback failed", provider, linkError ? codeName : "verification_or_storage_error");
      if (linkError) {
        const destination = new URL(process.env.SOCIAL_AUTH_RETURN_PATH === "/demo/" ? "/demo/" : "/", publicOrigin());
        destination.searchParams.set("auth", "error");
        destination.searchParams.set("provider", provider);
        destination.searchParams.set("reason", "identity_conflict");
        res.redirect(303, destination.toString());
      } else {
        redirectStatus(res, "error", provider);
      }
    }
  });
}

const aiRequests=new Map<string,{count:number;until:number}>();
export async function requirePatientAI(req:Request,res:Response,next:NextFunction){
 res.set('Cache-Control','no-store');
 try{const session=await getSession(req);if(!session){res.status(401).json({error:'Войдите в аккаунт, чтобы пользоваться ИИ-помощником.'});return;}
 const now=Date.now();for(const [id,b]of aiRequests)if(b.until<=now)aiRequests.delete(id);
 const b=aiRequests.get(session.userId)||{count:0,until:now+60000};if(b.count>=10){res.status(429).json({error:'Не больше 10 сообщений в минуту. Подождите немного.'});return;}b.count++;aiRequests.set(session.userId,b);next();
 }catch{res.status(503).json({error:'Не удалось проверить аккаунт. Попробуйте позже.'});}
}

export function parseAccountProfile(body:unknown):{name:string;role:"patient"|"doctor";language:"ru"|"en"|"kk"}|null{
 if(!body||typeof body!=="object"||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 if(Object.keys(b).some(k=>!["name","role","language"].includes(k))||typeof b.name!=="string")return null;
 const name=b.name.normalize("NFKC").trim();
 if(!name||name.length>80||/[\p{Cc}\p{Cf}]/u.test(name)||!(b.role==="patient"||b.role==="doctor")||!(b.language==="ru"||b.language==="en"||b.language==="kk"))return null;
 return {name,role:b.role,language:b.language};
}
