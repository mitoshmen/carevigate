/** Local, synthetic fixtures only. Never connects to production or sends notifications. */
import mysql from 'mysql2/promise';
import {drizzle} from 'drizzle-orm/mysql2';
import {migrate} from 'drizzle-orm/mysql2/migrator';
import {randomUUID,createHash} from 'node:crypto';
import express from 'express';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
process.env.DATABASE_URL='mysql://root:crm-local-only@127.0.0.1:13308/carevigate_crm_test';process.env.DATABASE_CA_CERT='';process.env.DATABASE_CA_CERT_PATH='';process.env.NODE_ENV='test';
assert.equal(new URL(process.env.DATABASE_URL).hostname,'127.0.0.1');
const sql=await mysql.createConnection({host:'127.0.0.1',port:13308,user:'root',password:'crm-local-only',database:'carevigate_crm_test'});
await migrate(drizzle(sql),{migrationsFolder:'./drizzle'});
const {registerClinicDesk,registerClinicDeskOwner}=await import('../server/clinicDesk');
const manager=randomUUID(),otherManager=randomUUID(),colleague=randomUUID(),patient=randomUUID(),doctor=randomUUID(),clinic=randomUUID(),otherClinic=randomUUID();
const tokens=new Map<string,string>();
for(const [user,role]of [[manager,'patient'],[otherManager,'patient'],[colleague,'patient'],[patient,'patient'],[doctor,'doctor']]){
 const token=randomUUID();tokens.set(user,token);await sql.execute('INSERT INTO social_users(id,displayName) VALUES (?,?)',[user,'LOCAL CRM USER']);
 await sql.execute('INSERT INTO social_profiles(userId,name,role,language) VALUES (?,?,?,?)',[user,'LOCAL CRM USER',role,'ru']);
 await sql.execute('INSERT INTO social_sessions(id,userId,tokenHash,expiresAt) VALUES (?,?,?,?)',[randomUUID(),user,createHash('sha256').update(token).digest('hex'),new Date(Date.now()+3600000)]);
}
for(const id of [clinic,otherClinic])await sql.execute('INSERT INTO booking_clinics(id,name,address,phone,agreementConfirmed,active) VALUES (?,?,?,?,true,true)',[id,'LOCAL CRM CLINIC','LOCAL ADDRESS','+77000000000']);
for(const [user,org]of [[manager,clinic],[colleague,clinic],[otherManager,otherClinic]])await sql.execute('INSERT INTO clinic_managers(id,userId,clinicId,active) VALUES (?,?,?,true)',[randomUUID(),user,org]);
const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
const add=async(org:string,name:string,familyId:string|null=null)=>{const id=randomUUID();await sql.execute("INSERT INTO appointment_requests(id,userId,clinicId,clinicName,name,phone,requestedDate,requestedTime,status,consentAt,familyId) VALUES (?,?,?,?,?,?,?,'10:00','requested',NOW(),?)",[id,patient,org,'LOCAL CRM CLINIC',name,'+77000000000',date,familyId]);return id;};
const appointment=await add(clinic,'LOCAL MAIN PATIENT'),foreign=await add(otherClinic,'LOCAL FOREIGN PATIENT'),second=await add(clinic,'LOCAL OTHER NAME');
const family=randomUUID();await sql.execute("INSERT INTO care_family(id,userId,name,relationship,consentAt) VALUES (?,?,?,'relative',NOW())",[family,patient,'LOCAL MAIN PATIENT']);await add(clinic,'LOCAL MAIN PATIENT',family);
for(let i=0;i<103;i++)await add(clinic,'LOCAL PAGINATION '+i);
const app=express();app.use(express.json());registerClinicDesk(app);registerClinicDeskOwner(app,r=>r.headers['x-local-owner']==='yes',(r,s)=>r.headers.origin===process.env.APP_PUBLIC_ORIGIN?true:(s.status(403).end(),false));
const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as any).port;process.env.APP_PUBLIC_ORIGIN='https://crm-local.invalid';
const req=(path:string,body?:unknown,method=body?'POST':'GET',user=manager,owner=false,evil=false)=>fetch(origin+path,{method,headers:{Origin:evil?'https://evil.invalid':process.env.APP_PUBLIC_ORIGIN!,Cookie:'dentalx_session='+(tokens.get(user)||''),'Content-Type':'application/json',...(owner?{'x-local-owner':'yes'}:{})},...(body?{body:JSON.stringify(body)}:{})});
const root=`/api/clinic-desk/${clinic}/crm`,card=root+'/'+appointment;
async function expectCode(r:Response,code:number){assert.equal(r.status,code,await r.text());}
let success=false;
try{
 await expectCode(await req(root,undefined,'GET','anonymous'),401);await expectCode(await req(root,undefined,'GET',patient),403);await expectCode(await req(root,undefined,'GET',doctor),403);
 await expectCode(await req(`/api/clinic-desk/${otherClinic}/crm`),403);await expectCode(await req(root+'/'+foreign),404);await expectCode(await req(`/api/owner/clinic-desk/${clinic}/crm`),401);
 const first=await(await req(root)).json();assert.equal(first.items.length,100);assert.equal(first.counts.new,106);assert(first.nextCursor);assert(first.items.every((v:any)=>!v.userId&&!v.intake&&!v.note));
 const next=await(await req(root+'?cursor='+encodeURIComponent(first.nextCursor))).json();assert.equal(next.items.length,6);assert(!first.items.some((a:any)=>next.items.some((b:any)=>a.id===b.id)));assert.equal(next.nextCursor,null);
 const search=await(await req(root+'?q='+encodeURIComponent('LOCAL MAIN PATIENT'))).json();assert.equal(search.items.length,2);assert(search.items.some((a:any)=>a.id===appointment));
 await expectCode(await req(root+'?cursor=invalid'),400);
 const detail=await(await req(card)).json();assert.equal(detail.case.version,0);assert.equal(detail.history.length,0,'other names with same account/phone are not merged');assert.equal(detail.managers.length,2);
 const input={version:0,stage:'contacted',assigneeId:colleague,note:'LOCAL CALLBACK\nafter 18:00'};
 await expectCode(await req(card,input,'PUT',manager,false,true),403);await expectCode(await req(card,input,'PUT'),200);await expectCode(await req(card,input,'PUT'),409);
 await expectCode(await req(card,{...input,version:1,assigneeId:otherManager},'PUT'),409);await expectCode(await req(card,{...input,version:1,stage:'booked'},'PUT'),400);
 const board=await(await req(root+'?stage=contacted')).json();assert.equal(board.items.length,1);assert.equal(board.counts.contacted,1);
 const due=new Date(Date.now()+86400000+5*3600000).toISOString().slice(0,16),taskId=randomUUID(),task={requestId:taskId,title:'LOCAL CALLBACK TASK',dueLocal:due,assigneeId:colleague};
 await expectCode(await req(card+'/tasks',task),200);await expectCode(await req(card+'/tasks',task),200);
 const [totals]=await sql.execute<any[]>('SELECT COUNT(*) total FROM clinic_crm_tasks WHERE id=?',[taskId]);assert.equal(Number(totals[0].total),1);
 await expectCode(await req(root+'/'+second+'/tasks/'+taskId,{version:0,state:'done'},'PATCH'),404);
 await expectCode(await req(card+'/tasks/'+taskId,{version:0,state:'done'},'PATCH'),200);await expectCode(await req(card+'/tasks/'+taskId,{version:0,state:'open'},'PATCH'),409);
 await expectCode(await req(card+'/tasks/'+taskId,{version:1},'DELETE'),200);
 await expectCode(await req(card+'/tasks',{...task,requestId:randomUUID(),dueLocal:'2026-01-01T10:00'}),400);
 await sql.execute("UPDATE appointment_requests SET status='confirmed',confirmedDate=?,confirmedTime='10:00' WHERE id=?",[date,appointment]);
 const booked=await(await req(card)).json();assert.equal(booked.case.stage,'booked');assert.equal(booked.case.contactStage,'contacted');
 await expectCode(await req(card,{...input,version:1,stage:'new'},'PUT'),409);
 await expectCode(await req(card,{...input,version:1,note:'LOCAL UPDATED NOTE'},'PUT'),200);
 await sql.execute('UPDATE clinic_managers SET active=false WHERE userId=? AND clinicId=?',[colleague,clinic]);
 await expectCode(await req(card,{...input,version:2},'PUT'),409);
 const kept=randomUUID();await expectCode(await req(card+'/tasks',{...task,requestId:kept,assigneeId:null}),200);
 await sql.execute('UPDATE clinic_managers SET active=false WHERE userId=? AND clinicId=?',[manager,clinic]);await expectCode(await req(root),403);await expectCode(await req(card,{...input,version:2,assigneeId:null},'PUT'),403);
 await expectCode(await req(`/api/owner/clinic-desk/${clinic}/crm`,undefined,'GET',manager,true),200);
 await sql.execute('UPDATE booking_clinics SET active=false WHERE id=?',[clinic]);await expectCode(await req(`/api/owner/clinic-desk/${clinic}/crm/${appointment}`,{...input,version:2,assigneeId:null},'PUT',manager,true),409);
 await sql.execute('DELETE FROM social_users WHERE id=?',[patient]);
 const [left]=await sql.execute<any[]>('SELECT COUNT(*) total FROM clinic_crm_cases WHERE appointmentId=?',[appointment]);assert.equal(Number(left[0].total),0);
 const [leftTasks]=await sql.execute<any[]>('SELECT COUNT(*) total FROM clinic_crm_tasks WHERE id=?',[kept]);assert.equal(Number(leftTasks[0].total),0);
 success=true;console.log('PASS CRM: all migrations; isolation; no role-based self-access; owner visibility; search/keyset pages; real derived funnel; optimistic conflicts; active assignees; task retry, lifecycle and deadlines; revocation; inactive clinic; deletion cascades.');
}catch(e){console.error(e);}finally{
 await new Promise<void>(r=>server.close(()=>r()));await sql.execute('DELETE FROM social_users WHERE id IN (?,?,?,?,?)',[manager,otherManager,colleague,patient,doctor]);await sql.execute('DELETE FROM booking_clinics WHERE id IN (?,?)',[clinic,otherClinic]);await sql.end();process.exit(success?0:1);
}
