import { describe, it, expect } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { registerPublicRoutes } from './publicRoutes';
describe('public section bookmarks', () => {
  it('serves standalone section URLs, preserves legacy tools and does not swallow unknown URLs', async () => {
    const app=express();registerPublicRoutes(app,path.resolve('demo/index.html'));
    app.use((_q,s)=>s.status(404).json({error:'missing'}));
    const server=createServer(app);
    await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+(server.address() as any).port;
    try {
      for(const url of ['/demo/facilities','/demo/booking','/demo/product','/demo/navigation?hospital=test','/demo/family','/demo/profile/']) {
        const r=await fetch(base+url,{redirect:'manual'});expect(r.status).toBe(200);expect(await r.text()).toContain('<base href="/demo/">');
      }
      const alias=await fetch(base+'/demo/care',{redirect:'manual'});expect(alias.status).toBe(302);expect(alias.headers.get('location')).toBe('/demo/visits');
      const removed=await fetch(base+'/demo/about',{redirect:'manual'});expect(removed.status).toBe(302);expect(removed.headers.get('location')).toBe('/demo/');
      const owner=await fetch(base+'/demo/owner',{redirect:'manual'});expect(owner.status).toBe(302);expect(owner.headers.get('location')).toBe('/demo/#owner');
      for(const path of ['/api/missing','/demo/missing.js','/demo/unknown','/demo/https://other.example']) {
        expect((await fetch(base+path,{redirect:'manual'})).status).toBe(404);
      }
    } finally { await new Promise<void>(r=>server.close(()=>r())); }
  });
});
