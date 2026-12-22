import { randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
/** Extra application origins are server-owned exact HTTPS origins, never request hosts or wildcards. */
export function isTrustedOrigin(origin: string | undefined, primary: string): boolean {
  if (!origin || origin === 'null' || !primary) return false;
  if (origin === primary) return true;
  return (process.env.APP_TRUSTED_ORIGINS || '').split(',').slice(0,10).some(value => {
    const entry=value.trim();
    try {
      const u=new URL(entry);
      return u.protocol==='https:' && !u.username && !u.password && u.pathname==='/' && !u.search && !u.hash && !u.hostname.includes('*') && u.origin===entry && origin===entry;
    } catch { return false; }
  });
}
/** Keep old public bookmarks on the canonical host without redirecting provider callbacks. */
export function canonicalPublicHost(req:Request,res:Response,next:NextFunction){
 if(process.env.NODE_ENV!=='production'||req.path==='/api'||req.path.startsWith('/api/'))return next();
 try {
  const canonical=new URL(process.env.APP_PUBLIC_ORIGIN||'');
  if(canonical.protocol==='https:'&&canonical.hostname==='carevigate.com'&&req.hostname==='dentalx-ai-update.onrender.com'){
   res.set('Cache-Control','no-store').redirect(302,canonical.origin+req.originalUrl);return;
  }
 }catch{}
 next();
}
/** On Render every request passes Cloudflare and the proxies, so req.ip is a proxy shared by many visitors.
 * Cloudflare overwrites cf-connecting-ip, which makes it safe to trust there and only there. */
export function clientKey(req: Request, env: NodeJS.ProcessEnv = process.env): string {
  const edge = env.RENDER ? req.headers?.['cf-connecting-ip'] : undefined;
  return (typeof edge === 'string' && edge) || req.ip || req.socket.remoteAddress || "unknown";
}
/** In-process protection. An upstream WAF is still needed for distributed/volumetric attacks. */
export function createApiLimiter({
  limit = 180,
  windowMs = 60000,
  maxKeys = 10000,
  now = Date.now,
} = {}) {
  const buckets = new Map<string, { count: number; until: number }>();
  let sweepAt = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    const time = now();
    if (time >= sweepAt) {
      for (const [k, v] of buckets) if (v.until <= time) buckets.delete(k);
      sweepAt = time + 10000;
    }
    const key = clientKey(req);
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= time) {
      if (!bucket && buckets.size >= maxKeys) {
        res
          .set("Retry-After", "10")
          .status(429)
          .json({ error: "Сервер занят. Повторите через несколько секунд." });
        return;
      }
      bucket = { count: 0, until: time + windowMs };
      buckets.set(key, bucket);
    }
    if (++bucket.count > limit) {
      res
        .set({
          "Retry-After": String(
            Math.max(1, Math.ceil((bucket.until - time) / 1000))
          ),
          "Cache-Control": "no-store",
        })
        .status(429)
        .json({ error: "Слишком много запросов. Подождите немного." });
      return;
    }
    next();
  };
}
export function securityHeaders(
  production = process.env.NODE_ENV === "production"
) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      // Applies before every route, including owner routes registered ahead of other middleware.
      // Personal data from the API must not be readable when another site embeds it.
      res.set({"Cache-Control":"no-store, private", "Pragma":"no-cache", "Expires":"0", "Cross-Origin-Resource-Policy":"same-origin"});
    }
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "SAMEORIGIN",
      "Permissions-Policy":
        "geolocation=(self), microphone=(self), camera=(self), payment=()",
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
      "X-Permitted-Cross-Domain-Policies": "none",
    });
    if (production) {
      const nonce = randomBytes(18).toString("base64");
      res.locals.cspNonce = nonce;
      const telegram = req.path === "/api/auth/telegram/start";
      const downloadable =
        /^\/(?:downloads\/.*\.html|download\/dental-x\.html)$/.test(req.path);
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'" +
          (downloadable ? " 'unsafe-inline'" : " 'nonce-" + nonce + "'") +
          (telegram ? " https://telegram.org" : "") +
          " https://*.qaida.io; style-src 'self' 'unsafe-inline' https://*.qaida.io; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.qaida.io; frame-src https://www.openstreetmap.org" +
          (telegram ? " https://oauth.telegram.org" : "") +
          "; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
      );
      if (req.secure) res.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
    }
    next();
  };
}
export function blockPrivateFiles(
  req: Request,
  res: Response,
  next: NextFunction
) {
  let path: string;
  try {
    path = decodeURIComponent(req.path);
  } catch {
    res.status(400).end();
    return;
  }
  if (
    /(?:^|\/)\.(?!well-known(?:\/|$))|(?:^|\/)(?:node_modules|server|drizzle|\.git)(?:\/|$)|(?:^|\/)(?:package(?:-lock)?\.json|pnpm-lock\.yaml|Dockerfile|docker-compose\.ya?ml)(?:$|\/)|\.(?:map|sql|sqlite3?|db|pem|key|p12|pfx|bak|old|orig|swp)(?:$|\/)/i.test(
      path
    )
  ) {
    res.status(404).set("Cache-Control", "no-store").end();
    return;
  }
  next();
}

export function createApiConcurrency(maxActive = 64) {
  let active = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === "/health") {
      next();
      return;
    }
    if (active >= maxActive) {
      res
        .set("Retry-After", "3")
        .status(503)
        .json({ error: "Сервис занят. Повторите немного позже." });
      return;
    }
    active++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        active--;
      }
    };
    res.once("finish", release);
    res.once("close", release);
    next();
  };
}
