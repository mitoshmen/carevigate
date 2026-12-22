import { createHash } from 'node:crypto';
import { and, eq, ne, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { clinicSchedules, appointmentRequests } from '../drizzle/schema';
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text=z.string().trim().min(1).max(100).refine(x=>!/[\p{Cc}\p{Cf}]/u.test(x));
export const scheduleInput=z.object({
 providers:z.array(z.object({id:z.string().uuid(),name:text,active:z.boolean(),days:z.array(z.number().int().min(0).max(6)).min(1).max(7),start:clock,end:clock,breakStart:clock.nullable(),breakEnd:clock.nullable()}).strict()
 .refine(p=>p.start<p.end&&new Set(p.days).size===p.days.length&&((p.breakStart===null&&p.breakEnd===null)||(p.breakStart!==null&&p.breakEnd!==null&&p.start<=p.breakStart&&p.breakStart<p.breakEnd&&p.breakEnd<=p.end)))).max(40),
 services:z.array(z.object({id:z.string().uuid(),name:text,active:z.boolean(),durationMinutes:z.number().int().min(5).max(180),
  // Price in tenge set by the clinic; null means "ask the clinic". Older schedules have no price at all.
  price:z.number().int().min(0).max(10000000).nullable().optional(),priceTo:z.number().int().min(0).max(10000000).nullable().optional(),
  // What the clinic asks the patient to do before this service; shown on their visit card.
  preparation:z.string().trim().max(1000).nullable().optional()}).strict()
  .refine(s=>s.priceTo==null||(s.price!=null&&s.priceTo>=s.price))).max(40),
}).strict().refine(s=>new Set(s.providers.map(x=>x.id)).size===s.providers.length&&new Set(s.services.map(x=>x.id)).size===s.services.length);
export type ClinicSchedule=z.infer<typeof scheduleInput>;
export class ScheduleError extends Error { constructor(public status:number,message:string){super(message);} }
export const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
export function visitInterval(time:string,duration:number){return {start:minutes(time),end:minutes(time)+duration};}
export function overlaps(a:{start:number,end:number},b:{start:number,end:number}){return a.start<b.end&&b.start<a.end;}
export async function loadClinicSchedule(d:any,clinicId:string,lock=true):Promise<ClinicSchedule|null>{
 const q=d.select().from(clinicSchedules).where(eq(clinicSchedules.clinicId,clinicId)).limit(1);
 const [row]=await(lock?q.for('update'):q);
 return row?scheduleInput.parse(row.configuration):null;
}
export function validateProviderTime(config:ClinicSchedule,providerId:string,date:string,time:string,duration:number){
 const p=config.providers.find(p=>p.id===providerId&&p.active);
 if(!p)throw new ScheduleError(409,'Выберите действующего врача из расписания клиники.');
 const interval=visitInterval(time,duration),day=new Date(date+'T12:00:00Z').getUTCDay();
 if(!p.days.includes(day)||interval.start<minutes(p.start)||interval.end>minutes(p.end)||interval.end>1440)
  throw new ScheduleError(409,'Приём целиком должен помещаться в рабочее время врача.');
 if(p.breakStart&&p.breakEnd&&overlaps(interval,{start:minutes(p.breakStart),end:minutes(p.breakEnd)}))
  throw new ScheduleError(409,'Приём пересекается с перерывом врача.');
 return p;
}
// Caller must hold the schedule row lock before locking any appointment row.
export async function scheduleAssignment(d:any,a:any,date:string,time:string,config:ClinicSchedule|null,selection?:{providerId?:string;serviceId?:string}){
 if(!config){if(selection?.providerId||selection?.serviceId)throw new ScheduleError(409,'Расписание клиники ещё не настроено.');return {};}
 const providerKey=selection?.providerId||a.providerKey,serviceKey=selection?.serviceId||a.serviceKey;
 if(!providerKey||!serviceKey)throw new ScheduleError(409,'Выберите врача и услугу в расписании клиники.');
 const service=config.services.find(s=>s.id===serviceKey&&s.active);
 if(!service)throw new ScheduleError(409,'Выберите действующую услугу.');
 const durationMinutes=a.status==='confirmed'&&a.durationMinutes?a.durationMinutes:service.durationMinutes;
 validateProviderTime(config,providerKey,date,time,durationMinutes);
 const interval=visitInterval(time,durationMinutes);
 // Current read after schedule lock; all confirmation and reschedule paths use this lock.
 const rows=await d.select({id:appointmentRequests.id,providerKey:appointmentRequests.providerKey,time:appointmentRequests.confirmedTime,duration:appointmentRequests.durationMinutes})
 .from(appointmentRequests).where(and(eq(appointmentRequests.clinicId,a.clinicId),eq(appointmentRequests.status,'confirmed'),eq(appointmentRequests.confirmedDate,date),ne(appointmentRequests.id,a.id))).for('update');
 if(rows.some((b:any)=>!b.providerKey||!b.duration))throw new ScheduleError(409,'Есть прежние подтверждённые записи без врача или длительности на этот день. Сначала согласуйте их отмену и повторное подтверждение с назначением врача.');
 if(rows.some((b:any)=>b.providerKey===providerKey&&overlaps(interval,visitInterval(b.time,b.duration))))
  throw new ScheduleError(409,'У врача уже есть приём в этом интервале. Выберите другое время.');
 return {providerKey,serviceKey,durationMinutes,slotKey:createHash('sha256').update([a.clinicId,providerKey,date,time].join('|')).digest('hex')};
}
export function attendanceToken(a:any){
 if(a.status!=='confirmed'||!a.confirmedDate||!a.confirmedTime)return null;
 return createHash('sha256').update(JSON.stringify([a.id,a.clinicId,a.confirmedDate,a.confirmedTime,a.providerKey||null,a.durationMinutes||null])).digest('hex');
}
export function attendanceCurrent(a:any,stamp:string|null|undefined){return !!stamp&&stamp===attendanceToken(a);}

/** Start times (HH:MM, Almaty) when this doctor can take a visit of `duration` minutes on `date`.
 * `busy` are the doctor's taken intervals; `notBefore` hides times already past today. */
export function freeTimes(config:ClinicSchedule,providerId:string,date:string,duration:number,busy:{start:number,end:number}[],notBefore=-1){
 const p=config.providers.find(p=>p.id===providerId&&p.active);if(!p)return [];
 if(!p.days.includes(new Date(date+'T12:00:00Z').getUTCDay()))return [];
 const step=duration>=30?30:15,out:string[]=[],from=minutes(p.start),to=minutes(p.end);
 const pause=p.breakStart&&p.breakEnd?{start:minutes(p.breakStart),end:minutes(p.breakEnd)}:null;
 for(let t=from;t+duration<=to&&out.length<64;t+=step){
  const slot={start:t,end:t+duration};
  if(t<=notBefore||(pause&&overlaps(slot,pause))||busy.some(b=>overlaps(slot,b)))continue;
  out.push(String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'));
 }
 return out;
}
/** "15 000 ₸" or "15 000–25 000 ₸"; null when the clinic left the price empty. */
export function priceLabel(s:{price?:number|null,priceTo?:number|null}){
 if(s.price==null)return null;
 const f=(n:number)=>n.toLocaleString('ru-RU').replace(/\u00a0/g,' ');
 return s.priceTo!=null&&s.priceTo>s.price?`${f(s.price)}–${f(s.priceTo)} ₸`:`${f(s.price)} ₸`;
}
/** Taken intervals per doctor on `date`: confirmed visits, and requests already aimed at a doctor so two patients are not offered the same time. */
export async function busyByProvider(d:any,clinicId:string,date:string,config:ClinicSchedule,excludeId?:string){
 const rows=await d.select({id:appointmentRequests.id,status:appointmentRequests.status,providerKey:appointmentRequests.providerKey,serviceKey:appointmentRequests.serviceKey,confirmedDate:appointmentRequests.confirmedDate,confirmedTime:appointmentRequests.confirmedTime,requestedDate:appointmentRequests.requestedDate,requestedTime:appointmentRequests.requestedTime,duration:appointmentRequests.durationMinutes})
  .from(appointmentRequests).where(and(eq(appointmentRequests.clinicId,clinicId),inArray(appointmentRequests.status,['requested','confirmed'])));
 const busy=new Map<string,{start:number,end:number}[]>();
 for(const r of rows){
  if(!r.providerKey||r.id===excludeId)continue;
  const day=r.status==='confirmed'?r.confirmedDate:r.requestedDate,time=r.status==='confirmed'?r.confirmedTime:r.requestedTime;
  if(day!==date||!time)continue;
  const duration=r.duration||config.services.find(s=>s.id===r.serviceKey)?.durationMinutes||30;
  busy.set(r.providerKey,[...(busy.get(r.providerKey)||[]),visitInterval(time,duration)]);
 }
 return busy;
}
/** Minutes since midnight in Almaty if `date` is today there, otherwise -1. Times up to 30 minutes ahead are not offered. */
export function almatyNotBefore(date:string,now=new Date()){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Almaty',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const v=(t:string)=>p.find(x=>x.type===t)?.value||'';
 return `${v('year')}-${v('month')}-${v('day')}`===date?Number(v('hour'))*60+Number(v('minute'))+30:-1;
}
