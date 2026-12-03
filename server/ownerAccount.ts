import type {Express,Request} from 'express';
import {eq} from 'drizzle-orm';
import {getDb} from './db';
import {getSession} from './socialAuth';
import {socialIdentities} from '../drizzle/schema';
import {ownerPanelVisible} from './ownerVisibility';
/** Every owner API requires a server-authenticated, verified Google identity. */
export function restrictOwnerAccount(app:Express,owners:WeakMap<Request,string>){
 app.use('/api/owner',async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  try {
   const session=await getSession(req);
   if(session){
    const db=await getDb();
    if(!db)throw Error('database unavailable');
    const identities=await db.select({provider:socialIdentities.provider,email:socialIdentities.email,emailVerified:socialIdentities.emailVerified}).from(socialIdentities).where(eq(socialIdentities.userId,session.userId));
    if(ownerPanelVisible(identities)){owners.set(req,session.userId);next();return;}
   }
   if(req.method==='GET'&&req.path==='/session'){res.json({configured:Boolean(process.env.OWNER_EMAIL&&process.env.OWNER_PASSWORD_HASH&&process.env.OWNER_PIN_HASH),authenticated:false});return;}
   res.status(403).json({error:'Панель доступна только подтверждённому Google-аккаунту владельца.'});
  } catch {res.status(503).json({error:'Не удалось проверить доступ владельца.'});}
 });
}
