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
  return [lon, lat];
}

export async function geocodeAddress(address: string, now = Date.now()) {
  const key = qaidaApiKey();
  if (!key || !address.trim()) return null;
  const hit = cache.get(address);
  if (hit && now - hit.at < CACHE_MS) return hit.point;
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
    const point = qaidaPoint(await r.json());
    cache.set(address, { point, at: now });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return point;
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
      twoGis: "https://2gis.kz/directions/points/%7C" + lon + "%2C" + lat,
      google:
        "https://www.google.com/maps/dir/?api=1&destination=" + lat + "%2C" + lon,
      yandex: "https://yandex.kz/maps/?rtext=~" + lat + "%2C" + lon + "&rtt=auto",
    };
  }
  const q = encodeURIComponent(label);
  return {
    twoGis: "https://2gis.kz/search/" + q,
    google: "https://www.google.com/maps/dir/?api=1&destination=" + q,
    yandex: "https://yandex.kz/maps/?text=" + q,
  };
}

export function registerClinicRouteRoutes(app: Express) {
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
