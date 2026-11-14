import {describe,it,expect,vi} from 'vitest';
import express from 'express';import {createServer} from 'node:http';
import {registerOwnerDetector} from './ownerDetector';
describe('owner-only detector preview',()=>{
 it('requires owner authentication, same origin and explicit research acknowledgment; serializes jobs',async()=>{
  const app=express();app.use(express.json());let finish:((v:any)=>void)|undefined;
  const local=vi.fn(()=>new Promise<any>(r=>{finish=r;}));
  registerOwnerDetector(app,r=>r.headers.cookie==='owner=test',(r,s)=>{if(r.headers.origin!=='https://fixture.test'){s.status(403).json({error:'origin'});return false;}return true;},{local,summary:()=>({available:true})});
  const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+(server.address() as any).port;
  const body={kind:'panoramic',consent:true,acknowledgeResearch:true,imageBase64:Buffer.alloc(128,1).toString('base64')};
  const post=(data=body,headers:any={Cookie:'owner=test',Origin:'https://fixture.test'})=>fetch(base+'/api/owner/detector/preview',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  try{
   expect((await fetch(base+'/api/owner/detector')).status).toBe(401);
   expect((await post(body,{})).status).toBe(401);
   expect((await post(body,{Cookie:'owner=test',Origin:'https://foreign.test'})).status).toBe(403);
   expect((await post({...body,acknowledgeResearch:false})).status).toBe(400);
   expect(local).not.toHaveBeenCalled();
   const first=post();for(let n=0;n<40&&!finish;n++)await new Promise(r=>setTimeout(r,5));
   expect((await post()).status).toBe(429);
   finish!({status:200,data:{detections:[],clinicalValidation:false,publicDeploymentApproved:false}});
   const r=await first;expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toBe('no-store');
   expect(local.mock.calls[0][0]).toBe('/review/grid');
  }finally{finish?.({status:503,data:{error:'closed'}});await new Promise<void>(r=>server.close(()=>r()));}
 });
 it('keeps preview unavailable without prepared weights',async()=>{
  const app=express();app.use(express.json());const local=vi.fn();registerOwnerDetector(app,()=>true,()=>true,{local,summary:()=>({available:false})});
  const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try{const r=await fetch('http://127.0.0.1:'+(server.address() as any).port+'/api/owner/detector/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'panoramic',consent:true,acknowledgeResearch:true,imageBase64:Buffer.alloc(128,1).toString('base64')})});expect(r.status).toBe(503);expect(local).not.toHaveBeenCalled();}
  finally{await new Promise<void>(r=>server.close(()=>r()));}
 });
});
