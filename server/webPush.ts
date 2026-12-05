import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import webpush from "web-push";
import { getDb } from "./db";
import { appSecrets, pushSubscriptions } from "../drizzle/schema";
import { decryptSetting, encryptSetting } from "./aiSettings";

/**
 * Browser and phone notifications (Web Push). The server signs each message
 * with its own key pair (VAPID). The pair is made once, stored encrypted in
 * app_secrets and reused, so the owner has nothing to set up.
 */
const KEY = "web_push_vapid";
type Keys = { publicKey: string; privateKey: string };
let keys: Keys | null = null;
let loading: Promise<Keys | null> | null = null;

export const pushReady = () => Boolean(keys);
export const pushPublicKey = () => keys?.publicKey || null;

export async function loadPushKeys(): Promise<Keys | null> {
  if (keys) return keys;
  loading ??= (async () => {
    try {
      const db = await getDb();
      if (!db) return null;
      const read = async () => {
        const [row] = await db.select().from(appSecrets).where(eq(appSecrets.key, KEY)).limit(1);
        if (!row) return null;
        const value = JSON.parse(decryptSetting(row.encryptedValue));
        return typeof value?.publicKey === "string" && typeof value?.privateKey === "string" ? (value as Keys) : null;
      };
      let found = await read();
      if (!found) {
        const made = webpush.generateVAPIDKeys();
        // Two servers starting together: the first insert wins and both read it back.
        await db
          .insert(appSecrets)
          .values({ key: KEY, encryptedValue: encryptSetting(JSON.stringify(made)) })
          .onDuplicateKeyUpdate({ set: { key: KEY } });
        found = await read();
      }
      keys = found;
      return keys;
    } catch {
      console.warn("[Push] key_load_failed");
      return null;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/**
 * Only real browser push services are accepted. The address comes from the
 * browser, and the server posts to it, so anything else could aim the server
 * at an internal host.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/,
  /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
];
export function allowedPushEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      (!u.port || u.port === "443") &&
      endpoint.length <= 1000 &&
      PUSH_HOSTS.some(re => re.test(u.hostname))
    );
  } catch {
    return false;
  }
}
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;
export function validSubscription(s: unknown): s is { endpoint: string; keys: { p256dh: string; auth: string } } {
  const v = s as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  return (
    typeof v?.endpoint === "string" &&
    allowedPushEndpoint(v.endpoint) &&
    typeof v.keys?.p256dh === "string" &&
    typeof v.keys?.auth === "string" &&
    B64URL.test(v.keys.p256dh) &&
    B64URL.test(v.keys.auth) &&
    v.keys.p256dh.length >= 80 &&
    v.keys.p256dh.length <= 120 &&
    v.keys.auth.length >= 16 &&
    v.keys.auth.length <= 40
  );
}
export const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

export async function savePushSubscription(
  userId: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent = ""
) {
  const db = await getDb();
  if (!db) throw Error("database_unavailable");
  const values = {
    userId,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    device: deviceLabel(userAgent),
  };
  // One device = one endpoint. If another account signs in on it, the device moves to that account.
  await db
    .insert(pushSubscriptions)
    .values({ id: randomUUID(), endpointHash: endpointHash(sub.endpoint), ...values })
    .onDuplicateKeyUpdate({ set: values });
  const all = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  // A person rarely has more than a few devices; keep the newest 10.
  if (all.length > 10) {
    const rows = await db
      .select({ id: pushSubscriptions.id, createdAt: pushSubscriptions.createdAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    rows.sort((a, b) => +b.createdAt - +a.createdAt);
    for (const r of rows.slice(10)) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, r.id));
  }
}
export async function removePushSubscription(userId: string, endpoint?: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(pushSubscriptions)
    .where(
      endpoint
        ? and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpointHash, endpointHash(endpoint)))
        : eq(pushSubscriptions.userId, userId)
    );
}
export async function pushDeviceCount(userId: string) {
  const db = await getDb();
  if (!db) return 0;
  return (await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId))).length;
}
function deviceLabel(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /YaBrowser/.test(ua) ? "Yandex" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" · ").slice(0, 60) || "Браузер";
}

export type PushMessage = { title: string; body: string; url: string; tag: string };
/** Sends to every device of the user. Returns how many push services accepted it. */
export async function sendPush(userId: string, message: PushMessage, ttlSeconds: number, subject: string) {
  const k = await loadPushKeys();
  const db = await getDb();
  if (!k || !db) throw Error("push_unavailable");
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  let delivered = 0;
  for (const s of subs) {
    if (!allowedPushEndpoint(s.endpoint)) continue;
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(message),
        { TTL: ttlSeconds, urgency: "high", topic: message.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32), vapidDetails: { subject, publicKey: k.publicKey, privateKey: k.privateKey }, timeout: 10000 }
      );
      delivered++;
    } catch (e) {
      const code = (e as { statusCode?: number })?.statusCode;
      // The browser unsubscribed or the app was removed: forget this device.
      if (code === 404 || code === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
    }
  }
  return delivered;
}
