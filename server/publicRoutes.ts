import type { Express } from 'express';
import path from 'node:path';
export const PUBLIC_SECTIONS = new Set([
  'home','about','care','hospitals','appointments','navigation','queue','preparation','services','life','family','cases','plan','help','product',
  'facilities','settings','profile','dentists','billing','booking','visits','clinic','terms','privacy','copyright','owner','notifications','clinical',
]);
export function registerPublicRoutes(app: Express, documentPath?: string) {
  const file=documentPath || path.resolve(process.cwd(),process.env.NODE_ENV==='production'?'dist/public/demo/index.html':'client/public/demo/index.html');
  const show=(res: import('express').Response,next: import('express').NextFunction)=>res.set('Cache-Control','no-store').sendFile(file,error=>{if(error)next(error);});
  app.get('/',(_req,res,next)=>show(res,next));
  app.get(['/demo','/demo/','/demo/index.html'],(req,res)=>{
    const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
    res.set('Cache-Control','no-store').redirect(302,'/'+query);
  });
  app.get(['/demo/:section','/demo/:section/','/:section','/:section/'],(req,res,next)=>{
    const section=req.params.section;
    if(!PUBLIC_SECTIONS.has(section))return next();
    const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
    const destination=section==='home'||section==='about'||section==='billing'?'':section==='care'||section==='preparation'?'visits':section;
    if(['owner','notifications','clinical'].includes(section))return res.set('Cache-Control','no-store').redirect(302,'/'+query+'#'+section);
    if(req.path.startsWith('/demo/')||destination!==section)return res.set('Cache-Control','no-store').redirect(302,'/'+destination+query);
    show(res,next);
  });
  app.get('/sw.js',(_req,res,next)=>res.set('Cache-Control','no-cache').sendFile(path.join(path.dirname(file),'sw.js'),error=>{if(error)next(error);}));
}
