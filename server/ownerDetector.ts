import type { Express, Request, Response } from 'express';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { inferenceReview } from './imageReview';
const input=z.object({kind:z.literal('panoramic'),consent:z.literal(true),acknowledgeResearch:z.literal(true),
  imageBase64:z.string().min(64).max(900000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
function previewAllowed(m:any){return m.clinical_validation===false&&m.public_deployment_approved===false&&(m.owner_research_preview_only===true||(m.owner_research_preview_only===false&&m.deployment_mode==='authenticated_experimental'));}
function restorationsSummary(){
  try{
    const folder=path.resolve('inference/dental_restorations_research');
    const m=JSON.parse(readFileSync(path.join(folder,'research.json'),'utf8'));
    const classes=['crown','filling','impacted_wisdom_tooth','implant','root_canal_treatment'];
    if(m.architecture!=='yolox-nano-restorations-v1'||JSON.stringify(m.classes)!==JSON.stringify(classes)||!previewAllowed(m))return undefined;
    if(m.input_size!==320||m.max_detections!==30||typeof m.confidence!=='number'||m.confidence<.001||m.confidence>1||typeof m.nms_iou!=='number'||m.nms_iou<0||m.nms_iou>1)return undefined;
    if(createHash('sha256').update(readFileSync(path.join(folder,'research.onnx'))).digest('hex')!==m.sha256)return undefined;
    return {model:m.model,sha256:m.sha256,medicalReleaseReady:false,requiresClinicianReview:true,classes,source:m.source,heldOutTest:m.serving_held_out_test||m.held_out_test,trainingEpochs:m.training_epochs,userExperimentalEnabled:m.owner_research_preview_only===false&&m.deployment_mode==='authenticated_experimental'};
  }catch{return undefined;}
}
export function researchSummary(){
  try{
    const folder=path.resolve('inference/dental_grid_research');
    if(!existsSync(path.join(folder,'research.onnx')))return {available:false};
    const m=JSON.parse(readFileSync(path.join(folder,'research.json'),'utf8'));
    if(!previewAllowed(m)||createHash('sha256').update(readFileSync(path.join(folder,'research.onnx'))).digest('hex')!==m.sha256)return {available:false};
    const restorations=restorationsSummary();
    return {available:true,userExperimentalEnabled:m.owner_research_preview_only===false&&m.deployment_mode==='authenticated_experimental'&&restorations?.userExperimentalEnabled===true,model:restorations?'YOLOX Nano · кариес, импланты и реставрации':m.model,clinicalValidation:false,publicDeploymentApproved:false,
      medicalReleaseReady:false,requiresClinicianReview:true,modelVersions:[{architecture:m.architecture,sha256:m.sha256,classes:m.classes},...(restorations?[{architecture:'yolox-nano-restorations-v1',sha256:restorations.sha256,classes:restorations.classes}]:[])],classes:['suspected_caries',...(restorations?.classes||[])],additionalModels:restorations?[restorations]:[],source:m.source,heldOutTest:m.serving_held_out_test||m.held_out_test,trainingEpochs:m.training_epochs,
      evaluationProtocol:m.data_expansion?'Смешанная выборка: DentalOPG уже использовался для сравнения версий; PanoraDent отложен от этого обучения. Независимость пациентов не подтверждена.':undefined};
  }catch{return {available:false};}
}
export function registerOwnerDetector(app:Express,authorized:(r:Request)=>boolean,sameOrigin:(r:Request,s:Response)=>boolean,
  deps:{local?:typeof inferenceReview;summary?:typeof researchSummary}={}){
  const local=deps.local||inferenceReview,summary=deps.summary||researchSummary;let busy=false;
  app.get('/api/owner/detector',(req,res)=>{
    if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
    res.set('Cache-Control','no-store').json(summary());
  });
  app.post('/api/owner/detector/preview',async(req,res)=>{
    res.set('Cache-Control','no-store');
    if(!authorized(req)){res.status(401).json({error:'Войдите как владелец.'});return;}
    if(!sameOrigin(req,res))return;
    const parsed=input.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Нужен панорамный снимок, согласие и подтверждение исследовательского режима.'});return;}
    if(busy){res.status(429).json({error:'Дождитесь завершения предыдущей проверки.'});return;}
    const info=summary();if(!info.available){res.status(503).json({error:'Исследовательская модель ещё не подготовлена.'});return;}
    busy=true;
    try{const result=await local('/review/grid',parsed.data);res.status(result.status).json(result.status===200?{...result.data,medicalReleaseReady:false,requiresClinicianReview:true,modelVersions:info.modelVersions||[]}:result.data);}
    catch{res.status(503).json({error:'Исследовательская обработка временно недоступна.'});}
    finally{busy=false;}
  });
}
