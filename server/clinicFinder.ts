import type {Express} from 'express';
import {z} from 'zod';

const searchSchema=z.object({city:z.string().trim().max(80).default(''),specialty:z.enum(['private','diagnostic','pediatric','hospitals','polyclinic','medical','oncology','general','orthodontics','children','implants']).default('general'),lat:z.coerce.number().min(-90).max(90).optional(),lon:z.coerce.number().min(-180).max(180).optional()}).strict().refine(v=>(v.city.length>=2)||(v.lat!==undefined&&v.lon!==undefined));
const names={private:'частная клиника',diagnostic:'диагностический центр',pediatric:'детская клиника',hospitals:'больница',polyclinic:'поликлиника',medical:'медицинский центр',oncology:'онкологический центр',general:'стоматология',orthodontics:'стоматология ортодонт',children:'детская стоматология',implants:'стоматология имплантация'};
export function parseClinicQuery(query:unknown){return searchSchema.safeParse(query);}
export function normalizeClinics(data:unknown){
 const rows=(data as {result?:{items?:unknown[]}})?.result?.items;
 if(!Array.isArray(rows))return [];
 return rows.slice(0,20).flatMap(raw=>{
  if(!raw||typeof raw!=='object')return [];
  const r=raw as {id?:unknown;name?:unknown;address_name?:unknown;point?:{lat?:unknown;lon?:unknown}};
  if(typeof r.id!=='string'||!/^\d{1,40}$/.test(r.id)||typeof r.name!=='string'||r.name.length>200)return [];
  const lat=r.point?.lat,lon=r.point?.lon;
  return [{id:r.id,name:r.name,address:typeof r.address_name==='string'?r.address_name.slice(0,250):'',lat:typeof lat==='number'&&Number.isFinite(lat)&&Math.abs(lat)<=90?lat:null,lon:typeof lon==='number'&&Number.isFinite(lon)&&Math.abs(lon)<=180?lon:null}];
 });
}
export function registerClinicFinderRoutes(app:Express){
 let active=0;
 app.get('/api/clinics/config',(_req,res)=>res.set('Cache-Control','no-store').json({provider:'2gis',configured:Boolean(process.env.DGIS_API_KEY?.trim())}));
 app.get('/api/clinics/search',async(req,res)=>{
  res.set('Cache-Control','no-store');const parsed=parseClinicQuery(req.query);
  if(!parsed.success){res.status(400).json({error:'Укажите город или разрешите поиск по местоположению.'});return;}
  const key=process.env.DGIS_API_KEY?.trim();if(!key){res.status(503).json({code:'MAPS_NOT_CONFIGURED',error:'Каталог клиник ещё не подключён. Можно открыть поиск на внешней карте.'});return;}
  if(active>=3){res.status(429).json({error:'Поиск занят. Повторите немного позже.'});return;}
  const q=parsed.data,url=new URL('https://catalog.api.2gis.com/3.0/items');url.searchParams.set('key',key);url.searchParams.set('q',names[q.specialty]+' '+q.city);url.searchParams.set('type','branch');url.searchParams.set('page_size','20');url.searchParams.set('fields','items.point');url.searchParams.set('locale','ru_KZ');
  if(q.lat!==undefined&&q.lon!==undefined){url.searchParams.set('point',q.lon+','+q.lat);url.searchParams.set('radius','10000');url.searchParams.set('sort','distance');}
  active++;
  try{const r=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('provider');const data=await r.json();if(data?.meta?.code!==200)throw Error('provider');res.json({provider:'2gis',clinics:normalizeClinics(data)});}
  catch{res.status(502).json({error:'Каталог карт временно недоступен. Воспользуйтесь внешней картой.'});}finally{active--;}
 });
}
