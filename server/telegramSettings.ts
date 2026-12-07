import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { appSecrets } from "../drizzle/schema";
import { decryptSetting, encryptSetting } from "./aiSettings";

/**
 * The reminder bot's token. The owner pastes it once in the owner panel; it is
 * checked with Telegram, stored encrypted, and never sent back to the browser.
 * TELEGRAM_NOTIFICATION_BOT_TOKEN in the environment is used until then.
 */
const KEY = "telegram_notification_bot";
const REFRESH_MS = 60000;
export const TELEGRAM_TOKEN_RE = /^\d{5,20}:[A-Za-z0-9_-]{20,}$/;
let stored: string | null = null,
  loadedAt = 0,
  version = 0;

export const currentTelegramToken = () =>
  stored || (process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN || "").trim();
/** Changes whenever the token in use changes, so cached bot state can be dropped. */
export const telegramTokenVersion = () => version;

export async function refreshTelegramToken(now = Date.now(), force = false) {
  if (!force && now - loadedAt < REFRESH_MS) return;
  loadedAt = now;
  try {
    const db = await getDb();
    if (!db) return;
    const [row] = await db.select().from(appSecrets).where(eq(appSecrets.key, KEY)).limit(1);
    const next = row ? decryptSetting(row.encryptedValue) : null;
    if (next !== stored) {
      stored = next;
      version++;
    }
  } catch {
    console.warn("[Notifications] telegram_token_load_failed");
  }
}

export class TelegramTokenError extends Error {}

/** Asks Telegram who the bot is; only a token Telegram accepts is saved. */
export async function checkTelegramToken(token: string, timeoutMs = 10000) {
  if (!TELEGRAM_TOKEN_RE.test(token)) throw new TelegramTokenError("format");
  let value: { ok?: boolean; result?: { username?: string; is_bot?: boolean } };
  try {
    const r = await fetch("https://api.telegram.org/bot" + token + "/getMe", {
      signal: AbortSignal.timeout(timeoutMs),
    });
    value = await r.json();
  } catch {
    throw new TelegramTokenError("network");
  }
  if (!value?.ok || !value.result?.is_bot || !value.result.username)
    throw new TelegramTokenError("rejected");
  return value.result.username;
}

export async function saveTelegramToken(token: string) {
  const username = await checkTelegramToken(token);
  const db = await getDb();
  if (!db) throw Error("database_unavailable");
  const encryptedValue = encryptSetting(token);
  await db
    .insert(appSecrets)
    .values({ key: KEY, encryptedValue })
    .onDuplicateKeyUpdate({ set: { encryptedValue } });
  stored = token;
  loadedAt = Date.now();
  version++;
  // Reminders read new chats with getUpdates, which Telegram refuses while a webhook is set.
  void fetch("https://api.telegram.org/bot" + token + "/deleteWebhook", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
  }).catch(() => {});
  return username;
}

let statusCache: { version: number; token: string; at: number; value: { ok: boolean; bot: string | null } } | null = null;
/** For the owner panel: is the token in use accepted by Telegram right now (cached 5 minutes). */
export async function telegramTokenStatus(now = Date.now()) {
  await refreshTelegramToken(now);
  const token = currentTelegramToken();
  if (!TELEGRAM_TOKEN_RE.test(token)) return { ok: false, bot: null, missing: true };
  if (statusCache && statusCache.token === token && now - statusCache.at < 300000)
    return { ...statusCache.value, missing: false };
  let value: { ok: boolean; bot: string | null };
  try {
    value = { ok: true, bot: await checkTelegramToken(token, 5000) };
  } catch (e) {
    // A network hiccup says nothing about the token; only a refusal marks it broken.
    if (e instanceof TelegramTokenError && e.message === "network") return { ok: true, bot: null, missing: false };
    value = { ok: false, bot: null };
  }
  statusCache = { version, token, at: now, value };
  return { ...value, missing: false };
}

/** One line per Telegram setting at startup, so a revoked token or a switched-off login shows in the log. Never prints a token. */
export async function logTelegramSetup() {
  const check = async (name: string, token: string) => {
    if (!token) return `${name}=missing`;
    if (!TELEGRAM_TOKEN_RE.test(token)) return `${name}=bad_format`;
    try { return `${name}=accepted(@${await checkTelegramToken(token)})`; }
    catch (e) { return `${name}=${e instanceof TelegramTokenError ? e.message : "error"}`; }
  };
  const login = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const notify = (process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN || "").trim();
  const parts = [
    `login_enabled=${process.env.TELEGRAM_LOGIN_ENABLED === "false" ? "false" : "true"}`,
    `username_env=@${(process.env.TELEGRAM_BOT_USERNAME || "").trim() || "missing"}`,
    await check("TELEGRAM_BOT_TOKEN", login),
    await check("TELEGRAM_NOTIFICATION_BOT_TOKEN", notify),
    `same_token=${Boolean(login) && login === notify}`,
  ];
  console.log("[Telegram:SETUP] " + parts.join(" "));
}
