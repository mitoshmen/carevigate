import { createHash } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { clinicSchedules, appointmentRequests } from '../drizzle/schema';
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text=z.string().trim().min(1).max(100).refine(x=>!/[\p{Cc}\p{Cf}]/u.test(x));
export const scheduleInput=z.object({
 providers:z.array(z.object({id:z.string().uuid(),name:text,active:z.boolean(),days:z.array(z.number().int().min(0).max(6)).min(1).max(7),start:clock,end:clock,breakStart:clock.nullable(),breakEnd:clock.nullable()}).strict()
 .refine(p=>p.start<p.end&&new Set(p.days).size===p.days.length&&((p.breakStart===null&&p.breakEnd===null)||(p.breakStart!==null&&p.breakEnd!==null&&p.start<=p.breakStart&&p.breakStart<p.breakEnd&&p.breakEnd<=p.end)))).max(40),
 services:z.array(z.object({id:z.string().uuid(),name:text,active:z.boolean(),durationMinutes:z.number().int().min(5).max(180)}).strict()).max(40),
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
