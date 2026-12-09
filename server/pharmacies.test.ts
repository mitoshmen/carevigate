import { describe, it, expect, vi, afterEach } from "vitest";
import express from "express";
import { createServer } from "node:http";
import { nearestPharmacies, pharmacyQueryPoint, registerPharmacyRoutes } from "./pharmacies";

const realFetch = globalThis.fetch;
const from: [number, number] = [43.238, 76.945];
const overpass = {
  elements: [
    { type: "node", lat: 43.26, lon: 76.95, tags: { amenity: "pharmacy", name: "Далёкая", "addr:street": "Абая", "addr:housenumber": "10" } },
    { type: "node", lat: 43.2385, lon: 76.9455, tags: { amenity: "pharmacy", name: "Europharma", opening_hours: "24/7", phone: "+7 727 000 00 00" } },
    { type: "way", center: { lat: 43.24, lon: 76.946 }, tags: { amenity: "pharmacy", "name:ru": "Аптека №1", name: "Дәріхана №1", opening_hours: "Mo-Su 08:00-22:00" } },
    { type: "node", lat: 43.2385, lon: 76.9455, tags: { amenity: "pharmacy", name: "Europharma", opening_hours: "24/7" } },
    { type: "node", tags: { name: "Без координат" } },
  ],
};

describe("Pharmacies near the patient", () => {
  it("accepts only points in Kazakhstan, rounded to about 100 m", () => {
    expect(pharmacyQueryPoint("43.23812", "76.94549")).toEqual([43.238, 76.945]);
    expect(pharmacyQueryPoint("55.75", "37.61")).toBeNull();
    expect(pharmacyQueryPoint("x", "76.9")).toBeNull();
  });
  it("sorts by distance, prefers Russian names, marks 24/7 and drops duplicates", () => {
    const list = nearestPharmacies(overpass, from);
    expect(list.map(p => p.name)).toEqual(["Europharma", "Аптека №1", "Далёкая"]);
    expect(list[0]).toMatchObject({ allDay: true, phone: "+7 727 000 00 00", point: [76.9455, 43.2385] });
    expect(list[1].hours).toBe("Mo-Su 08:00-22:00");
    expect(list[2].address).toBe("Абая, 10");
    expect(list[0].km).toBeLessThan(list[1].km);
  });
  it("puts a named pharmacy with an address ahead of a nameless one just as close", () => {
    const list = nearestPharmacies({ elements: [
      { lat: 43.2381, lon: 76.9451, tags: { amenity: "pharmacy" } },
      { lat: 43.2395, lon: 76.9455, tags: { amenity: "pharmacy", name: "Аптека «Здоровье»", "addr:street": "Абая", "addr:housenumber": "12" } },
    ] }, from);
    expect(list.map(p => p.name)).toEqual(["Аптека «Здоровье»", "Аптека"]);
  });
  it("returns nothing for a broken answer", () => {
    expect(nearestPharmacies({}, from)).toEqual([]);
    expect(nearestPharmacies(null, from)).toEqual([]);
  });
});

describe("GET /api/places/pharmacies", () => {
  afterEach(() => vi.unstubAllGlobals());
  async function call(qs: string) {
    const app = express();
    registerPharmacyRoutes(app);
    const server = createServer(app);
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as { port: number };
    try {
      const r = await realFetch("http://127.0.0.1:" + port + "/api/places/pharmacies" + qs);
      return { status: r.status, body: await r.json() };
    } finally {
      server.close();
    }
  }
  it("asks Overpass once per area and answers from the cache after that", async () => {
    const upstream = vi.fn(async () => new Response(JSON.stringify(overpass), { status: 200 }));
    vi.stubGlobal("fetch", upstream);
    const a = await call("?lat=43.2381&lon=76.9451");
    const b = await call("?lat=43.2379&lon=76.9449");
    expect(a.status).toBe(200);
    expect(a.body.pharmacies[0].name).toBe("Europharma");
    expect(b.body).toEqual(a.body);
    expect(upstream).toHaveBeenCalledTimes(1);
    const sent = String((upstream.mock.calls[0] as unknown as [string, RequestInit])[1].body);
    expect(sent).toContain("around%3A5000%2C43.238%2C76.945");
  });
  it("tries the next Overpass server when one refuses", async () => {
    const upstream = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify(overpass), { status: 200 }));
    vi.stubGlobal("fetch", upstream);
    const r = await call("?lat=43.25&lon=76.92");
    expect(r.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(String(upstream.mock.calls[1][0])).toContain("maps.mail.ru");
  });
  it("rejects a missing place and reports an upstream failure without details", async () => {
    const upstream = vi.fn(async () => new Response("busy", { status: 429 }));
    vi.stubGlobal("fetch", upstream);
    expect((await call("?lat=&lon=")).status).toBe(400);
    const r = await call("?lat=51.128&lon=71.43");
    expect(r.status).toBe(502);
    expect(r.body.error).toMatch(/аптеки/);
    expect(upstream).toHaveBeenCalledTimes(3);
  });
});
