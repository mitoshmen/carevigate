import {restrictOwnerAccount} from './ownerAccount';
import {registerClinicDeskOwner} from "./clinicDesk";
import {registerOwnerDetector} from './ownerDetector';
import {registerHospitalOwner} from './hospital';
import {registerVisitCompanionOwner} from './visitCompanion';
import {registerOwnerUsers} from './ownerUsers';
import {registerClinicalOwnerRoutes} from './clinicalWorkflow';
import {registerCareOwnerRoutes} from './patientCare';
import {registerOwnerDashboard} from './ownerDashboard';
import {registerAppointmentOwnerRoutes} from './appointments';
import {aiConfigured,saveAIKey} from './aiSettings';
import {saveTelegramToken,TelegramTokenError,telegramTokenStatus} from './telegramSettings';
import {notificationConfigured} from './notifications';
import {saveResendKey,ResendKeyError,refreshResendKey} from './resendSettings';
import {saveQaidaKeys,QaidaKeyError,qaidaStatus,refreshQaidaKeys} from './qaidaSettings';
import {isTrustedOrigin} from './security';
import {promisify} from 'node:util';
import type { Express, Request, Response } from 'express';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const scryptAsync=promisify(scrypt);
async function matches(value:unknown, encoded:string|undefined){
 if(typeof value!=='string'||value.length>128||!encoded)return false;
 const parts=encoded.split(':');if(parts.length!==2||!/^[a-f0-9]{32}$/.test(parts[0])||!/^[a-f0-9]{64}$/.test(parts[1]))return false;
 return timingSafeEqual(await scryptAsync(value,parts[0],32) as Buffer,Buffer.from(parts[1],'hex'));
}
export function registerOwnerRoutes(app:Express){
 const sessions=new Map<string,{expiresAt:number;userId:string}>(), requests=new WeakMap<Request,string>(), attempts=new Map<string,{count:number;until:number}>();
 let activeLogins=0,globalAttempts={count:0,until:0};
 const configured=()=>Boolean(process.env.OWNER_EMAIL&&process.env.OWNER_PASSWORD_HASH&&process.env.OWNER_PIN_HASH);
 const cookie='dentalx_owner';
 const options=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict' as const,path:'/api/owner',maxAge:30*60*1000});
 const token=(req:Request)=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
 const authorized=(req:Request)=>{const key=digest(token(req)),session=sessions.get(key);if(!session||session.expiresAt<=Date.now()){sessions.delete(key);return false;}return session.userId===requests.get(req);};
 restrictOwnerAccount(app,requests);
 function sameOrigin(req:Request,res:Response){let expected='';try{expected=new URL(process.env.APP_PUBLIC_ORIGIN||'').origin;}catch{}if(!expected||!isTrustedOrigin(req.headers.origin,expected)){res.status(403).json({error:'Запрос должен поступить с адреса сайта.'});return false;}return true;}
 registerClinicDeskOwner(app,authorized,sameOrigin);
 app.use('/api/owner',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 registerAppointmentOwnerRoutes(app,authorized,sameOrigin);
 registerCareOwnerRoutes(app,authorized,sameOrigin);
 registerClinicalOwnerRoutes(app,authorized,sameOrigin);
 registerOwnerUsers(app,authorized,sameOrigin);
 registerOwnerDashboard(app,authorized);
 registerHospitalOwner(app,authorized,sameOrigin);
 registerVisitCompanionOwner(app,authorized);
 registerOwnerDetector(app,authorized,sameOrigin);
 app.get('/api/owner/session',(req,res)=>res.json({configured:configured(),authenticated:authorized(req)}));
 app.post('/api/owner/login',async(req,res)=>{
  if(!sameOrigin(req,res))return;
  if(!configured()){res.status(503).json({error:'Доступ владельца ещё не настроен на сервере.'});return;}
  const now=Date.now();for(const [key,value]of attempts)if(value.until<=now)attempts.delete(key);for(const[key,session]of sessions)if(session.expiresAt<=now)sessions.delete(key);
  const ip=req.ip||'unknown',bucket=attempts.get(ip)||{count:0,until:now+15*60*1000};
  if(bucket.count>=5){res.set('Retry-After',String(Math.ceil((bucket.until-now)/1000))).status(429).json({error:'Слишком много попыток. Повторите через 15 минут.'});return;}
  if(globalAttempts.until<=now)globalAttempts={count:0,until:now+15*60*1000};
  if(globalAttempts.count>=40||activeLogins>=2){res.set('Retry-After','60').status(429).json({error:'Вход временно ограничен. Повторите позже.'});return;}
  if(typeof req.body?.password!=='string'||typeof req.body?.pin!=='string'||typeof req.body?.email!=='string'||req.body.password.length>128||req.body.pin.length>128||req.body.email.length>254){res.status(400).json({error:'Проверьте поля входа.'});return;}
  bucket.count++;attempts.set(ip,bucket);globalAttempts.count++;activeLogins++;
  try {
  const password=await matches(req.body?.password,process.env.OWNER_PASSWORD_HASH),pin=await matches(req.body?.pin,process.env.OWNER_PIN_HASH);
  const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';const expected=(process.env.OWNER_EMAIL||'').trim().toLowerCase();const emailOk=Boolean(expected)&&email.length<=254&&digest(email)===digest(expected);
  if(!password||!pin||!emailOk){res.status(401).json({error:'Неверный email, пароль или PIN.'});return;}
  sessions.delete(digest(token(req)));attempts.delete(ip);const value=randomBytes(32).toString('base64url');sessions.set(digest(value),{expiresAt:now+30*60*1000,userId:requests.get(req)!});res.cookie(cookie,value,options()).json({authenticated:true});
  } catch { res.status(503).json({error:'Вход временно недоступен.'}); } finally { activeLogins--; }
 });
 app.get('/api/owner/status',async(req,res)=>{if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}try{res.json({databaseConfigured:Boolean(process.env.DATABASE_URL),geminiConfigured:await aiConfigured(),publicOriginConfigured:Boolean(process.env.APP_PUBLIC_ORIGIN),telegramReminders:await telegramTokenStatus(),qaida:(await refreshQaidaKeys(),qaidaStatus()),emailReminders:(await refreshResendKey(),notificationConfigured().email),sessionMinutes:30});}catch{res.status(503).json({error:'Не удалось проверить настройки ИИ.'});};});
 app.put('/api/owner/ai-key',async(req,res)=>{if(!sameOrigin(req,res))return;if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}try{if(typeof req.body?.key!=='string')throw Error('invalid_api_key');await saveAIKey(req.body.key.trim());res.json({configured:true});}catch{res.status(400).json({error:'Не удалось сохранить ключ. Проверьте API-ключ и настройки шифрования сервера.'});}});
 app.put('/api/owner/telegram-token',async(req,res)=>{if(!sameOrigin(req,res))return;if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
  const token=typeof req.body?.token==='string'?req.body.token.trim():'';
  try{const bot=await saveTelegramToken(token);console.info('[Notifications] telegram_token_saved');res.json({configured:true,bot});}
  catch(e){const why=e instanceof TelegramTokenError?e.message:'storage';res.status(400).json({error:why==='format'?'Это не похоже на токен бота. Скопируйте его из @BotFather целиком: цифры, двоеточие и буквы.':why==='rejected'?'Telegram не принял этот токен. Возьмите актуальный в @BotFather → /mybots → бот → API Token.':why==='network'?'Не удалось связаться с Telegram. Попробуйте ещё раз через минуту.':'Не удалось сохранить токен. Проверьте настройки шифрования сервера (APP_SETTINGS_KEY).'});}
 });
 app.put('/api/owner/qaida-keys',async(req,res)=>{if(!sameOrigin(req,res))return;if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
  const pick=(v:unknown)=>typeof v==='string'&&v.length<=300?v:'';
  try{const status=await saveQaidaKeys({apiKey:pick(req.body?.apiKey),browserKey:pick(req.body?.browserKey)});console.info('[Route] qaida_keys_saved');res.json(status);}
  catch(e){const why=e instanceof QaidaKeyError?e.message:'storage';res.status(400).json({error:({empty:'Вставьте хотя бы один ключ.',api_format:'Серверный ключ выглядит неверно. Скопируйте его из кабинета Qaida целиком, без пробелов и кавычек.',api_rejected:'Qaida не приняла серверный ключ. Нажмите «Перевыпустить» в кабинете и вставьте новый.',browser_format:'Браузерный ключ выглядит неверно. Скопируйте его из письма Qaida целиком, без пробелов.',network:'Не удалось связаться с Qaida. Попробуйте через минуту.'} as Record<string,string>)[why]||'Не удалось сохранить ключи. Проверьте настройки шифрования сервера (APP_SETTINGS_KEY).'});}
 });
 app.put('/api/owner/resend-key',async(req,res)=>{if(!sameOrigin(req,res))return;if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
  const key=typeof req.body?.key==='string'&&req.body.key.length<=300?req.body.key:'';
  try{await saveResendKey(key);console.info('[Notifications] resend_key_saved');res.json({configured:true});}
  catch(e){const why=e instanceof ResendKeyError?e.message:'storage';res.status(400).json({error:({format:'Это не похоже на ключ Resend. Он начинается с re_ — скопируйте его целиком.',restricted:'Этот ключ только для отправки. Создайте в Resend ключ с правом Full access: он нужен, чтобы отменять письма, если запись перенесли.',rejected:'Resend не принял этот ключ. Создайте новый в Resend → API Keys и вставьте его.',network:'Не удалось связаться с Resend. Попробуйте ещё раз через минуту.'} as Record<string,string>)[why]||'Не удалось сохранить ключ. Проверьте настройки шифрования сервера (APP_SETTINGS_KEY).'});}
 });
 app.post('/api/owner/logout',(req,res)=>{if(!sameOrigin(req,res))return;sessions.delete(digest(token(req)));res.clearCookie(cookie,{...options(),maxAge:undefined}).json({ok:true});});
}
