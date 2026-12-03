import type {Request,Response} from 'express';
import {z} from 'zod';
import {researchSummary} from './ownerDetector';
import {inferenceReview} from './imageReview';
const input=z.object({kind:z.literal('panoramic'),consent:z.literal(true),acknowledgeResearch:z.literal(true),imageBase64:z.string().min(64).max(900000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
/** YOLO X-ray markup is owner-panel only until clinical validation; patients get it only with an explicit server switch. */
export function patientXrayYoloEnabled(){return process.env.PATIENT_XRAY_YOLO_ENABLED==='true';}
export function userDetectorEnabled(){const d=researchSummary();return patientXrayYoloEnabled()&&d.available&&d.userExperimentalEnabled===true;}
export function userDetectorConfig(_req:Request,res:Response){const d=researchSummary();res.set('Cache-Control','no-store').json({...d,available:userDetectorEnabled(),audience:'authenticated_experimental',clinicalValidation:false,publicDeploymentApproved:false});}
export function createUserDetector(local= inferenceReview,summary=researchSummary){let busy=false;return async(req:Request,res:Response)=>{
  res.set('Cache-Control','no-store');const parsed=input.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Выберите панорамный снимок и подтвердите согласие на экспериментальную обработку.'});return;}
  const d=summary();if(!patientXrayYoloEnabled()||!d.available||d.userExperimentalEnabled!==true){res.status(503).json({error:'Экспериментальная разметка временно недоступна.'});return;}
  if(busy){res.set('Retry-After','10').status(429).json({error:'Дождитесь завершения текущей обработки.'});return;}
  busy=true;
  try{const r=await local('/review/grid',parsed.data);if(r.status===200&&(r.data.clinicalValidation!==false||r.data.publicDeploymentApproved!==false))throw Error('invalid_research_flags');res.status(r.status).json(r.status===200?{...r.data,audience:'authenticated_experimental',medicalReleaseReady:false,requiresClinicianReview:true,modelVersions:d.modelVersions||[],disclaimer:'Экспериментальная разметка, не диагноз. Возможны ложные рамки и пропуски. Отсутствие меток не означает отсутствие проблемы. Не принимайте решения о здоровье по этому результату; покажите снимок стоматологу.'}:r.data);}
  catch{res.status(503).json({error:'Не удалось выполнить экспериментальную разметку. Попробуйте позже.'});}
  finally{busy=false;}
};}
export const userDetector=createUserDetector();
