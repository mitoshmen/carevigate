import { describe, it, expect } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import { registerPublicRoutes } from './publicRoutes';
describe('public section bookmarks', () => {
  it('redirects known sections and preserves query values without swallowing real 404s', async () => {
    const app=express();registerPublicRoutes(app);
    app.use((_q,s)=>s.status(404).json({error:'missing'}));
    const server=createServer(app);
    await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+(server.address() as any).port;
    try {
      for(const [from,to] of [['/demo/family','/demo/#family'],['/demo/profile/?from=calendar','/demo/?from=calendar#profile'],['/demo/owner','/demo/#owner']]) {
        const r=await fetch(base+from,{redirect:'manual'});
        expect(r.status).toBe(302);expect(r.headers.get('location')).toBe(to);
      }
      for(const path of ['/api/missing','/demo/missing.js','/demo/unknown','/demo/https://other.example']) {
        expect((await fetch(base+path,{redirect:'manual'})).status).toBe(404);
      }
    } finally { await new Promise<void>(r=>server.close(()=>r())); }
  });
});
