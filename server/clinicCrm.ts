import type { Express, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { and, or, eq, lt, desc, asc, isNull, isNotNull, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, guard } from './appointments';
import { requireSameOrigin } from './socialAuth';
import { verifiedClinicManager } from './clinicAccess';
import { ScheduleError as CrmError } from './clinicScheduling';
import { sheetFile } from './xlsx';
import { bookingClinics, appointmentRequests as visits, clinicManagers, socialProfiles,
  clinicDeskAudit, clinicCrmCases as cases, clinicCrmTasks as tasks } from '../drizzle/schema';
const uuid=z.string().uuid();
const text=(n:number)=>z.string().trim().max(n).refine(v=>!/[\p{Cc}\p{Cf}]/u.test(v));
const note=z.string().trim().max(1000).refine(v=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cf}]/u.test(v));
const stageInput=z.enum(['new','contacted','waiting']);
export const caseInput=z.object({version:z.number().int().min(0),stage:stageInput,assigneeId:uuid.nullable(),note:note}).strict();
const localTime=z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/);
export const taskInput=z.object({requestId:uuid,title:text(160).refine(v=>v.length>0),dueLocal:localTime,assigneeId:uuid.nullable()}).strict();
const taskChange=z.object({version:z.number().int().min(0),state:z.enum(['open','done'])}).strict();
export const markInput=z.object({version:z.number().int().min(0),mark:z.enum(['missed','invited']),on:z.boolean()}).strict();
/** The agreed time a "did not come" mark belongs to: after a move to another time the mark no longer applies. */
export function visitSlot(a:{status:string,confirmedDate:string|null,confirmedTime:string|null}){return a.status==='confirmed'&&a.confirmedDate&&a.confirmedTime?a.confirmedDate+' '+a.confirmedTime:null;}
export const slotPassed=(slot:string|null,now=Date.now())=>!!slot&&+new Date(slot.replace(' ','T')+':00+05:00')<now;
/** The day N months before `now` in Almaty, kept inside the shorter month (31 May minus 3 months is 28 February). */
export function monthsAgo(months:number,now=Date.now()){
 const[y,m,day]=new Date(now+5*3600000).toISOString().slice(0,10).split('-').map(Number),d=new Date(Date.UTC(y,m-1-months,1));
 d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString().slice(0,10);
}
const EXPORT_LIMIT=5000;
const EXPORT_TEXT={
 ru:{title:'Обращения',head:['Имя','Телефон','Этап','Дата приёма','Время','Желаемая дата','Желаемое время','Источник','Ответственный','Заявка создана'],stages:{new:'Новое',contacted:'Связались',waiting:'Ожидаем ответа',booked:'Записан',missed:'Не пришёл',completed:'Визит завершён',cancelled:'Отменено'},source:{site:'Сайт и приложение',qr:'QR-плакат',rebook:'Повторная запись',waitlist:'Лист ожидания'}},
 kk:{title:'Өтініштер',head:['Аты','Телефоны','Кезеңі','Қабылдау күні','Уақыты','Қалаған күні','Қалаған уақыты','Қайдан келді','Жауапты','Өтінім жасалған'],stages:{new:'Жаңа',contacted:'Байланыстық',waiting:'Жауап күтудеміз',booked:'Жазылды',missed:'Келмеді',completed:'Қабылдау аяқталды',cancelled:'Бас тартылды'},source:{site:'Сайт және қосымша',qr:'QR-плакат',rebook:'Қайта жазылу',waitlist:'Күту тізімі'}},
 en:{title:'Requests',head:['Name','Phone','Stage','Visit date','Time','Preferred date','Preferred time','Source','Responsible','Request created'],stages:{new:'New',contacted:'Contacted',waiting:'Waiting for reply',booked:'Booked',missed:'Did not come',completed:'Visit completed',cancelled:'Cancelled'},source:{site:'Site and app',qr:'QR poster',rebook:'Repeat booking',waitlist:'Waiting list'}},
} as const;
export function crmStage(status:string,stage:string|null,missed=false){return status==='confirmed'?missed?'missed':'booked':status==='completed'?'completed':status==='cancelled'?'cancelled':stage||'new';}
export function crmDueDate(local:string,now=Date.now()){
 const date=new Date(local+':00+05:00');
 // Reject calendar overflow (e.g. February 31) as well as expired or unbounded tasks.
 if(!Number.isFinite(+date)||new Date(+date+5*3600000).toISOString().slice(0,16)!==local||+date<=now||+date>now+366*86400000)
  throw new CrmError(400,'Укажите будущий срок задачи в пределах года (Алматы, UTC+5).');
 return date;
}
const parse=<T>(schema:z.ZodType<T>,value:unknown):T=>{const p=schema.safeParse(value);if(!p.success)throw new CrmError(400,'Проверьте поля формы и обновите данные.');return p.data;};
const visitFields={id:visits.id,name:visits.name,phone:visits.phone,status:visits.status,requestedDate:visits.requestedDate,
 requestedTime:visits.requestedTime,confirmedDate:visits.confirmedDate,confirmedTime:visits.confirmedTime,createdAt:visits.createdAt};
const missedNow=sql<number>`coalesce(${visits.status}='confirmed' and ${cases.noShowSlot}=concat(${visits.confirmedDate},' ',${visits.confirmedTime}),0)`;
const stageNames=['new','contacted','waiting','booked','missed','completed','cancelled'] as const;
const stageFilter=(stage:typeof stageNames[number])=>['new','contacted','waiting'].includes(stage)?and(eq(visits.status,'requested'),eq(sql`coalesce(${cases.stage}, 'new')`,stage))!
 :stage==='booked'||stage==='missed'?and(eq(visits.status,'confirmed'),eq(missedNow,stage==='missed'?1:0))!:eq(visits.status,stage as 'completed'|'cancelled');
/** The same person in this clinic: one account, one family profile, one name. Never matched by phone. */
const samePerson=(clinicId:string,a:{userId:string,familyId:string|null,name:string})=>and(eq(visits.clinicId,clinicId),eq(visits.userId,a.userId),a.familyId?eq(visits.familyId,a.familyId):isNull(visits.familyId),eq(visits.name,a.name));
function cursor(value:unknown){
 if(value===undefined)return null;
 try{const d=parse(z.object({id:uuid,date:z.string().datetime()}).strict(),JSON.parse(Buffer.from(parse(z.string().max(300),value),'base64url').toString()));return {id:d.id,date:new Date(d.date)};}
 catch{throw new CrmError(400,'Некорректная страница. Начните поиск заново.');}
}
async function audit(d:any,clinicId:string,actor:string,action:string,referenceId:string){
 await d.insert(clinicDeskAudit).values({id:randomUUID(),clinicId,actor,action,referenceId});
}
async function assignee(d:any,clinicId:string,userId:string|null){
 if(!userId)return;
 const [row]=await d.select({id:clinicManagers.id}).from(clinicManagers)
 .where(and(eq(clinicManagers.userId,userId),eq(clinicManagers.clinicId,clinicId),eq(clinicManagers.active,true))).limit(1).for('update');
 if(!row)throw new CrmError(409,'Ответственный должен иметь действующий доступ менеджера этой клиники.');
}
export function registerClinicCrm(app:Express,prefix:string,ownerMiddleware?:(r:Request,s:Response,n:NextFunction)=>unknown){
 const owner=!!ownerMiddleware,access=ownerMiddleware||((_r:Request,_s:Response,n:NextFunction)=>n());
 const authorize=async(d:any,r:Request,s:Response,write=false)=>{
  parse(uuid,r.params.clinicId);
  if(!owner&&!await verifiedClinicManager(d,s.locals.userId,r.params.clinicId,write))throw new CrmError(403,'CRM этой клиники недоступна.');
  const q=d.select({id:bookingClinics.id,name:bookingClinics.name,active:bookingClinics.active,agreementConfirmed:bookingClinics.agreementConfirmed})
   .from(bookingClinics).where(eq(bookingClinics.id,r.params.clinicId)).limit(1);
  const [clinic]=await(write?q.for('update'):q);
  if(!clinic)throw new CrmError(404,'Клиника не найдена.');
  if(write&&(!clinic.active||!clinic.agreementConfirmed))throw new CrmError(409,'Клиника отключена. Доступен только просмотр владельцем.');
  return clinic;
 };
 const appointment=async(d:any,r:Request,lock=false)=>{
  parse(uuid,r.params.appointmentId);
  const q=d.select().from(visits).where(and(eq(visits.id,r.params.appointmentId),eq(visits.clinicId,r.params.clinicId))).limit(1);
  const[a]=await(lock?q.for('update'):q);if(!a)throw new CrmError(404,'Обращение этой клиники не найдено.');return a;
 };
 if(owner)app.get(prefix+'/crm',access,guard(async(_r,s)=>{
  s.json({clinics:await(await db()).select({id:bookingClinics.id,name:bookingClinics.name,active:bookingClinics.active}).from(bookingClinics).orderBy(asc(bookingClinics.name))});
 }));
 app.get(prefix+'/:clinicId/crm',access,guard(async(r,s)=>{
  const d=await db(),clinic=await authorize(d,r,s),q=parse(z.string().trim().max(80),r.query.q||''),page=cursor(r.query.cursor);
  const stage=parse(z.enum(['all',...stageNames]),r.query.stage||'all');
  const filter=[eq(visits.clinicId,r.params.clinicId)];
  if(q){const pattern='%'+q.toLowerCase().replace(/[\\%_]/g,c=>'\\'+c)+'%';filter.push(or(sql`lower(${visits.name}) like ${pattern}`,sql`${visits.phone} like ${pattern}`)!);}
  if(stage!=='all')filter.push(stageFilter(stage));
  if(page)filter.push(or(lt(visits.createdAt,page.date),and(eq(visits.createdAt,page.date),lt(visits.id,page.id)))!);
  const rows=await d.select({...visitFields,crmStage:cases.stage,missed:missedNow,assigneeId:cases.assigneeId,assigneeName:socialProfiles.name})
   .from(visits).leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).leftJoin(socialProfiles,eq(cases.assigneeId,socialProfiles.userId))
   .where(and(...filter)).orderBy(desc(visits.createdAt),desc(visits.id)).limit(101);
  const groups=await d.select({status:visits.status,stage:cases.stage,missed:missedNow,total:sql<number>`count(*)`}).from(visits)
   .leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).where(eq(visits.clinicId,r.params.clinicId)).groupBy(visits.status,cases.stage,missedNow);
  const counts:Record<string,number>={new:0,contacted:0,waiting:0,booked:0,missed:0,completed:0,cancelled:0};
  for(const g of groups){const k=crmStage(g.status,g.stage,!!Number(g.missed));counts[k]=(counts[k]||0)+Number(g.total);}
  const openTasks=await d.select({id:tasks.id,appointmentId:tasks.appointmentId,title:tasks.title,dueAt:tasks.dueAt,state:tasks.state,
   version:tasks.version,assigneeId:tasks.assigneeId,assigneeName:socialProfiles.name,name:visits.name})
   .from(tasks).innerJoin(visits,and(eq(tasks.appointmentId,visits.id),eq(visits.clinicId,r.params.clinicId)))
   .leftJoin(socialProfiles,eq(tasks.assigneeId,socialProfiles.userId)).where(and(eq(tasks.clinicId,r.params.clinicId),eq(tasks.state,'open')))
   .orderBy(asc(tasks.dueAt),asc(tasks.id)).limit(101);
  const visible=rows.slice(0,100),last=visible.at(-1);
  s.json({clinic,counts,items:visible.map(({crmStage:stage,missed,...a})=>({...a,stage:crmStage(a.status,stage,!!Number(missed))})),
   nextCursor:rows.length>100&&last?Buffer.from(JSON.stringify({id:last.id,date:last.createdAt.toISOString()})).toString('base64url'):null,
   tasks:openTasks.slice(0,100),moreTasks:openTasks.length>100,timeZone:'Asia/Almaty'});
 }));
 // People who finished a visit long ago, have nothing booked and agreed to be invited again.
 app.get(prefix+'/:clinicId/crm/recall',access,guard(async(r,s)=>{
  const d=await db(),clinic=await authorize(d,r,s),months=Number(parse(z.enum(['3','6','12']),r.query.months||'6'));
  const day=sql<string>`coalesce(${visits.confirmedDate},${visits.requestedDate})`,today=monthsAgo(0);
  const last=sql<string>`max(case when ${visits.status}='completed' then ${day} end)`;
  const people=await d.select({userId:visits.userId,familyId:visits.familyId,name:visits.name,last}).from(visits).where(eq(visits.clinicId,r.params.clinicId))
   .groupBy(visits.userId,visits.familyId,visits.name)
   .having(sql`${last}<=${monthsAgo(months)} and max(${visits.recallConsentAt}) is not null and coalesce(max(case when ${visits.status} in ('requested','confirmed') then ${day} end),'')<${today}`)
   .orderBy(desc(last)).limit(101);
  const shown=people.slice(0,100);
  const rows=shown.length?await d.select({id:visits.id,userId:visits.userId,familyId:visits.familyId,name:visits.name,phone:visits.phone,day,invitedAt:cases.invitedAt})
   .from(visits).leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId)))
   .where(and(eq(visits.clinicId,r.params.clinicId),eq(visits.status,'completed'),inArray(visits.userId,Array.from(new Set(shown.map(p=>p.userId)))))).orderBy(desc(visits.createdAt)):[];
  const items=shown.flatMap(p=>{const v=rows.find(x=>x.userId===p.userId&&x.familyId===p.familyId&&x.name===p.name&&x.day===p.last);return v?[{id:v.id,name:v.name,phone:v.phone,lastVisit:v.day,invitedAt:v.invitedAt}]:[];});
  s.json({clinic,months,items:[...items.filter(x=>!x.invitedAt),...items.filter(x=>x.invitedAt)],more:people.length>100});
 }));
 app.get(prefix+'/:clinicId/crm/:appointmentId',access,guard(async(r,s)=>{
  const d=await db(),clinic=await authorize(d,r,s),a=await appointment(d,r);
  const[c]=await d.select().from(cases).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId))).limit(1);
  const managers=await d.select({id:clinicManagers.userId,name:socialProfiles.name}).from(clinicManagers)
   .leftJoin(socialProfiles,eq(clinicManagers.userId,socialProfiles.userId))
   .where(and(eq(clinicManagers.clinicId,r.params.clinicId),eq(clinicManagers.active,true))).orderBy(asc(socialProfiles.name));
  // Every visit of this person here, this one included.
  const all=await d.select({id:visits.id,status:visits.status,source:visits.source,requestedDate:visits.requestedDate,requestedTime:visits.requestedTime,confirmedDate:visits.confirmedDate,
   confirmedTime:visits.confirmedTime,createdAt:visits.createdAt,recall:visits.recallConsentAt,crmStage:cases.stage,missed:missedNow}).from(visits)
   .leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).where(samePerson(r.params.clinicId,a)).orderBy(desc(visits.createdAt)).limit(200);
  const history=all.map(({crmStage:stage,missed,recall,...v})=>({...v,stage:crmStage(v.status,stage,!!Number(missed))}));
  const count=(k:string)=>history.filter(v=>v.stage===k).length,slot=visitSlot(a),missed=!!slot&&c?.noShowSlot===slot;
  const patient={total:history.length,completed:count('completed'),missed:count('missed'),cancelled:count('cancelled'),since:all.at(-1)?.createdAt||a.createdAt,recallConsent:all.some(v=>!!v.recall)};
  const rows=await d.select().from(tasks).where(and(eq(tasks.clinicId,r.params.clinicId),eq(tasks.appointmentId,a.id))).orderBy(asc(tasks.dueAt)).limit(100);
  s.json({clinic,appointment:Object.fromEntries(Object.keys(visitFields).map(k=>[k,(a as any)[k]])),
   patient,canMarkMissed:missed||slotPassed(slot),invitedAt:c?.invitedAt||null,
   case:{stage:crmStage(a.status,c?.stage||null,missed),contactStage:c?.stage||'new',version:c?.version||0,assigneeId:c?.assigneeId||null,note:c?.note||''},managers,tasks:rows,history:history.filter(v=>v.id!==a.id)});
 }));
 app.put(prefix+'/:clinicId/crm/:appointmentId',access,requireSameOrigin,guard(async(r,s)=>{
  const p=parse(caseInput,r.body);
  await(await db()).transaction(async d=>{
   await authorize(d,r,s,true);const a=await appointment(d,r,true);
   const[c]=await d.select().from(cases).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId))).limit(1).for('update');
   if((c?.version||0)!==p.version)throw new CrmError(409,'Карточка уже изменена другим сотрудником. Обновите её.');
   // Booking state is the source of truth; CRM never confirms or cancels an appointment.
   if(a.status!=='requested'&&p.stage!==(c?.stage||'new'))throw new CrmError(409,'Статус визита изменился. Обновите карточку.');
   await assignee(d,r.params.clinicId,p.assigneeId);
   const values={stage:p.stage,assigneeId:p.assigneeId,note:p.note,version:p.version+1};
   if(c)await d.update(cases).set(values).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId),eq(cases.version,p.version)));
   else await d.insert(cases).values({appointmentId:a.id,clinicId:r.params.clinicId,...values});
   await audit(d,r.params.clinicId,owner?'owner':s.locals.userId,`crm:case:${c?.stage||'new'}:${p.stage}`,a.id);
  });s.json({ok:true});
 }));
 // "Did not come" and "already invited": marks for the clinic itself; the visit and its status stay as they are.
 app.put(prefix+'/:clinicId/crm/:appointmentId/mark',access,requireSameOrigin,guard(async(r,s)=>{
  const p=parse(markInput,r.body);
  await(await db()).transaction(async d=>{
   await authorize(d,r,s,true);const a=await appointment(d,r,true),slot=visitSlot(a);
   const[c]=await d.select().from(cases).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId))).limit(1).for('update');
   if((c?.version||0)!==p.version)throw new CrmError(409,'Карточка уже изменена другим сотрудником. Обновите её.');
   if(p.mark==='missed'&&p.on&&!slotPassed(slot))throw new CrmError(409,'Отметить неявку можно только у подтверждённого визита, время которого прошло.');
   if(p.mark==='invited'&&p.on){
    if(a.status!=='completed')throw new CrmError(409,'Пригласить повторно можно после завершённого визита.');
    const[agreed]=await d.select({id:visits.id}).from(visits).where(and(samePerson(r.params.clinicId,a),isNotNull(visits.recallConsentAt))).limit(1);
    if(!agreed)throw new CrmError(409,'Пациент не давал согласия на приглашения или отозвал его.');
   }
   const values={...(p.mark==='missed'?{noShowSlot:p.on?slot:null}:{invitedAt:p.on?new Date():null}),version:p.version+1};
   if(c)await d.update(cases).set(values).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId),eq(cases.version,p.version)));
   else await d.insert(cases).values({appointmentId:a.id,clinicId:r.params.clinicId,...values});
   await audit(d,r.params.clinicId,owner?'owner':s.locals.userId,`crm:${p.mark}:${p.on?'on':'off'}`,a.id);
  });s.json({ok:true});
 }));
 // Only the clinic's own staff may take the list out; the platform owner has no such route.
 if(!owner)app.post(prefix+'/:clinicId/crm/export',access,requireSameOrigin,guard(async(r,s)=>{
  const p=parse(z.object({stage:z.enum(['all',...stageNames]),lang:z.enum(['ru','kk','en'])}).strict(),r.body),d=await db();
  await authorize(d,r,s);
  const rows=await d.select({...visitFields,source:visits.source,crmStage:cases.stage,missed:missedNow,assignee:socialProfiles.name}).from(visits)
   .leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).leftJoin(socialProfiles,eq(cases.assigneeId,socialProfiles.userId))
   .where(and(eq(visits.clinicId,r.params.clinicId),...(p.stage==='all'?[]:[stageFilter(p.stage)]))).orderBy(desc(visits.createdAt),desc(visits.id)).limit(EXPORT_LIMIT);
  await audit(d,r.params.clinicId,s.locals.userId,`crm:export:${p.stage}:${rows.length}`,r.params.clinicId);
  const t=EXPORT_TEXT[p.lang],dot=(v:string|null)=>v?v.split('-').reverse().join('.'):'';
  const file=sheetFile(t.title,[...t.head],rows.map(v=>[v.name,v.phone,(t.stages as Record<string,string>)[crmStage(v.status,v.crmStage,!!Number(v.missed))],dot(v.confirmedDate),v.confirmedTime||'',
   dot(v.requestedDate),v.requestedTime,t.source[v.source],v.assignee||'',dot(new Date(+v.createdAt+5*3600000).toISOString().slice(0,10))]),[26,18,18,14,9,15,16,20,22,16]);
  s.set({'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="Carevigate-CRM-${monthsAgo(0)}.xlsx"`,'Cache-Control':'no-store'}).send(file);
 }));
 app.post(prefix+'/:clinicId/crm/:appointmentId/tasks',access,requireSameOrigin,guard(async(r,s)=>{
  const p=parse(taskInput,r.body);
  await(await db()).transaction(async d=>{
   await authorize(d,r,s,true);const a=await appointment(d,r,true);
   const[existing]=await d.select().from(tasks).where(eq(tasks.id,p.requestId)).limit(1).for('update');
   if(existing){if(existing.clinicId!==r.params.clinicId||existing.appointmentId!==a.id)throw new CrmError(409,'Обновите форму задачи.');return;}
   const[total]=await d.select({value:sql<number>`count(*)`}).from(tasks).where(and(eq(tasks.appointmentId,a.id),eq(tasks.clinicId,r.params.clinicId)));
   if(Number(total?.value)>=100)throw new CrmError(409,'У обращения уже 100 задач. Удалите ненужные завершённые задачи перед добавлением новых.');
   const dueAt=crmDueDate(p.dueLocal);await assignee(d,r.params.clinicId,p.assigneeId);
   await d.insert(tasks).values({id:p.requestId,appointmentId:a.id,clinicId:r.params.clinicId,title:p.title,dueAt,assigneeId:p.assigneeId});
   await audit(d,r.params.clinicId,owner?'owner':s.locals.userId,'crm:task_created',p.requestId);
  });s.json({ok:true});
 }));
 for(const method of ['patch','delete'] as const)app[method](prefix+'/:clinicId/crm/:appointmentId/tasks/:taskId',access,requireSameOrigin,guard(async(r,s)=>{
  const p=method==='patch'?parse(taskChange,r.body):parse(z.object({version:z.number().int().min(0)}).strict(),r.body);
  parse(uuid,r.params.taskId);
  await(await db()).transaction(async d=>{
   await authorize(d,r,s,true);await appointment(d,r,true);
   const[t]=await d.select().from(tasks).where(and(eq(tasks.id,r.params.taskId),eq(tasks.clinicId,r.params.clinicId),eq(tasks.appointmentId,r.params.appointmentId))).limit(1).for('update');
   if(!t)throw new CrmError(404,'Задача не найдена в этом обращении.');
   if(t.version!==p.version)throw new CrmError(409,'Задача уже изменена. Обновите список.');
   const condition=and(eq(tasks.id,t.id),eq(tasks.clinicId,r.params.clinicId),eq(tasks.version,p.version));
   if(method==='delete')await d.delete(tasks).where(condition);
   else await d.update(tasks).set({state:(p as z.infer<typeof taskChange>).state,version:p.version+1}).where(condition);
   await audit(d,r.params.clinicId,owner?'owner':s.locals.userId,method==='delete'?'crm:task_deleted':`crm:task:${t.state}:${(p as z.infer<typeof taskChange>).state}`,t.id);
  });s.json({ok:true});
 }));
}
