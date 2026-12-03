import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import express from 'express';
import {createServer,type Server} from 'node:http';
import {randomBytes,scryptSync} from 'node:crypto';
const mocks=vi.hoisted(()=>({session:vi.fn(),db:vi.fn()}));
vi.mock('./socialAuth',async original=>({...await original<typeof import('./socialAuth')>(),getSession:mocks.session}));
vi.mock('./db',()=>({getDb:mocks.db}));
vi.mock('./aiSettings',async original=>({...await original<typeof import('./aiSettings')>(),aiConfigured:vi.fn(async()=>true),saveAIKey:vi.fn()}));
let identityOwner=true;
import {registerOwnerRoutes} from './ownerAuth';
const hash=(value:string)=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(value,salt,32).toString('hex');};
let server:Server,origin:string,app:express.Express;
beforeEach(async()=>{identityOwner=true;mocks.session.mockResolvedValue({userId:'owner-A'});mocks.db.mockResolvedValue({select:()=>({from:()=>({where:async()=>[{provider:'google',email:identityOwner?'owner@example.test':'other@example.test',emailVerified:true}]})})});vi.stubEnv('OWNER_PASSWORD_HASH',hash('test-secret'));vi.stubEnv('OWNER_PIN_HASH',hash('1234'));vi.stubEnv('NODE_ENV','test');vi.stubEnv('OWNER_EMAIL','owner@example.test');vi.stubEnv('GEMINI_API_KEY','test-only');app=express();app.use(express.json());registerOwnerRoutes(app);server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+((server.address() as {port:number}).port);vi.stubEnv('APP_PUBLIC_ORIGIN',origin);});
afterEach(async()=>{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));vi.unstubAllEnvs();});
const login=(password='test-secret',pin='1234',source=origin)=>fetch(origin+'/api/owner/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:source},body:JSON.stringify({email:'owner@example.test',password,pin})});
describe('Owner server authentication',()=>{
 it('requires the actual verified Google account even with correct password fields',async()=>{
  identityOwner=false;expect((await login()).status).toBe(403);
  mocks.session.mockResolvedValue(null);expect((await login()).status).toBe(403);
  expect(await (await fetch(origin+'/api/owner/session')).json()).toMatchObject({authenticated:false});
 });
 it('binds an owner cookie to its authenticated social account',async()=>{
  const r=await login();const cookie=r.headers.get('set-cookie')!.split(';')[0];
  mocks.session.mockResolvedValue({userId:'different-account'});
  expect((await fetch(origin+'/api/owner/status',{headers:{Cookie:cookie}})).status).toBe(401);
  identityOwner=false;expect((await fetch(origin+'/api/owner/status',{headers:{Cookie:cookie}})).status).toBe(403);
 });
 it('bounds password verification during concurrent requests',async()=>{
  const responses=await Promise.all([login(),login(),login()]);
  expect(responses.map(r=>r.status).sort()).toEqual([200,200,429]);
 });
 it('limits guesses across changing addresses and does not accept an oversized credential',async()=>{
  expect((await login('x'.repeat(129))).status).toBe(400);
  app.set('trust proxy',1);vi.stubEnv('OWNER_PASSWORD_HASH','malformed');vi.stubEnv('OWNER_PIN_HASH','malformed');
  for(let i=1;i<=40;i++){
   const r=await fetch(origin+'/api/owner/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Forwarded-For':'192.0.2.'+i},body:JSON.stringify({email:'owner@example.test',password:'wrong',pin:'wrong'})});
   expect(r.status).toBe(401);
  }
  expect((await fetch(origin+'/api/owner/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Forwarded-For':'192.0.2.100'},body:JSON.stringify({email:'owner@example.test',password:'wrong',pin:'wrong'})})).status).toBe(429);
 });
 it('requires the configured owner email and protects AI key updates',async()=>{const bad=await fetch(origin+'/api/owner/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({email:'other@example.test',password:'test-secret',pin:'1234'})});expect(bad.status).toBe(401);expect((await fetch(origin+'/api/owner/ai-key',{method:'PUT',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({key:'not-used'})})).status).toBe(401);});
 it('protects status, rejects foreign origins and needs both credentials',async()=>{expect((await fetch(origin+'/api/owner/status')).status).toBe(401);expect((await login(undefined,undefined,'https://foreign.test')).status).toBe(403);expect((await login('test-secret','9999')).status).toBe(401);expect((await login('wrong','1234')).status).toBe(401);});
 it('issues an HttpOnly cookie and revokes it on logout',async()=>{const response=await login();expect(response.status).toBe(200);const cookie=response.headers.get('set-cookie')!;expect(cookie).toContain('HttpOnly');expect(cookie).toContain('SameSite=Strict');const headers={Cookie:cookie.split(';')[0],Origin:origin};const status=await fetch(origin+'/api/owner/status',{headers});expect(status.status).toBe(200);expect(await status.text()).not.toContain('HASH');expect((await fetch(origin+'/api/owner/logout',{method:'POST',headers})).status).toBe(200);expect((await fetch(origin+'/api/owner/status',{headers})).status).toBe(401);});
 it('rate limits guesses and never accepts an unconfigured password',async()=>{for(let n=0;n<5;n++)expect((await login('wrong')).status).toBe(401);expect((await login()).status).toBe(429);vi.stubEnv('OWNER_PASSWORD_HASH','');expect((await login()).status).toBe(503);});
});
