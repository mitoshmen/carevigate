import type { Express, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { and, or, eq, ne, lt, desc, asc, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, guard } from './appointments';
import { requireSameOrigin } from './socialAuth';
import { verifiedClinicManager } from './clinicAccess';
import { ScheduleError as CrmError } from './clinicScheduling';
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
export function crmStage(status:string,stage:string|null){return status==='confirmed'?'booked':status==='completed'?'completed':status==='cancelled'?'cancelled':stage||'new';}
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
  const stage=parse(z.enum(['all','new','contacted','waiting','booked','completed','cancelled']),r.query.stage||'all');
  const filter=[eq(visits.clinicId,r.params.clinicId)];
  if(q){const pattern='%'+q.toLowerCase().replace(/[\\%_]/g,c=>'\\'+c)+'%';filter.push(or(sql`lower(${visits.name}) like ${pattern}`,sql`${visits.phone} like ${pattern}`)!);}
  if(stage!=='all')filter.push(['new','contacted','waiting'].includes(stage)?and(eq(visits.status,'requested'),eq(sql`coalesce(${cases.stage}, 'new')`,stage))!:eq(visits.status,stage==='booked'?'confirmed':stage as any));
  if(page)filter.push(or(lt(visits.createdAt,page.date),and(eq(visits.createdAt,page.date),lt(visits.id,page.id)))!);
  const rows=await d.select({...visitFields,crmStage:cases.stage,assigneeId:cases.assigneeId,assigneeName:socialProfiles.name})
   .from(visits).leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).leftJoin(socialProfiles,eq(cases.assigneeId,socialProfiles.userId))
   .where(and(...filter)).orderBy(desc(visits.createdAt),desc(visits.id)).limit(101);
  const groups=await d.select({status:visits.status,stage:cases.stage,total:sql<number>`count(*)`}).from(visits)
   .leftJoin(cases,and(eq(visits.id,cases.appointmentId),eq(cases.clinicId,r.params.clinicId))).where(eq(visits.clinicId,r.params.clinicId)).groupBy(visits.status,cases.stage);
  const counts:Record<string,number>={new:0,contacted:0,waiting:0,booked:0,completed:0,cancelled:0};
  for(const g of groups){const k=crmStage(g.status,g.stage);counts[k]=(counts[k]||0)+Number(g.total);}
  const openTasks=await d.select({id:tasks.id,appointmentId:tasks.appointmentId,title:tasks.title,dueAt:tasks.dueAt,state:tasks.state,
   version:tasks.version,assigneeId:tasks.assigneeId,assigneeName:socialProfiles.name,name:visits.name})
   .from(tasks).innerJoin(visits,and(eq(tasks.appointmentId,visits.id),eq(visits.clinicId,r.params.clinicId)))
   .leftJoin(socialProfiles,eq(tasks.assigneeId,socialProfiles.userId)).where(and(eq(tasks.clinicId,r.params.clinicId),eq(tasks.state,'open')))
   .orderBy(asc(tasks.dueAt),asc(tasks.id)).limit(101);
  const visible=rows.slice(0,100),last=visible.at(-1);
  s.json({clinic,counts,items:visible.map(({crmStage:stage,...a})=>({...a,stage:crmStage(a.status,stage)})),
   nextCursor:rows.length>100&&last?Buffer.from(JSON.stringify({id:last.id,date:last.createdAt.toISOString()})).toString('base64url'):null,
   tasks:openTasks.slice(0,100),moreTasks:openTasks.length>100,timeZone:'Asia/Almaty'});
 }));
 app.get(prefix+'/:clinicId/crm/:appointmentId',access,guard(async(r,s)=>{
  const d=await db(),clinic=await authorize(d,r,s),a=await appointment(d,r);
  const[c]=await d.select().from(cases).where(and(eq(cases.appointmentId,a.id),eq(cases.clinicId,r.params.clinicId))).limit(1);
  const managers=await d.select({id:clinicManagers.userId,name:socialProfiles.name}).from(clinicManagers)
   .leftJoin(socialProfiles,eq(clinicManagers.userId,socialProfiles.userId))
   .where(and(eq(clinicManagers.clinicId,r.params.clinicId),eq(clinicManagers.active,true))).orderBy(asc(socialProfiles.name));
  const history=await d.select(visitFields).from(visits).where(and(eq(visits.clinicId,r.params.clinicId),eq(visits.userId,a.userId),
   a.familyId?eq(visits.familyId,a.familyId):isNull(visits.familyId),eq(visits.name,a.name),ne(visits.id,a.id))).orderBy(desc(visits.createdAt)).limit(10);
  const rows=await d.select().from(tasks).where(and(eq(tasks.clinicId,r.params.clinicId),eq(tasks.appointmentId,a.id))).orderBy(asc(tasks.dueAt)).limit(100);
  s.json({clinic,appointment:Object.fromEntries(Object.keys(visitFields).map(k=>[k,(a as any)[k]])),
   case:{stage:crmStage(a.status,c?.stage||null),contactStage:c?.stage||'new',version:c?.version||0,assigneeId:c?.assigneeId||null,note:c?.note||''},managers,tasks:rows,history});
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
