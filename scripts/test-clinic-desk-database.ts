/** Isolated local fixtures only. Never reads production credentials or delivers messages. */
import mysql from 'mysql2/promise';
import {drizzle} from 'drizzle-orm/mysql2';
import {migrate} from 'drizzle-orm/mysql2/migrator';
import {randomUUID,createHash} from 'node:crypto';
import express from 'express';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
process.env.DATABASE_URL='mysql://root:clinical-local-test-only@127.0.0.1:13307/dental_clinical_test';
process.env.DATABASE_CA_CERT='';process.env.DATABASE_CA_CERT_PATH='';process.env.NODE_ENV='test';
const sql=await mysql.createConnection({host:'127.0.0.1',port:13307,user:'root',password:'clinical-local-test-only',database:'dental_clinical_test'});
await migrate(drizzle(sql),{migrationsFolder:'./drizzle'});
const {registerClinicDesk,registerClinicDeskOwner}=await import('../server/clinicDesk');
const {registerClinicalRoutes}=await import('../server/clinicalWorkflow');
const {registerAppointmentRoutes,registerAppointmentOwnerRoutes}=await import('../server/appointments');
const {notificationEventValid,appointmentSnapshot}=await import('../server/notifications');
const manager=randomUUID(),patient=randomUUID(),clinic=randomUUID(),other=randomUUID(),appointment=randomUUID(),token=randomUUID();
for(const id of [manager,patient]){
 await sql.execute('INSERT INTO social_users(id,displayName) VALUES (?,?)',[id,'LOCAL-ONLY']);
 await sql.execute("INSERT INTO social_profiles(userId,name,role,language) VALUES (?,?,'patient','ru')",[id,'LOCAL-ONLY']);
}
await sql.execute('INSERT INTO social_sessions(id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)',[randomUUID(),manager,createHash('sha256').update(token).digest('hex'),new Date(Date.now()+3600000)]);
for(const id of [clinic,other])await sql.execute('INSERT INTO booking_clinics(id,name,address,phone,agreementConfirmed,active) VALUES (?,?,?,?,true,true)',[id,'LOCAL-CLINIC','LOCAL-ADDRESS','+77000000000']);
const date=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
await sql.execute("INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,status,consentAt) VALUES (?,?,?,?,?,?,?,'10:00','requested',NOW())",[appointment,patient,clinic,'LOCAL-CLINIC','LOCAL-PATIENT','+77000000000',date]);
const app=express();app.use(express.json());registerClinicDesk(app);registerClinicalRoutes(app);registerAppointmentRoutes(app);
registerAppointmentOwnerRoutes(app,r=>r.headers['x-local-owner']==='yes',(r,s)=>r.headers.origin===process.env.APP_PUBLIC_ORIGIN?true:(s.status(403).end(),false));
registerClinicDeskOwner(app,r=>r.headers['x-local-owner']==='yes',(r,s)=>r.headers.origin===process.env.APP_PUBLIC_ORIGIN?true:(s.status(403).end(),false));
const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+(server.address() as any).port;process.env.APP_PUBLIC_ORIGIN="https://clinic-desk-test.invalid";
const req=(path:string,method='GET',body?:unknown,owner=false)=>fetch(origin+path,{method,headers:{Origin:process.env.APP_PUBLIC_ORIGIN,Cookie:'dentalx_session='+token,'Content-Type':'application/json',...(owner?{'x-local-owner':'yes'}:{})},...(body?{body:JSON.stringify(body)}:{})});
const grant={userId:manager,clinicId:clinic,active:true,reason:'LOCAL AUTHORITY CHECK',authorityChecked:true};
let success=false;
try{
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments`)).status,403);
 assert.equal((await req('/api/owner/clinic-desk','PUT',grant)).status,401);
 assert.equal((await req('/api/owner/clinic-desk','PUT',grant,true)).status,200);
 const list=await (await req(`/api/clinic-desk/${clinic}/appointments`)).json();assert.equal(list.appointments.length,1);assert.equal(list.appointments[0].userId,undefined);
 assert.equal((await req(`/api/clinic-desk/${other}/appointments`)).status,403);
 assert.equal((await req(`/api/clinical/appointments/${appointment}`)).status,404);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${appointment}`,'PATCH',{status:'confirmed'})).status,200);
 let [rows]=await sql.execute<any[]>('SELECT * FROM appointment_requests WHERE id=?',[appointment]);const confirmed=rows[0];
 assert.equal(confirmed.status,'confirmed');assert.equal(confirmed.slotKey,`${clinic}:${date}:10:00`);
 assert.equal(await notificationEventValid({id:randomUUID(),userId:patient,kind:'appointment',referenceId:appointment,snapshot:appointmentSnapshot(confirmed)} as any),true);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${appointment}`,'PATCH',{status:'confirmed'})).status,409);
 const duplicate=randomUUID();await sql.execute("INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,status,consentAt) VALUES (?,?,?,?,?,?,?,'10:00','requested',NOW())",[duplicate,patient,clinic,'LOCAL-CLINIC','LOCAL-PATIENT','+77000000000',date]);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${duplicate}`,'PATCH',{status:'confirmed'})).status,409);
 const [audit]=await sql.execute<any[]>("SELECT * FROM clinic_desk_audit WHERE action='appointment:requested:confirmed' AND clinicId=?",[clinic]);assert.equal(audit.length,1,'failed transaction must not add audit');
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${appointment}`,'PATCH',{status:'cancelled'})).status,200);
 assert.equal(await notificationEventValid({id:randomUUID(),userId:patient,kind:'appointment',referenceId:appointment,snapshot:appointmentSnapshot(confirmed)} as any),false);
 assert.equal((await req('/api/owner/clinic-desk','PUT',{...grant,active:false},true)).status,200);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments`)).status,403);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${duplicate}`,'PATCH',{status:'confirmed'})).status,403);

 // Scheduling uses actual transactions and the same guards for manager and owner paths.
 assert.equal((await req('/api/owner/clinic-desk','PUT',grant,true)).status,200);
 const provider=randomUUID(),provider2=randomUUID(),service=randomUUID();
 const configuration={providers:[provider,provider2].map((id,i)=>({id,name:'LOCAL DOCTOR '+i,active:true,days:[0,1,2,3,4,5,6],start:'09:00',end:'18:00',breakStart:'13:00',breakEnd:'14:00'})),services:[{id:service,name:'LOCAL SERVICE',active:true,durationMinutes:45}]};
 assert.equal((await req(`/api/owner/clinic-desk/${clinic}/schedule`,'PUT',configuration,true)).status,200);
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${duplicate}`,'PATCH',{status:'confirmed'})).status,409);
 const choose={status:'confirmed',providerId:provider,serviceId:service,date,time:'10:00'};
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${duplicate}`,'PATCH',choose)).status,200);
 const addVisit=async()=>{const id=randomUUID();await sql.execute("INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,status,consentAt) VALUES (?,?,?,?,?,?,?,'10:00','requested',NOW())",[id,patient,clinic,'LOCAL-CLINIC','LOCAL-PATIENT','+77000000000',date]);return id;};
 const parallel=await addVisit();
 assert.equal((await req(`/api/owner/booking/appointments/${parallel}`,'PATCH',{...choose,providerId:provider2},true)).status,200,'different doctors can work in parallel');
 const overlap=await addVisit();
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${overlap}`,'PATCH',{...choose,time:'10:30'})).status,409,'same doctor overlap rejected');
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${overlap}`,'PATCH',{...choose,time:'12:45'})).status,409,'full duration must avoid lunch');
 assert.equal((await req(`/api/clinic-desk/${clinic}/appointments/${overlap}`,'PATCH',{...choose,time:'10:45'})).status,200,'adjacent intervals allowed');
 const concurrency=await Promise.all([addVisit(),addVisit()]);
 const codes=await Promise.all(concurrency.map(id=>req(`/api/clinic-desk/${clinic}/appointments/${id}`,'PATCH',{...choose,time:'15:00'}).then(r=>r.status)));
 assert.deepEqual(codes.sort(),[200,409],'only one concurrent confirmation can reserve the interval');
 const patientToken=randomUUID();await sql.execute('INSERT INTO social_sessions(id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)',[randomUUID(),patient,createHash('sha256').update(patientToken).digest('hex'),new Date(Date.now()+3600000)]);
 const patientReq=(path:string,body?:unknown)=>fetch(origin+path,{method:body?'POST':'GET',headers:{Origin:process.env.APP_PUBLIC_ORIGIN!,Cookie:'dentalx_session='+patientToken,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const patientRows=await(await patientReq('/api/booking/appointments')).json();const toAttend=patientRows.appointments.find((x:any)=>x.id===duplicate);
 assert.equal(toAttend.attendanceConfirmed,false);assert.equal(typeof toAttend.attendanceToken,'string');
 assert.equal((await req(`/api/booking/appointments/${duplicate}/attendance`,'POST',{slotStamp:toAttend.attendanceToken})).status,404,'manager cannot impersonate patient');
 assert.equal((await patientReq(`/api/booking/appointments/${duplicate}/attendance`,{slotStamp:toAttend.attendanceToken})).status,200);
 const moveId=randomUUID();await sql.execute("INSERT INTO appointment_reschedules(id,appointmentId,userId,clinicId,date,time,previousDate,previousTime,status,pendingKey) VALUES (?,?,?,?,?,'16:00',?,'10:00','pending',?)",[moveId,duplicate,patient,clinic,date,date,duplicate]);
 assert.equal((await req(`/api/clinic-desk/${clinic}/reschedules/${moveId}`,'POST',{decision:'approved',availabilityConfirmed:true})).status,200);
 const afterMove=await(await patientReq('/api/booking/appointments')).json();assert.equal(afterMove.appointments.find((x:any)=>x.id===duplicate).attendanceConfirmed,false);
 assert.equal((await patientReq(`/api/booking/appointments/${duplicate}/attendance`,{slotStamp:toAttend.attendanceToken})).status,409,'old time cannot be acknowledged');
 success=true;console.log('PASS: all migrations, real owner grants, cross-clinic isolation, no clinical access, transactional slot collision rollback, notification invalidation, schedule hours/breaks, concurrent booking collisions, parallel doctors, owner workflow, patient attendance and reschedule invalidation.');
}catch(error){console.error(error);}
finally{
 await new Promise<void>(r=>server.close(()=>r()));await sql.execute('DELETE FROM booking_clinics WHERE id IN (?,?)',[clinic,other]).catch(()=>{});
 await sql.execute('DELETE FROM appointment_requests WHERE userId=?',[patient]);await sql.execute('DELETE FROM booking_clinics WHERE id IN (?,?)',[clinic,other]);await sql.execute('DELETE FROM social_users WHERE id IN (?,?)',[manager,patient]);await sql.end();process.exit(success?0:1);
}
