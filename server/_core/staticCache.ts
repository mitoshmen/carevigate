import type express from "express";
import fs from "fs";
import path from "path";

/** The build id the demo page stamps on its script and style links (?v=…). */
export function currentDemoBuild(distPath: string): string | null {
  try {
    const page = fs.readFileSync(path.join(distPath, "demo", "index.html"), "utf8");
    return page.match(/name="dental-build" content="([0-9a-f]+)"/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Files asked for with this build's ?v= never change under that address, so the
 * phone keeps them for a year instead of asking again for each of ~65 files on
 * every visit. Pictures keep a week; anything else keeps express's default.
 */
export function cacheHeaders(build: string | null) {
  return (res: express.Response, file: string) => {
    const version = res.req?.query?.v;
    if (build && version === build && /\.(?:js|css)$/.test(file)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (/\.(?:png|webp|jpg|svg|ico)$/.test(file)) {
      res.setHeader("Cache-Control", "public, max-age=604800");
    }
  };
}
