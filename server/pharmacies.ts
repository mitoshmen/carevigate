import type { Express } from "express";
import { createApiLimiter } from "./security";

/**
 * Pharmacies near the patient, from OpenStreetMap through the public Overpass API.
 * The browser sends only rounded coordinates (about 100 m), the server asks
 * Overpass, and answers are cached so one district does not ask twice.
 * Nothing about the patient is stored or logged.
 */
// Public Overpass servers; the next one is tried when one refuses or is overloaded.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const RADIUS_M = 5000;
const CACHE_MS = 30 * 60000;
const cache = new Map<string, { list: Pharmacy[]; at: number }>();
let active = 0;
// The mirror that answered last is asked first: a dead first server cost every search seconds.
let lastGood = "";

export type Pharmacy = {
  name: string;
  address: string;
  point: [number, number]; // [lon, lat], as the route map expects
  km: number;
  allDay: boolean;
  hours: string;
  phone: string;
};

/** Accepts a point only on the map of Kazakhstan, rounded to about 100 m. */
export function pharmacyQueryPoint(lat: unknown, lon: unknown): [number, number] | null {
  const a = Number(lat), o = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(o) || a < 40 || a > 56 || o < 46 || o > 88) return null;
  return [Math.round(a * 1000) / 1000, Math.round(o * 1000) / 1000];
}

export function kmBetween(a: [number, number], b: [number, number]) {
  // a and b are [lat, lon].
  const r = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(r(b[0] - a[0]) / 2) ** 2 +
    Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const clean = (v: unknown, max = 120) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Turns an Overpass answer into the nearest pharmacies, closest first. */
export function nearestPharmacies(data: unknown, from: [number, number], limit = 5): Pharmacy[] {
  const elements = (data as { elements?: unknown })?.elements;
  if (!Array.isArray(elements)) return [];
  const seen = new Set<string>();
  const out: Pharmacy[] = [];
  for (const e of elements as Array<{
    lat?: unknown; lon?: unknown; center?: { lat?: unknown; lon?: unknown }; tags?: Record<string, unknown>;
  }>) {
    const lat = Number(e?.lat ?? e?.center?.lat), lon = Number(e?.lon ?? e?.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const t = e.tags || {};
    // Veterinary shops are tagged as pharmacies too; people asking for a pharmacy mean their own medicine.
    if (clean(t.dispensing) === "no" && /вет|vet/i.test(clean(t.name))) continue;
    const name = clean(t["name:ru"]) || clean(t.name) || clean(t["name:kk"]) || clean(t.brand) || "Аптека";
    const street = clean(t["addr:street"]), house = clean(t["addr:housenumber"], 20);
    const address = street ? (house ? street + ", " + house : street) : clean(t["addr:full"]);
    const hours = clean(t.opening_hours, 80);
    const key = name.toLowerCase() + "|" + (address || lat.toFixed(4) + lon.toFixed(4));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      address,
      point: [lon, lat],
      km: Math.round(kmBetween(from, [lat, lon]) * 100) / 100,
      allDay: hours === "24/7",
      hours,
      phone: clean(t.phone || t["contact:phone"], 40),
    });
  }
  // OSM often has a pharmacy without a name or address; one a few hundred metres further that
  // people can actually find on the street is more useful, so it is ranked a little higher.
  const rank = (p: Pharmacy) => p.km + (p.name === "Аптека" ? 0.4 : 0) + (p.address ? 0 : 0.25);
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export async function findPharmacies(from: [number, number], now = Date.now()) {
  const key = from.join(",");
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.list;
  if (active >= 3) throw Object.assign(Error("busy"), { status: 503 });
  active++;
  try {
    const query = `[out:json][timeout:10];nwr["amenity"="pharmacy"](around:${RADIUS_M},${from[0]},${from[1]});out center tags 60;`;
    const deadline = Date.now() + 20000;
    const order = lastGood ? [lastGood, ...OVERPASS.filter(s => s !== lastGood)] : OVERPASS;
    for (const server of order) {
      const left = deadline - Date.now();
      if (left < 2000) break;
      try {
        const r = await fetch(server, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
            "User-Agent": "Carevigate/1.0 (+https://carevigate.com)",
          },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(Math.min(12000, left)),
        });
        if (!r.ok) {
          console.warn("[Pharmacies] overpass_failed", new URL(server).host, r.status);
          continue;
        }
        const data = await r.json();
        if (!Array.isArray(data?.elements)) {
          console.warn("[Pharmacies] overpass_failed", new URL(server).host, "bad_answer");
          continue;
        }
        lastGood = server;
        const list = nearestPharmacies(data, from);
        cache.set(key, { list, at: now });
        if (cache.size > 500) cache.delete(cache.keys().next().value!);
        return list;
      } catch (e) {
        const cause = (e as { cause?: { code?: string } })?.cause?.code || (e as Error)?.name || "error";
        console.warn("[Pharmacies] overpass_failed", new URL(server).host, cause);
      }
    }
    throw Object.assign(Error("upstream"), { status: 502 });
  } finally {
    active--;
  }
}

export function registerPharmacyRoutes(app: Express) {
  app.get("/api/places/pharmacies", createApiLimiter({ limit: 15 }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const from = pharmacyQueryPoint(req.query.lat, req.query.lon);
    if (!from) {
      res.status(400).json({ error: "Не удалось определить место." });
      return;
    }
    try {
      res.json({ pharmacies: await findPharmacies(from) });
    } catch (e) {
      res
        .status((e as { status?: number }).status === 503 ? 503 : 502)
        .json({ error: "Не удалось найти аптеки. Попробуйте ещё раз." });
    }
  });
}
