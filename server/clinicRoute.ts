import type { Express } from "express";
import { and, eq } from "drizzle-orm";
import { db, guard } from "./appointments";
import { bookingClinics } from "../drizzle/schema";
import { qaidaApiKey, qaidaBrowserKey, refreshQaidaKeys } from "./qaidaSettings";

/**
 * Directions to a clinic. The server key (QAIDA_API_KEY) turns the clinic's
 * address into coordinates on our side and never reaches the browser. The
 * browser key (QAIDA_BROWSER_KEY) is bound by Qaida to our site and only
 * draws the map and route, so it is safe to hand to the page.
 */
const QAIDA_API = "https://api.qaida.io";
const CACHE_MS = 24 * 3600000;
const cache = new Map<string, { point: [number, number] | null; at: number }>();
let active = 0;

export const routeConfig = () => ({
  map: Boolean(qaidaBrowserKey()),
  browserKey: qaidaBrowserKey() || null,
  geocoder: Boolean(qaidaApiKey()),
});

/** About 10 cm: Qaida's route API refuses points with more decimals. */
const six = (n: number) => Math.round(n * 1e6) / 1e6;

/** Reads the best candidate's [lon, lat] from a Qaida /parse answer, only inside Kazakhstan. */
export function qaidaPoint(data: unknown): [number, number] | null {
  const results = (data as { results?: unknown })?.results;
  const first = (Array.isArray(results) ? results[0] : null) as {
    point?: unknown;
    match?: { level?: unknown };
  } | null;
  // A point for a whole city or region would send people to its centre, not the clinic.
  if (!first || !["house", "street"].includes(String(first.match?.level))) return null;
  const point = first.point;
  if (!Array.isArray(point) || point.length !== 2) return null;
  const [lon, lat] = point;
  if (
    typeof lon !== "number" ||
    typeof lat !== "number" ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < 46 ||
    lon > 88 ||
    lat < 40 ||
    lat > 56
  )
    return null;
  return [six(lon), six(lat)];
}

/**
 * Fallback when Qaida has no key or no answer: OpenStreetMap's public geocoder.
 * Its rules allow light use with a clear app name, one request a second and
 * cached answers, which suits a short list of clinics.
 */
let osmChain: Promise<unknown> = Promise.resolve();
let osmLast = 0;
export function osmPoint(data: unknown): [number, number] | null {
  const first = Array.isArray(data) ? (data[0] as { lat?: unknown; lon?: unknown; addresstype?: unknown }) : null;
  if (!first) return null;
  // A whole city or region would send people to its centre, not the clinic.
  if (["city", "town", "state", "country", "county", "region", "municipality"].includes(String(first.addresstype))) return null;
  const lat = Number(first.lat), lon = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lon < 46 || lon > 88 || lat < 40 || lat > 56) return null;
  return [six(lon), six(lat)];
}
async function osmGeocode(address: string): Promise<[number, number] | null> {
  const run = osmChain.then(async () => {
    const wait = osmLast + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    osmLast = Date.now();
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", address);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("countrycodes", "kz");
    url.searchParams.set("limit", "1");
    const r = await fetch(url, {
      headers: { "User-Agent": "Carevigate/1.0 (+https://carevigate.com)", "Accept-Language": "ru" },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? osmPoint(await r.json()) : null;
  });
  osmChain = run.catch(() => null);
  return run.catch(() => null);
}
/** A town or city centre, for showing a patient from elsewhere a map of their own area. */
export function osmSettlement(data: unknown): [number, number] | null {
  const first = Array.isArray(data) ? (data[0] as { lat?: unknown; lon?: unknown; addresstype?: unknown }) : null;
  if (!first || !["city", "town", "village", "hamlet", "suburb", "municipality", "county"].includes(String(first.addresstype))) return null;
  const lat = Number(first.lat), lon = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lon < 46 || lon > 88 || lat < 40 || lat > 56) return null;
  return [six(lon), six(lat)];
}
export const validCityName = (q: string) => /^[\p{L}][\p{L} .'-]{1,59}$/u.test(q);
const cities = new Map<string, { point: [number, number] | null; at: number }>();
let cityWaiting = 0;
export async function cityPoint(name: string, now = Date.now()) {
  const key = name.trim().toLocaleLowerCase("ru");
  if (!validCityName(key)) return null;
  const hit = cities.get(key);
  if (hit && now - hit.at < 7 * 86400000) return hit.point;
  // Nominatim allows one request a second; a long queue means someone is flooding the endpoint.
  if (cityWaiting >= 5) return null;
  cityWaiting++;
  const run = osmChain.then(async () => {
    const wait = osmLast + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    osmLast = Date.now();
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", key);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("countrycodes", "kz");
    url.searchParams.set("featureType", "settlement");
    url.searchParams.set("limit", "1");
    const r = await fetch(url, {
      headers: { "User-Agent": "Carevigate/1.0 (+https://carevigate.com)", "Accept-Language": "ru" },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? osmSettlement(await r.json()) : null;
  });
  osmChain = run.catch(() => null);
  try {
    const point = await run;
    cities.set(key, { point, at: point ? now : now - 7 * 86400000 + 3600000 });
    if (cities.size > 300) cities.delete(cities.keys().next().value!);
    return point;
  } catch {
    return null;
  } finally {
    cityWaiting--;
  }
}
const pending = new Set<string>();
/**
 * For lists: the cached point right away, or null while the address is looked
 * up in the background so the list never waits on a geocoder.
 */
export function peekPoint(address: string, now = Date.now()): [number, number] | null {
  const hit = cache.get(address);
  if (hit && now - hit.at < CACHE_MS) return hit.point;
  if (!pending.has(address) && pending.size < 20) {
    pending.add(address);
    void geocodeAddress(address, now).finally(() => pending.delete(address));
  }
  return null;
}
export async function geocodeAddress(address: string, now = Date.now()) {
  if (!address.trim()) return null;
  const hit = cache.get(address);
  if (hit && now - hit.at < CACHE_MS) return hit.point;
  const fromQaida = await qaidaGeocode(address, now);
  const point = fromQaida ?? (await osmGeocode(address));
  // Which geocoder found the clinic, so a Qaida key or coverage problem shows in the log.
  console.info("[Route] geocoded", fromQaida ? "qaida" : point ? "osm" : "none");
  // Remember misses for an hour only, so a fixed address or a new key is picked up soon.
  cache.set(address, { point, at: point ? now : now - CACHE_MS + 3600000 });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return point;
}
async function qaidaGeocode(address: string, now = Date.now()) {
  const key = qaidaApiKey();
  if (!key) return null;
  if (active >= 3) return null;
  active++;
  try {
    const url = new URL("/parse", QAIDA_API);
    url.searchParams.set("q", address.slice(0, 200));
    url.searchParams.set("top_k", "1");
    const r = await fetch(url, {
      headers: { "X-Api-Key": key },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      console.warn("[Route] qaida_parse_failed", r.status);
      return null;
    }
    return qaidaPoint(await r.json());
  } catch {
    console.warn("[Route] qaida_parse_failed network");
    return null;
  } finally {
    active--;
  }
}

/** Links that open turn-by-turn directions in the apps people already have. */
export function externalRouteLinks(
  name: string,
  address: string,
  point: [number, number] | null
) {
  const label = [name, address].filter(Boolean).join(", ");
  if (point) {
    const [lon, lat] = point;
    return {
      google:
        "https://www.google.com/maps/dir/?api=1&destination=" + lat + "%2C" + lon,
    };
  }
  const q = encodeURIComponent(label);
  return {
    google: "https://www.google.com/maps/dir/?api=1&destination=" + q,
  };
}

export function registerClinicRouteRoutes(app: Express) {
  app.get("/api/route/city", async (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!validCityName(q)) {
      res.status(400).json({ error: "Укажите название города." });
      return;
    }
    res.json({ point: await cityPoint(q) });
  });
  app.get("/api/route/config", async (_req, res) => {
    await refreshQaidaKeys();
    res.set("Cache-Control", "no-store").json(routeConfig());
  });
  app.get(
    "/api/route/clinic/:id",
    guard(async (req, res) => {
      res.set("Cache-Control", "no-store");
      const id = String(req.params.id);
      if (!/^[A-Za-z0-9-]{1,36}$/.test(id)) {
        res.status(400).json({ error: "Неверная клиника." });
        return;
      }
      const [c] = await (await db())
        .select({ name: bookingClinics.name, address: bookingClinics.address })
        .from(bookingClinics)
        .where(and(eq(bookingClinics.id, id), eq(bookingClinics.active, true)))
        .limit(1);
      if (!c) {
        res.status(404).json({ error: "Клиника не найдена." });
        return;
      }
      await refreshQaidaKeys();
      const point = await geocodeAddress(c.address);
      res.json({
        name: c.name,
        address: c.address,
        point,
        links: externalRouteLinks(c.name, c.address, point),
      });
    })
  );
}
