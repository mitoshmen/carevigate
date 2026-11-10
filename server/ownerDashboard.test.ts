import {describe,it,expect,vi,afterEach} from 'vitest';
import express from 'express';
import {createServer} from 'node:http';
vi.mock('./db',()=>({getDb:vi.fn(async()=>null)}));
import {getDb} from './db';
import {registerOwnerDashboard} from './ownerDashboard';
describe('Owner dashboard privacy boundary',()=>{
 afterEach(()=>vi.clearAllMocks());
 it('does not read or expose user data without owner authentication',async()=>{
  const app=express();registerOwnerDashboard(app,()=>false);const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try{const port=(server.address() as {port:number}).port;const r=await fetch(`http://127.0.0.1:${port}/api/owner/dashboard`);expect(r.status).toBe(401);expect(getDb).not.toHaveBeenCalled();expect(r.headers.get('cache-control')).toBe('no-store');}finally{await new Promise<void>(r=>server.close(()=>r()));}
 });
 it('returns a safe unavailable response when the database is not ready',async()=>{
  const app=express();registerOwnerDashboard(app,()=>true);const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try{const port=(server.address() as {port:number}).port;const r=await fetch(`http://127.0.0.1:${port}/api/owner/dashboard`);expect(r.status).toBe(503);expect((await r.json()).metrics).toBeUndefined();}finally{await new Promise<void>(r=>server.close(()=>r()));}
 });
});
