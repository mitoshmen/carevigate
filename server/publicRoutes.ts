import type { Express } from 'express';
import path from 'node:path';
export const PUBLIC_SECTIONS = new Set([
  'home','about','care','hospitals','appointments','navigation','queue','preparation','services','life','family','cases','plan','help','product',
  'facilities','settings','profile','dentists','billing','booking','visits','clinic','terms','privacy','copyright','owner','notifications','clinical',
]);
export function registerPublicRoutes(app: Express, documentPath?: string) {
  const file=documentPath || path.resolve(process.cwd(),process.env.NODE_ENV==='production'?'dist/public/demo/index.html':'client/public/demo/index.html');
  app.get(['/demo/:section','/demo/:section/'],(req,res,next)=>{
    if(!PUBLIC_SECTIONS.has(req.params.section))return next();
    if(req.params.section==='care'||req.params.section==='preparation')return res.set('Cache-Control','no-store').redirect(302,'/demo/visits');
    if(req.params.section==='about')return res.set('Cache-Control','no-store').redirect(302,'/demo/');
    if(['owner','notifications','clinical'].includes(req.params.section)){
      const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
      return res.set('Cache-Control','no-store').redirect(302,'/demo/'+query+'#'+req.params.section);
    }
    res.set('Cache-Control','no-store').sendFile(file,error=>{if(error)next(error);});
  });
}
