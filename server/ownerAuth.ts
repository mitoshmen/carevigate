import type { Express, Request, Response } from 'express';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
function matches(value:unknown, encoded:string|undefined){
 if(typeof value!=='string'||value.length>128||!encoded)return false;
 const parts=encoded.split(':');if(parts.length!==2||!/^[a-f0-9]{32}$/.test(parts[0])||!/^[a-f0-9]{64}$/.test(parts[1]))return false;
 return timingSafeEqual(scryptSync(value,parts[0],32),Buffer.from(parts[1],'hex'));
}
export function registerOwnerRoutes(app:Express){
 const sessions=new Map<string,number>(), attempts=new Map<string,{count:number;until:number}>();
 const configured=()=>Boolean(process.env.OWNER_PASSWORD_HASH&&process.env.OWNER_PIN_HASH);
 const cookie='dentalx_owner';
 const options=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict' as const,path:'/api/owner',maxAge:30*60*1000});
 const token=(req:Request)=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
 const authorized=(req:Request)=>{const key=digest(token(req)),expiry=sessions.get(key)||0;if(expiry<=Date.now()){sessions.delete(key);return false;}return true;};
 function sameOrigin(req:Request,res:Response){let expected='';try{expected=new URL(process.env.APP_PUBLIC_ORIGIN||'').origin;}catch{}if(!expected||req.headers.origin!==expected){res.status(403).json({error:'Запрос должен поступить с адреса сайта.'});return false;}return true;}
 app.use('/api/owner',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 app.get('/api/owner/session',(req,res)=>res.json({configured:configured(),authenticated:authorized(req)}));
 app.post('/api/owner/login',(req,res)=>{
  if(!sameOrigin(req,res))return;
  if(!configured()){res.status(503).json({error:'Доступ владельца ещё не настроен на сервере.'});return;}
  const now=Date.now();for(const [key,value]of attempts)if(value.until<=now)attempts.delete(key);for(const[key,expiry]of sessions)if(expiry<=now)sessions.delete(key);
  const ip=req.ip||'unknown',bucket=attempts.get(ip)||{count:0,until:now+15*60*1000};
  if(bucket.count>=5){res.set('Retry-After',String(Math.ceil((bucket.until-now)/1000))).status(429).json({error:'Слишком много попыток. Повторите через 15 минут.'});return;}
  bucket.count++;attempts.set(ip,bucket);
  const password=matches(req.body?.password,process.env.OWNER_PASSWORD_HASH),pin=matches(req.body?.pin,process.env.OWNER_PIN_HASH);
  if(!password||!pin){res.status(401).json({error:'Неверный пароль или PIN.'});return;}
  sessions.delete(digest(token(req)));attempts.delete(ip);const value=randomBytes(32).toString('base64url');sessions.set(digest(value),now+30*60*1000);res.cookie(cookie,value,options()).json({authenticated:true});
 });
 app.get('/api/owner/status',(req,res)=>{if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}res.json({databaseConfigured:Boolean(process.env.DATABASE_URL),geminiConfigured:Boolean(process.env.GEMINI_API_KEY),publicOriginConfigured:Boolean(process.env.APP_PUBLIC_ORIGIN),sessionMinutes:30});});
 app.post('/api/owner/logout',(req,res)=>{if(!sameOrigin(req,res))return;sessions.delete(digest(token(req)));res.clearCookie(cookie,{...options(),maxAge:undefined}).json({ok:true});});
}
