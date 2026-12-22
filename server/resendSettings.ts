import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { appSecrets } from "../drizzle/schema";
import { decryptSetting, encryptSetting } from "./aiSettings";

/**
 * The Resend key for reminder emails. The owner pastes it once in the owner
 * panel; it is checked with Resend, stored encrypted and never sent back to the
 * browser. RESEND_API_KEY in the environment is used until then.
 */
const KEY = "resend_api_key";
const REFRESH_MS = 60000;
export const RESEND_KEY_RE = /^re_[A-Za-z0-9_]{16,120}$/;
export const DEFAULT_RESEND_FROM = "Carevigate <noreply@carevigate.com>";
let stored: string | null = null,
  loadedAt = 0;

export const resendApiKey = () => stored || (process.env.RESEND_API_KEY || "").trim();
export const resendFrom = () => (process.env.RESEND_FROM || "").trim() || DEFAULT_RESEND_FROM;

let loading: Promise<void> | null = null;
export function refreshResendKey(now = Date.now(), force = false): Promise<void> {
  if (loading) return loading;
  if (!force && now - loadedAt < REFRESH_MS) return Promise.resolve();
  loading = (async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const [row] = await db.select().from(appSecrets).where(eq(appSecrets.key, KEY)).limit(1);
      stored = row ? decryptSetting(row.encryptedValue) : null;
      loadedAt = now;
    } catch {
      console.warn("[Notifications] resend_key_load_failed");
    }
  })().finally(() => {
    loading = null;
  });
  return loading;
}

export class ResendKeyError extends Error {}

/**
 * Asks Resend about the account's domains. A full-access key answers; a
 * sending-only key is refused as "restricted_api_key", which still proves the
 * key is real, but it cannot cancel scheduled emails, so it is not accepted.
 */
export async function checkResendKey(key: string) {
  if (!RESEND_KEY_RE.test(key)) throw new ResendKeyError("format");
  let r: Response, body: { name?: string } = {};
  try {
    r = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(10000),
    });
    body = await r.json().catch(() => ({}));
  } catch {
    throw new ResendKeyError("network");
  }
  if (r.ok) return;
  if (body?.name === "restricted_api_key") throw new ResendKeyError("restricted");
  if (r.status === 401 || r.status === 403) throw new ResendKeyError("rejected");
  if (r.status === 429 || r.status >= 500) throw new ResendKeyError("network");
  throw new ResendKeyError("rejected");
}

export async function saveResendKey(key: string) {
  key = key.trim();
  await checkResendKey(key);
  const db = await getDb();
  if (!db) throw Error("database_unavailable");
  const encryptedValue = encryptSetting(key);
  await db
    .insert(appSecrets)
    .values({ key: KEY, encryptedValue })
    .onDuplicateKeyUpdate({ set: { encryptedValue } });
  stored = key;
  loadedAt = Date.now();
}
