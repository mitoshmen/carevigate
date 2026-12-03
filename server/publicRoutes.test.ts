import { describe, it, expect } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { registerPublicRoutes } from './publicRoutes';
describe('clean public addresses and old bookmarks', () => {
  it('serves root and sections, preserves queries, and keeps API/assets outside document redirects', async () => {
    const app=express();registerPublicRoutes(app,path.resolve('demo/index.html'));
    app.use((_q,s)=>s.status(404).json({error:'missing'}));
    const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+(server.address() as any).port;
    try {
      for(const url of ['/','/facilities','/booking','/product','/navigation?hospital=test','/family','/profile/']) {
        const r=await fetch(base+url,{redirect:'manual'});expect(r.status).toBe(200);expect(await r.text()).toContain('<base href="/demo/">');
      }
      for(const [from,to] of [['/billing','/'],['/demo/billing','/'],['/demo/','/'],['/demo/index.html?auth=ok','/?auth=ok'],['/demo/profile','/profile'],['/demo/navigation?hospital=test&from=entrance','/navigation?hospital=test&from=entrance'],['/demo/care','/visits'],['/care','/visits'],['/demo/about','/'],['/demo/owner','/#owner'],['/notifications?linked=1','/?linked=1#notifications']]){
        const r=await fetch(base+from,{redirect:'manual'});expect(r.status).toBe(302);expect(r.headers.get('location')).toBe(to);
      }
      const sw=await fetch(base+'/sw.js');expect(sw.status).toBe(200);expect(sw.headers.get('content-type')).toContain('javascript');expect(await sw.text()).toContain('APP_PAGES');
      for(const url of ['/api/missing','/demo/missing.js','/demo/unknown','/demo/https://other.example'])expect((await fetch(base+url,{redirect:'manual'})).status).toBe(404);
    } finally {await new Promise<void>(r=>server.close(()=>r()));}
  });
});
