import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { registerSocialAuthRoutes } from './socialAuth';
let server: Server;
let origin: string;
beforeAll(async () => {
 const app=express();app.use(express.json());registerSocialAuthRoutes(app);
 server=createServer(app);
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();
 if(!address || typeof address==='string') throw new Error('No address');
 origin=`http://127.0.0.1:${address.port}`;
});
afterAll(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
afterEach(()=>vi.unstubAllEnvs());
describe('social login configuration and callback protection',()=>{
 it('does not offer configured credentials without a database',async()=>{
  vi.stubEnv('GOOGLE_CLIENT_ID','test');vi.stubEnv('GOOGLE_CLIENT_SECRET','test');
  vi.stubEnv('DATABASE_URL','');vi.stubEnv('APP_PUBLIC_ORIGIN','http://localhost:3000');
  const response=await fetch(origin+'/api/auth/providers');
  expect((await response.json()).google).toBe(false);
 });
 it('does not offer credentials with a missing public origin',async()=>{
  vi.stubEnv('GOOGLE_CLIENT_ID','test');vi.stubEnv('GOOGLE_CLIENT_SECRET','test');
  vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','');
  expect((await (await fetch(origin+'/api/auth/providers')).json()).google).toBe(false);
 });
 it('never advertises OAuth on a template callback domain',async()=>{
  vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','https://your-domain.example');
  vi.stubEnv('GOOGLE_CLIENT_ID','unit-test.apps.googleusercontent.com');vi.stubEnv('GOOGLE_CLIENT_SECRET','test-only');
  vi.stubEnv('TELEGRAM_CLIENT_ID','123456');vi.stubEnv('TELEGRAM_CLIENT_SECRET','test-only');
  expect(await (await fetch(origin+'/api/auth/providers')).json()).toEqual({google:false,telegram:false,email:false});
 });
 it('requires Telegram OIDC numeric ID rather than another API credential',async()=>{
  vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','https://dental.clinic');
  vi.stubEnv('TELEGRAM_CLIENT_ID','123456:wrong-kind');vi.stubEnv('TELEGRAM_CLIENT_SECRET','test-only');
  expect((await (await fetch(origin+'/api/auth/providers')).json()).telegram).toBe(false);
 });
 it('accepts syntactically configured real provider credentials for an HTTPS origin',async()=>{
  vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','https://dental.clinic');
  vi.stubEnv('GOOGLE_CLIENT_ID','unit-test.apps.googleusercontent.com');vi.stubEnv('GOOGLE_CLIENT_SECRET','test-only');
  vi.stubEnv('TELEGRAM_CLIENT_ID','123456');vi.stubEnv('TELEGRAM_CLIENT_SECRET','test-only');
  expect(await (await fetch(origin+'/api/auth/providers')).json()).toEqual({google:true,telegram:true,email:false});
 });
 it('can pause Telegram while keeping Google available during domain setup',async()=>{
  vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','https://carevigate.com');vi.stubEnv('TELEGRAM_LOGIN_ENABLED','false');
  vi.stubEnv('GOOGLE_CLIENT_ID','unit-test.apps.googleusercontent.com');vi.stubEnv('GOOGLE_CLIENT_SECRET','test-only');vi.stubEnv('TELEGRAM_CLIENT_ID','123456');vi.stubEnv('TELEGRAM_CLIENT_SECRET','test-only');
  expect(await (await fetch(origin+'/api/auth/providers')).json()).toEqual({google:true,telegram:false,email:false});
 });
 it('starts production login on the canonical host before setting a browser state cookie',async()=>{
  vi.stubEnv('NODE_ENV','production');vi.stubEnv('DATABASE_URL','mysql://test');vi.stubEnv('APP_PUBLIC_ORIGIN','https://carevigate.com');
  vi.stubEnv('GOOGLE_CLIENT_ID','unit-test.apps.googleusercontent.com');vi.stubEnv('GOOGLE_CLIENT_SECRET','test-only');
  const r=await fetch(origin+'/api/auth/google/start?intent=login',{redirect:'manual'});expect(r.status).toBe(303);expect(r.headers.get('location')).toBe('https://carevigate.com/api/auth/google/start?intent=login');expect(r.headers.get('set-cookie')).toBeNull();
 });
 it('explicitly rejects an unconfigured login',async()=>{
  vi.stubEnv('TELEGRAM_CLIENT_ID','');
  const response=await fetch(origin+'/api/auth/telegram/start?intent=login');
  expect(response.status).toBe(503);
 });
 it('does not accept callbacks without browser state',async()=>{
  vi.stubEnv('APP_PUBLIC_ORIGIN','https://dental.example');
  const response=await fetch(origin+'/api/auth/google/callback?code=fake&state=fake',{redirect:'manual'});
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toContain('auth=error');
  expect(response.headers.get('set-cookie') || '').not.toContain('dentalx_session=');
 });
});
