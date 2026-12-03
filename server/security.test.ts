import {requireSameOrigin} from "./socialAuth";
import {vi} from "vitest";
import { registerPrivacyRoutes } from "./privacyRoutes";
import { describe, it, expect } from "vitest";
import express from "express";
import { createServer } from "node:http";
import {
  canonicalPublicHost,
  isTrustedOrigin,
  createApiLimiter,
  createApiConcurrency,
  securityHeaders,
  blockPrivateFiles,
} from "./security";
async function withApp(
  app: express.Express,
  run: (url: string) => Promise<void>
) {
  const s = createServer(app);
  await new Promise<void>(r => s.listen(0, "127.0.0.1", r));
  try {
    await run("http://127.0.0.1:" + (s.address() as any).port);
  } finally {
    await new Promise<void>(r => s.close(() => r()));
  }
}
describe("application security controls", () => {
  it("accepts only explicitly configured HTTPS aliases without trusting the request host",()=>{
    vi.stubEnv('APP_TRUSTED_ORIGINS','https://carevigate.com,https://*.evil.test,http://insecure.test,https://bad.test/path,https://user:pass@credentials.test');
    try {
      const primary='https://old.example.test';
      expect(isTrustedOrigin('https://carevigate.com',primary)).toBe(true);
      for(const value of ['https://carevigate.com.evil.test','https://bad.test','https://credentials.test','http://insecure.test','null',undefined])expect(isTrustedOrigin(value,primary)).toBe(false);
    } finally {vi.unstubAllEnvs();}
  });
  it("canonicalizes legacy public addresses but preserves OAuth callbacks and cannot redirect off-site",async()=>{
    vi.stubEnv('NODE_ENV','production');vi.stubEnv('APP_PUBLIC_ORIGIN','https://carevigate.com');
    const app=express();app.set('trust proxy',1);app.use(canonicalPublicHost);app.get('*',(_q,s)=>s.end('ok'));
    try {await withApp(app,async url=>{
      const headers={'X-Forwarded-Host':'dentalx-ai-update.onrender.com'};
      const r=await fetch(url+'/profile?tab=visits',{headers,redirect:'manual'});expect(r.status).toBe(302);expect(r.headers.get('location')).toBe('https://carevigate.com/profile?tab=visits');
      const callback=await fetch(url+'/api/auth/google/callback?code=test',{headers,redirect:'manual'});expect(callback.status).toBe(200);
      const tricky=await fetch(url+'//foreign.test/path',{headers,redirect:'manual'});expect(tricky.headers.get('location')).toBe('https://carevigate.com//foreign.test/path');
    });}finally{vi.unstubAllEnvs();}
  });
  it("marks every API response private before route registration, including errors", async()=>{
    const app=express();app.use(securityHeaders(true));
    app.get('/api/owner/clinic-desk/crm',(_q,s)=>s.status(401).json({error:'login'}));
    app.get('/api/health',(_q,s)=>s.json({ok:true}));
    await withApp(app,async url=>{for(const p of ['/api/owner/clinic-desk/crm','/api/health']){
      const r=await fetch(url+p);expect(r.headers.get('cache-control')).toContain('no-store');expect(r.headers.get('cache-control')).toContain('private');expect(r.headers.get('pragma')).toBe('no-cache');
    }});
  });
  it("rejects an explicitly foreign Origin even with a trusted Referer", async()=>{
    const app=express();app.post('/api/write',requireSameOrigin,(_q,s)=>s.json({ok:true}));
    await withApp(app,async url=>{
      vi.stubEnv('APP_PUBLIC_ORIGIN','https://carevigate.test');
      try {
        expect((await fetch(url+'/api/write',{method:'POST',headers:{Origin:'https://foreign.test',Referer:'https://carevigate.test/demo/','Sec-Fetch-Site':'same-origin'}})).status).toBe(403);
        expect((await fetch(url+'/api/write',{method:'POST',headers:{Origin:'https://carevigate.test'}})).status).toBe(200);
        expect((await fetch(url+'/api/write',{method:'POST',headers:{Origin:'null'}})).status).toBe(403);
        vi.stubEnv('APP_TRUSTED_ORIGINS','https://carevigate.com');
        expect((await fetch(url+'/api/write',{method:'POST',headers:{Origin:'https://carevigate.com'}})).status).toBe(200);
        expect((await fetch(url+'/api/write',{method:'POST',headers:{Origin:'https://carevigate.com.evil.test'}})).status).toBe(403);
      } finally {vi.unstubAllEnvs();}
    });
  });
  it("bounds the IP table during a changing-address flood", async()=>{
    let now=1000;const app=express();app.set('trust proxy',1);app.use(createApiLimiter({maxKeys:2,windowMs:10000,now:()=>now}));app.get('/',(_q,s)=>s.end('ok'));
    await withApp(app,async url=>{
      for(const ip of ['192.0.2.1','192.0.2.2'])expect((await fetch(url,{headers:{'X-Forwarded-For':ip}})).status).toBe(200);
      expect((await fetch(url,{headers:{'X-Forwarded-For':'192.0.2.3'}})).status).toBe(429);
      now+=11000;expect((await fetch(url,{headers:{'X-Forwarded-For':'192.0.2.3'}})).status).toBe(200);
    });
  });
  it("keeps account deletion executable with a request-specific nonce and Telegram narrowly allowed", async () => {
    const app = express();
    app.use(securityHeaders(true));
    registerPrivacyRoutes(app);
    app.get("/api/auth/telegram/start", (_q, s) => s.end("widget"));
    await withApp(app, async url => {
      const r = await fetch(url + "/delete-account");
      const body = await r.text();
      const nonce = body.match(/<script nonce="([^"]+)"/);
      expect(nonce?.[1]).toBeTruthy();
      expect(r.headers.get("content-security-policy")).toContain(
        "'nonce-" + nonce![1] + "'"
      );
      expect(r.headers.get("content-security-policy")).not.toContain(
        "'unsafe-inline'; style"
      );
      const login = await fetch(url + "/api/auth/telegram/start");
      expect(login.headers.get("content-security-policy")).toContain(
        "https://telegram.org"
      );
      expect(login.headers.get("content-security-policy")).toContain(
        "https://oauth.telegram.org"
      );
    });
  });

  it("caps simultaneous requests and releases capacity", async () => {
    const app = express();
    app.use(createApiConcurrency(1));
    let finish: () => void = () => {};
    let notify: () => void = () => {};
    const entered = new Promise<void>(r => (notify = r));
    app.get("/hold", (_q, s) => {
      finish = () => s.end("done");
      notify();
    });
    app.get("/", (_q, s) => s.end("ok"));
    await withApp(app, async url => {
      const first = fetch(url + "/hold");
      await entered;
      expect((await fetch(url)).status).toBe(503);
      finish();
      expect((await first).status).toBe(200);
      expect((await fetch(url)).status).toBe(200);
    });
  });

  it("limits before reading bodies, ignores forged forwarded headers, and recovers", async () => {
    let now = 1000;
    const app = express();
    app.use(createApiLimiter({ limit: 2, windowMs: 1000, now: () => now }));
    app.get("/", (_q, s) => s.json({ ok: true }));
    await withApp(app, async url => {
      expect((await fetch(url)).status).toBe(200);
      expect(
        (await fetch(url, { headers: { "X-Forwarded-For": "1.2.3.4" } })).status
      ).toBe(200);
      const r = await fetch(url, { headers: { "X-Forwarded-For": "8.8.8.8" } });
      expect(r.status).toBe(429);
      expect(r.headers.get("retry-after")).toBe("1");
      now += 1100;
      expect((await fetch(url)).status).toBe(200);
    });
  });
  it("sets CSP and anti-framing headers while retaining offline export compatibility", async () => {
    const app = express();
    app.use(securityHeaders(true));
    app.get("*", (_q, s) => s.end("ok"));
    await withApp(app, async url => {
      let r = await fetch(url + "/demo/");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("content-security-policy")).toContain(
        "object-src 'none'"
      );
      expect(r.headers.get("content-security-policy")).toContain(
        "script-src 'self' 'nonce-"
      );
      expect(r.headers.get("x-frame-options")).toBe("SAMEORIGIN");
      r = await fetch(url + "/downloads/Dental-X-Demo.html");
      expect(r.headers.get("content-security-policy")).toContain(
        "script-src 'self' 'unsafe-inline'"
      );
    });
  });
  it("does not fall through private file probes to the SPA", async () => {
    const app = express();
    app.use(blockPrivateFiles);
    app.get("*", (_q, s) => s.end("public"));
    await withApp(app, async url => {
      for (const p of [
        "/.env",
        "/.git/config",
        "/server/index.ts",
        "/package.json",
        "/pnpm-lock.yaml",
        "/assets/server.js.map",
        "/backup.sql",
        "/database.sqlite3",
        "/private.pem",
        "/site.key",
        "/index.html.bak",
      ])
        expect((await fetch(url + p)).status).toBe(404);
      expect((await fetch(url + "/demo/app.js")).status).toBe(200);
      expect((await fetch(url + "/.well-known/security.txt")).status).toBe(200);
    });
  });
});
