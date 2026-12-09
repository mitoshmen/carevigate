import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("./db", () => ({ getDb: vi.fn() }));
import { qaidaPoint, osmPoint, osmSettlement, validCityName, cityPoint, externalRouteLinks, geocodeAddress, routeConfig } from "./clinicRoute";

afterEach(() => vi.unstubAllEnvs());
describe("Directions to a clinic", () => {
  const answer = (level: string, point: unknown) => ({ results: [{ point, match: { level } }] });
  it("takes the building point from a Qaida answer", () => {
    expect(qaidaPoint(answer("house", [76.9466, 43.2421]))).toEqual([76.9466, 43.2421]);
    expect(qaidaPoint(answer("street", [71.41, 51.14]))).toEqual([71.41, 51.14]);
    // Qaida's route API answers "points" to coordinates with more than 6 decimals.
    expect(qaidaPoint(answer("house", [76.94656372070312, 43.242069244384766]))).toEqual([76.946564, 43.242069]);
  });
  it("refuses a city-level point, a missing point or one outside Kazakhstan", () => {
    expect(qaidaPoint(answer("city", [76.9, 43.2]))).toBeNull();
    expect(qaidaPoint(answer("house", [null, null]))).toBeNull();
    expect(qaidaPoint(answer("house", [37.6, 55.7]))).toBeNull();
    expect(qaidaPoint({ results: [] })).toBeNull();
    expect(qaidaPoint("bad")).toBeNull();
  });
  it("builds app links from coordinates, or from the address when there are none", () => {
    const withPoint = externalRouteLinks("Клиника", "Алматы, Абая 10", [76.9466, 43.2421]);
    expect(Object.keys(withPoint)).toEqual(["google"]);
    expect(withPoint.google).toContain("destination=43.2421%2C76.9466");
    const byAddress = externalRouteLinks("Клиника", "Алматы, Абая 10", null);
    expect(byAddress.google).toContain(encodeURIComponent("Клиника, Алматы, Абая 10"));
  });
  it("keeps the server key on the server and hands out only the browser key", () => {
    vi.stubEnv("QAIDA_API_KEY", "server-secret");
    vi.stubEnv("QAIDA_BROWSER_KEY", "browser-key");
    expect(JSON.stringify(routeConfig())).not.toContain("server-secret");
    expect(routeConfig()).toMatchObject({ map: true, browserKey: "browser-key", geocoder: true });
  });
  it("asks Qaida with the key in the X-Api-Key header and caches the answer", async () => {
    vi.stubEnv("QAIDA_API_KEY", "k".repeat(48));
    const calls: any[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), key: init.headers["X-Api-Key"] });
      return new Response(JSON.stringify(answer("house", [76.95, 43.24])), { status: 200 });
    }) as any;
    try {
      expect(await geocodeAddress("Алматы, Абая 10 test-cache")).toEqual([76.95, 43.24]);
      expect(await geocodeAddress("Алматы, Абая 10 test-cache")).toEqual([76.95, 43.24]);
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("https://api.qaida.io/parse?");
    expect(calls[0].url).not.toContain("kkkk");
    expect(calls[0].key).toBe("k".repeat(48));
  });
  it("falls back to OpenStreetMap without a Qaida key, naming the app", async () => {
    vi.stubEnv("QAIDA_API_KEY", "");
    const real = globalThis.fetch, calls: { url: string; ua: string }[] = [];
    globalThis.fetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), ua: init?.headers?.["User-Agent"] });
      return new Response(JSON.stringify([{ lat: "43.24", lon: "76.95", addresstype: "building" }]), { status: 200 });
    }) as typeof fetch;
    try {
      expect(await geocodeAddress("Алматы, Абая 10 osm-test")).toEqual([76.95, 43.24]);
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("https://nominatim.openstreetmap.org/search?");
    expect(calls[0].url).toContain("countrycodes=kz");
    expect(calls[0].ua).toMatch(/^Carevigate\//);
  });
  it("ignores city-wide and out-of-country answers from OpenStreetMap", () => {
    expect(osmPoint([{ lat: "43.25", lon: "76.92", addresstype: "city" }])).toBeNull();
    expect(osmPoint([{ lat: "55.75", lon: "37.62", addresstype: "building" }])).toBeNull();
    expect(osmPoint([])).toBeNull();
    expect(osmPoint([{ lat: "51.13", lon: "71.43", addresstype: "building" }])).toEqual([71.43, 51.13]);
  });
  it("finds a town centre for patients from another city", async () => {
    expect(osmSettlement([{ lat: "49.80", lon: "73.10", addresstype: "city" }])).toEqual([73.1, 49.8]);
    expect(osmSettlement([{ lat: "49.80", lon: "73.10", addresstype: "building" }])).toBeNull();
    expect(osmSettlement([{ lat: "55.75", lon: "37.62", addresstype: "city" }])).toBeNull();
    expect(validCityName("Караганда")).toBe(true);
    expect(validCityName("Усть-Каменогорск")).toBe(true);
    expect(validCityName("<script>")).toBe(false);
    expect(validCityName("a".repeat(80))).toBe(false);
    const real = globalThis.fetch, calls: string[] = [];
    globalThis.fetch = (async (url: any) => {
      calls.push(String(url));
      return new Response(JSON.stringify([{ lat: "49.80", lon: "73.10", addresstype: "city" }]), { status: 200 });
    }) as typeof fetch;
    try {
      expect(await cityPoint("Караганда")).toEqual([73.1, 49.8]);
      expect(await cityPoint("караганда ")).toEqual([73.1, 49.8]);
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("featureType=settlement");
  });
});
