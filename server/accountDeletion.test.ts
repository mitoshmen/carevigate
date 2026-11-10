import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { getDb } from './db';
import { registerSocialAuthRoutes } from './socialAuth';
import { registerPrivacyRoutes } from './privacyRoutes';
vi.mock('./db',()=>({getDb:vi.fn().mockResolvedValue(null)}));
let server: Server;
let origin: string;
const publicOrigin='https://dental.example';
beforeAll(async()=>{
 const app=express();app.use(express.json());registerSocialAuthRoutes(app);registerPrivacyRoutes(app);
 server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();if(!address||typeof address==='string')throw new Error('No address');
 origin=`http://127.0.0.1:${address.port}`;
});
afterAll(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
afterEach(()=>{vi.unstubAllEnvs();vi.mocked(getDb).mockReset();vi.mocked(getDb).mockResolvedValue(null);});
function sessionDb(authenticatedAt: Date){
 const session={id:'test-session',userId:'test-user',authenticatedAt,expiresAt:new Date(Date.now()+60000)};
 const chain={from:vi.fn().mockReturnThis(),where:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue([session])};
 const db={select:vi.fn(()=>chain),transaction:vi.fn()};
 vi.mocked(getDb).mockResolvedValue(db as never);return db;
}
const request=(body:unknown,extra:Record<string,string>={})=>fetch(origin+'/api/auth/account',{
 method:'DELETE',headers:{'Content-Type':'application/json',Origin:publicOrigin,Cookie:'dentalx_session=test-cookie',...extra},body:JSON.stringify(body)
});
describe('account deletion safeguards',()=>{
 it('rejects cross-site deletion before touching data',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN',publicOrigin);
  const response=await request({confirmation:'DELETE'},{Origin:'https://attacker.example'});
  expect(response.status).toBe(403);expect(getDb).not.toHaveBeenCalled();
 });
 it('requires an active server-side session',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN',publicOrigin);
  expect((await request({confirmation:'DELETE'})).status).toBe(401);
 });
 it('requires recent reauthentication and never starts a transaction for stale sessions',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN',publicOrigin);const db=sessionDb(new Date(Date.now()-6*60000));
  const response=await request({confirmation:'DELETE'});
  expect(response.status).toBe(403);expect((await response.json()).code).toBe('reauth_required');
  expect(db.transaction).not.toHaveBeenCalled();
 });
 it('requires explicit irreversible-deletion confirmation',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN',publicOrigin);const db=sessionDb(new Date());
  expect((await request({confirmation:'yes'})).status).toBe(400);expect(db.transaction).not.toHaveBeenCalled();
 });
 it('does not claim success if the database transaction fails',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN',publicOrigin);const db=sessionDb(new Date());
  db.transaction.mockRejectedValue(new Error('test database failure'));
  const response=await request({confirmation:'DELETE'});expect(response.status).toBe(503);
  expect((await response.json()).deleted).toBeUndefined();
 });
 it('offers public deletion instructions without exposing operator values as executable HTML',async()=>{
  vi.stubEnv('SITE_OPERATOR_NAME','<script>unsafe</script>');vi.stubEnv('SITE_CONTACT_EMAIL','');
  const privacy=await fetch(origin+'/privacy',{redirect:'manual'});expect(privacy.status).toBe(302);expect(privacy.headers.get('location')).toBe('/demo/privacy.html');
  const deletion=await (await fetch(origin+'/delete-account')).text();
  expect(deletion).toContain('&lt;script&gt;unsafe&lt;/script&gt;');expect(deletion).toContain('confirmation');expect(deletion).toContain('/api/auth/account');
  expect(deletion).toContain('intent=');
 });
});
