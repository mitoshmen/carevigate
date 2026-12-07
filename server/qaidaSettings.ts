import { inArray } from "drizzle-orm";
import { getDb } from "./db";
import { appSecrets } from "../drizzle/schema";
import { decryptSetting, encryptSetting } from "./aiSettings";

/**
 * Qaida keys pasted by the owner in the owner panel, stored encrypted.
 * QAIDA_API_KEY / QAIDA_BROWSER_KEY in the environment are used until then.
 */
const NAMES = { api: "qaida_api", browser: "qaida_browser" } as const;
const REFRESH_MS = 60000;
// Qaida checks the key itself below; the format test only catches a cut or padded paste.
export const QAIDA_API_KEY_RE = /^[A-Za-z0-9_-]{24,128}$/;
export const QAIDA_BROWSER_KEY_RE = /^[A-Za-z0-9_.:-]{16,200}$/;
const stored: { api: string | null; browser: string | null } = { api: null, browser: null };
let loadedAt = 0;

export const qaidaApiKey = () => stored.api || (process.env.QAIDA_API_KEY || "").trim();
export const qaidaBrowserKey = () => stored.browser || (process.env.QAIDA_BROWSER_KEY || "").trim();

export async function refreshQaidaKeys(now = Date.now(), force = false) {
  if (!force && now - loadedAt < REFRESH_MS) return;
  loadedAt = now;
  try {
    const db = await getDb();
    if (!db) return;
    const rows = await db
      .select()
      .from(appSecrets)
      .where(inArray(appSecrets.key, [NAMES.api, NAMES.browser]));
    for (const kind of ["api", "browser"] as const) {
      const row = rows.find(r => r.key === NAMES[kind]);
      stored[kind] = row ? decryptSetting(row.encryptedValue) : null;
    }
  } catch {
    console.warn("[Route] qaida_keys_load_failed");
  }
}

export class QaidaKeyError extends Error {}

/** The server key is tried once against Qaida; a key it refuses is not saved. */
export async function checkQaidaApiKey(key: string) {
  if (!QAIDA_API_KEY_RE.test(key)) throw new QaidaKeyError("api_format");
  let status = 0;
  try {
    const url = new URL("https://api.qaida.io/parse");
    url.searchParams.set("q", "Алматы, Абая 10");
    url.searchParams.set("top_k", "1");
    status = (await fetch(url, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(10000) })).status;
  } catch {
    throw new QaidaKeyError("network");
  }
  if (status === 401 || status === 403) throw new QaidaKeyError("api_rejected");
  // 429/5xx say nothing about the key itself, so they do not block saving.
}

async function save(kind: "api" | "browser", value: string) {
  const db = await getDb();
  if (!db) throw Error("database_unavailable");
  const encryptedValue = encryptSetting(value);
  await db
    .insert(appSecrets)
    .values({ key: NAMES[kind], encryptedValue })
    .onDuplicateKeyUpdate({ set: { encryptedValue } });
  stored[kind] = value;
}

export async function saveQaidaKeys(input: { apiKey?: string; browserKey?: string }) {
  const apiKey = input.apiKey?.trim() || "",
    browserKey = input.browserKey?.trim() || "";
  if (!apiKey && !browserKey) throw new QaidaKeyError("empty");
  if (browserKey && !QAIDA_BROWSER_KEY_RE.test(browserKey)) throw new QaidaKeyError("browser_format");
  if (apiKey) await checkQaidaApiKey(apiKey);
  if (apiKey) await save("api", apiKey);
  if (browserKey) await save("browser", browserKey);
  loadedAt = Date.now();
  return qaidaStatus();
}

export const qaidaStatus = () => ({ api: Boolean(qaidaApiKey()), browser: Boolean(qaidaBrowserKey()) });
