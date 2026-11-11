import {pilotMetrics} from './pilotMetrics';
import {notificationConfigured} from './notifications';
import type {Express,Request,Response} from 'express';
import {getDb} from './db';
import {count,desc,eq,gt} from 'drizzle-orm';
import {socialUsers,socialProfiles,bookingClinics,appointmentRequests,subscriptionRequests} from '../drizzle/schema';

export function registerOwnerDashboard(app:Express,authorized:(req:Request)=>boolean){
 app.get('/api/owner/dashboard',async(req,res)=>{
  res.set('Cache-Control','no-store');if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
  try{
   const db=await getDb();if(!db)throw Error('database');
   const [users,week,clinics,requests,interests,recent,byStatus]=await Promise.all([
    db.select({value:count()}).from(socialUsers),
    db.select({value:count()}).from(socialUsers).where(gt(socialUsers.createdAt,new Date(Date.now()-7*86400000))),
    db.select({value:count()}).from(bookingClinics),
    db.select({value:count()}).from(appointmentRequests),
    db.select({value:count()}).from(subscriptionRequests),
    db.select({id:socialUsers.id,name:socialProfiles.name,role:socialProfiles.role,createdAt:socialUsers.createdAt}).from(socialUsers).leftJoin(socialProfiles,eq(socialProfiles.userId,socialUsers.id)).orderBy(desc(socialUsers.createdAt)).limit(15),
    db.select({status:appointmentRequests.status,value:count()}).from(appointmentRequests).groupBy(appointmentRequests.status),
   ]);
   res.json({pilot:pilotMetrics(byStatus),metrics:{users:users[0].value,newUsers7d:week[0].value,clinics:clinics[0].value,appointments:requests[0].value,planInterests:interests[0].value},appointmentStatuses:byStatus,recentUsers:recent,connections:{database:true,google:Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET),telegram:Boolean(process.env.TELEGRAM_CLIENT_SECRET||(process.env.TELEGRAM_BOT_TOKEN&&process.env.TELEGRAM_BOT_USERNAME)),notificationTelegram:notificationConfigured().telegram,notificationEmail:notificationConfigured().email,maps:Boolean(process.env.DGIS_API_KEY),payments:false},revenue:null,revenueNote:'Платёжный провайдер не подключён. Выбор тарифа не является оплатой.'});
  }catch{res.status(503).json({error:'Не удалось загрузить сводку. Повторите позже.'});}
 });
}
