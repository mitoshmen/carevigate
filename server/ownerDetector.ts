import type { Express, Request, Response } from 'express';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { inferenceReview } from './imageReview';
const input=z.object({kind:z.literal('panoramic'),consent:z.literal(true),acknowledgeResearch:z.literal(true),
  imageBase64:z.string().min(64).max(900000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
export function researchSummary(){
  try{
    const folder=path.resolve('inference/dental_grid_research');
    if(!existsSync(path.join(folder,'research.onnx')))return {available:false};
    const m=JSON.parse(readFileSync(path.join(folder,'research.json'),'utf8'));
    if(m.owner_research_preview_only!==true||m.public_deployment_approved!==false)return {available:false};
    return {available:true,model:m.model,clinicalValidation:false,publicDeploymentApproved:false,
      classes:['suspected_caries'],source:m.source,heldOutTest:m.serving_held_out_test||m.held_out_test,trainingEpochs:m.training_epochs,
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
    if(!summary().available){res.status(503).json({error:'Исследовательская модель ещё не подготовлена.'});return;}
    busy=true;
    try{const result=await local('/review/grid',parsed.data);res.status(result.status).json(result.data);}
    catch{res.status(503).json({error:'Исследовательская обработка временно недоступна.'});}
    finally{busy=false;}
  });
}
