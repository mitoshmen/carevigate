import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { cacheHeaders, currentDemoBuild } from "./_core/staticCache";

const headers = (build: string | null, file: string, v?: string) => {
  const set: Record<string, string> = {};
  const res = { req: { query: v ? { v } : {} }, setHeader: (k: string, value: string) => (set[k] = value) };
  cacheHeaders(build)(res as never, file);
  return set["Cache-Control"];
};

describe("static cache headers", () => {
  it("keeps this build's scripts and styles for a year", () => {
    expect(headers("abc123", "/x/demo/app.js", "abc123")).toBe("public, max-age=31536000, immutable");
    expect(headers("abc123", "/x/demo/app.css", "abc123")).toBe("public, max-age=31536000, immutable");
  });
  it("does not pin a file asked for with another build or none", () => {
    expect(headers("abc123", "/x/demo/app.js", "old999")).toBeUndefined();
    expect(headers("abc123", "/x/demo/app.js")).toBeUndefined();
    expect(headers(null, "/x/demo/app.js", "abc123")).toBeUndefined();
    expect(headers("abc123", "/x/demo/index.html", "abc123")).toBeUndefined();
  });
  it("keeps pictures for a week", () => {
    expect(headers("abc123", "/x/demo/carevigate-logo.webp")).toBe("public, max-age=604800");
  });
  it("reads the build id from the demo page", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-"));
    fs.mkdirSync(path.join(dir, "demo"));
    fs.writeFileSync(path.join(dir, "demo", "index.html"), '<head><meta name="dental-build" content="7d0b27364061">');
    expect(currentDemoBuild(dir)).toBe("7d0b27364061");
    expect(currentDemoBuild(path.join(dir, "missing"))).toBeNull();
  });
});
