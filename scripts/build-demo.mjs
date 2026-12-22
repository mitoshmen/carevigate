import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=path.join(root,'demo');
await import('./build-legal.mjs');
const {build}=await import('esbuild');
await build({entryPoints:[path.join(root,'shared/hospital-routing.ts')],bundle:true,format:'iife',globalName:'EmQadamModel',outfile:path.join(source,'hospital-routing.js')});
const scripts=['pages.js','i18n-dict.js','i18n-fallback.js','store.js','avatar.js','directory.js','clinic-finder.js','billing.js','legal-config.js','legal.js','journey.js','clinic-route.js','live-services.js','visit-planner.js','care-services.js','clinical-workflow.js','clinic-desk.js','clinic-schedule.js','clinic-crm.js','notifications.js','smile.js','family-schedule-model.js','family-schedule.js','life-plan.js','owner-users.js','image-review.js','symptom-diary.js','vendor/qrcode.js','hospital-routing.js','indoor-3d.js','route-experience.js','hospitals.js','hospital-admin.js','comfort.js','visit-companion.js','next-visit.js','app.js','account.js','owner-detector.js','owner-dashboard.js','voice-input.js','patient-ai.js','medications.js','family-docs.js','diary.js','seasonal.js','navigation.js','pwa.js'];
const extraStyles=['profile.css','directory.css','billing.css','navigation.css','legal.css','journey.css','live-services.css','image-review.css','symptom-diary.css','minimal.css','smile.css','life-plan.css','family-schedule.css','owner-detector.css','liquid-glass.css','hospitals.css','clinic-desk.css','clinic-crm.css','seasonal.css'];
const files=['carevigate-logo.webp','carevigate-logo.png','emqadam-logo.svg','brand-logo-transparent.png','brand-logo.png','index.html','app.css',...extraStyles,...scripts,'sw.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png'];
for(const lang of ['ru','en','kk'])for(const page of ['terms','privacy','copyright'])files.push(page+(lang==='ru'?'':'-'+lang)+'.html');
if(fs.existsSync(path.join(source,'legacy-hero.jpg')))files.push('legacy-hero.jpg');
for(const file of files)if(!fs.existsSync(path.join(source,file)))throw new Error('Missing demo source: '+file);
const hash=crypto.createHash('sha256');
for(const file of files)hash.update(fs.readFileSync(path.join(source,file)));
const version=hash.digest('hex').slice(0,12);
const publicDemo=path.join(root,'client/public/demo');
const destinations=[publicDemo];
for(const destination of destinations){
 for(const file of files){
  const out=path.join(destination,file);fs.mkdirSync(path.dirname(out),{recursive:true});
  if(file==='sw.js')fs.writeFileSync(out,fs.readFileSync(path.join(source,file),'utf8').replaceAll('__DEMO_VERSION__',version));
  else if(file==='index.html'){
   const document=fs.readFileSync(path.join(source,file),'utf8').replace('<head>','<head><meta name="dental-build" content="'+version+'">').replace(/((?:src|href)="\.\/[^"?]+\.(?:js|css))"/g,'$1?v='+version+'"');
   fs.writeFileSync(out,document);
  } else fs.copyFileSync(path.join(source,file),out);
 }
}
let html=fs.readFileSync(path.join(source,'index.html'),'utf8').replace('<base href="/demo/">','');
html=html.replace(/<link\b[^>]*rel=["']manifest["'][^>]*>/gi,'');
let css=fs.readFileSync(path.join(source,'app.css'),'utf8').replace(/<\/style/gi,'<'+String.fromCharCode(92)+'/style');
if(files.includes('legacy-hero.jpg')){const photo='data:image/jpeg;base64,'+fs.readFileSync(path.join(source,'legacy-hero.jpg')).toString('base64');css=':root{--dx-legacy-photo:url("'+photo+'")}'+css.replace(/url\(\s*["']?(?:\.\/)?legacy-hero\.jpg["']?\s*\)/g,'var(--dx-legacy-photo)');html=html.replace(/(?:\.\/)?legacy-hero\.jpg/g,photo);}
html=html.replace(/<link\b[^>]*href=["']\.\/app\.css["'][^>]*>/i,()=>'<style>'+css+'</style>');
for(const file of extraStyles){
 const style=fs.readFileSync(path.join(source,file),'utf8').replace(/<\/style/gi,'<'+String.fromCharCode(92)+'/style');
 const escaped=file.replaceAll('.','\\.');
 html=html.replace(new RegExp('<link\\b[^>]*href=["\\\']\\./'+escaped+'["\\\'][^>]*>','i'),()=>'<style>'+style+'</style>');
}
for(const file of scripts){
 const js=fs.readFileSync(path.join(source,file),'utf8').replace(/<\/script/gi,'<'+String.fromCharCode(92)+'/script');
 const escaped=file.replaceAll('.','\\.');
 html=html.replace(new RegExp('<script[^>]*src=["\\\']\\./'+escaped+'["\\\'][^>]*>\\s*</script>','i'),()=>'<script>'+js+'</script>');
}
html=html.replaceAll('./carevigate-logo.webp','data:image/webp;base64,'+fs.readFileSync(path.join(source,'carevigate-logo.webp')).toString('base64'));
html=html.replaceAll('./emqadam-logo.svg','data:image/svg+xml;base64,'+fs.readFileSync(path.join(source,'emqadam-logo.svg')).toString('base64'));
html=html.replaceAll('./brand-logo-transparent.png','data:image/png;base64,'+fs.readFileSync(path.join(source,'brand-logo-transparent.png')).toString('base64'));
html=html.replaceAll('./brand-logo.png','data:image/png;base64,'+fs.readFileSync(path.join(source,'brand-logo.png')).toString('base64'));
html=html.replace('<head>','<head><script>window.DENTALX_DEMO_SINGLE_FILE=true;</script>');
if(/<(?:script|link)\b[^>]*(?:src|href)=["'](?:\.\/)?(?:app\.(?:css|js)|(?:profile|navigation|legal|journey)\.css|(?:navigation|legal|legal-config|journey)\.js|(?:directory|billing)\.(?:css|js)|avatar\.js|store\.js|pwa\.js)["']/i.test(html))throw new Error('Unbundled demo dependency');
const delivery=path.resolve(process.env.DELIVERY_DIR||path.join(root,'artifacts/delivery'));
fs.mkdirSync(delivery,{recursive:true});
fs.writeFileSync(path.join(delivery,'Dental-X-Demo.html'),html);
fs.writeFileSync(path.join(delivery,'Dental-X-Demo-code.txt'),html);
const drop=path.join(delivery,'Dental-X-Demo');fs.mkdirSync(drop,{recursive:true});fs.writeFileSync(path.join(drop,'index.html'),html);
const downloads=path.join(root,'client/public/downloads');fs.mkdirSync(downloads,{recursive:true});fs.writeFileSync(path.join(downloads,'Dental-X-Demo.html'),html);fs.writeFileSync(path.join(downloads,'EmQadam.html'),html);
for(const file of ['Dental-X-AI-presentation.pdf','Dental-X-AI-presentation.pptx']){
 const source=path.join(root,'docs/presentation',file);if(fs.existsSync(source))fs.copyFileSync(source,path.join(downloads,file));
}
const analysis=path.join(root,'docs/PROJECT-ANALYSIS-RU.md');if(fs.existsSync(analysis))fs.copyFileSync(analysis,path.join(downloads,'Dental-X-AI-analysis.md'));
const guide=path.join(root,'mobile-store/README-RU.md');if(fs.existsSync(guide)){const text=fs.readFileSync(guide,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-store-guide.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — мобильный выпуск</title><style>body{max-width:820px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#f5f6f8;color:#18212f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style><a href="/demo/">← Dental X AI</a><pre>'+text+'</pre></html>');}
const mobileArchive=path.join(root,'mobile-store/Dental-X-AI-mobile-source.zip');if(fs.existsSync(mobileArchive))fs.copyFileSync(mobileArchive,path.join(downloads,'Dental-X-AI-mobile-source.zip'));
const research=path.join(root,'docs/PATIENT-RESEARCH-2026-11-10.md');if(fs.existsSync(research)){const text=fs.readFileSync(research,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-patient-research.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — анализ отзывов</title><style>body{max-width:860px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#f5f6f8;color:#18212f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}nav{display:flex;gap:16px;flex-wrap:wrap}</style><a href="/demo/">← Dental X AI</a><h1>Что улучшить для пациента</h1><nav><a href="https://www.trustpilot.com/review/www.zocdoc.com" rel="noopener noreferrer" target="_blank">Отзывы Zocdoc</a><a href="https://www.trustpilot.com/review/www.doctolib.fr" rel="noopener noreferrer" target="_blank">Отзывы Doctolib</a><a href="https://www.trustpilot.com/review/www.opencare.com" rel="noopener noreferrer" target="_blank">Отзывы OpenCare</a></nav><pre>'+text+'</pre></html>');}
fs.writeFileSync(path.join(delivery,'EmQadam.html'),html);
console.log(JSON.stringify({demoVersion:version,singleHtmlBytes:Buffer.byteLength(html),nativeWebStaged:destinations.length>1}));

const careGuide=path.join(root,'docs/PATIENT-CARE-RU.md');if(fs.existsSync(careGuide)){const escaped=fs.readFileSync(careGuide,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-care-guide.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — семья и забота о визите</title><style>body{max-width:850px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#f5f6f8;color:#18212f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style><a href="/demo/">← Dental X AI</a><pre>'+escaped+'</pre></html>');}

const clinicalGuide=path.join(root,'docs/CLINICAL-WORKFLOW-RU.md');if(fs.existsSync(clinicalGuide)){const escaped=fs.readFileSync(clinicalGuide,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-clinical-guide.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — врач и уведомления</title><style>body{max-width:850px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#f5f6f8;color:#18212f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style><a href="/demo/">← Dental X AI</a><pre>'+escaped+'</pre></html>');}

const auditReport=path.join(root,'docs/AUDIT-2026-11-11-RU.md');
if(fs.existsSync(auditReport)){
 const escapeAudit=x=>x.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');let body='',table=false,firstRow=true;
 for(const line of fs.readFileSync(auditReport,'utf8').split('\n')){
  if(line.startsWith('|')){if(/^\|[\s|:-]+$/.test(line))continue;if(!table){body+='<div class="table-wrap"><table>';table=true;firstRow=true;}const tag=firstRow?'th':'td';body+='<tr>'+line.slice(1,-1).split('|').map(x=>'<'+tag+'>'+escapeAudit(x.trim())+'</'+tag+'>').join('')+'</tr>';firstRow=false;continue;}
  if(table){body+='</table></div>';table=false;}
  const heading=line.match(/^(#{1,3}) (.*)$/);if(heading)body+='<h'+heading[1].length+'>'+escapeAudit(heading[2])+'</h'+heading[1].length+'>';else if(line.trim())body+='<p>'+escapeAudit(line)+'</p>';
 }if(table)body+='</table></div>';
 fs.writeFileSync(path.join(downloads,'Dental-X-AI-audit.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — аудит функций и защиты</title><style>body{max-width:1000px;margin:auto;padding:24px;font:16px/1.75 system-ui;background:#f5f6f8;color:#18212f}h1{font-size:clamp(26px,5vw,38px);line-height:1.25}h2{margin-top:36px}a{color:#2267b8}p{overflow-wrap:anywhere}.table-wrap{overflow-x:auto;border:1px solid #d5dce5;border-radius:12px}table{border-collapse:collapse;min-width:640px;width:100%;background:white}td,th{padding:12px;text-align:left;vertical-align:top;border-bottom:1px solid #d5dce5}th{background:#e9eef5}@media print{body{padding:0;background:white;font-size:11pt}.table-wrap{overflow:visible}table{min-width:0}h2{break-after:avoid}tr{break-inside:avoid}}</style><a href="/demo/">← Dental X AI</a>'+body+'</html>');
}

const connectionGuide=path.join(root,'docs/NOTIFICATIONS-HOSTING-RU.md');if(fs.existsSync(connectionGuide)){const text=fs.readFileSync(connectionGuide,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-notifications-hosting.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — напоминания и тарифы</title><style>body{max-width:950px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#f5f6f8;color:#18212f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}nav{display:flex;gap:18px;flex-wrap:wrap}</style><a href="/demo/">← Dental X AI</a><h1>Напоминания без домена и подключение сервисов</h1><nav><a href="https://render.com/docs/free">Render Free</a><a href="https://aiven.io/free-mysql-database">Aiven MySQL</a><a href="https://docs.railway.com/reference/pricing/free-trial">Railway Trial</a></nav><pre>'+text+'</pre></html>');}

const ownDetectorReport=path.join(root,'docs/DENTAL-GRID-TRAINING-2026-11-14-RU.md');if(fs.existsSync(ownDetectorReport)){const text=fs.readFileSync(ownDetectorReport,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-own-detector.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — собственный исследовательский детектор</title><style>body{max-width:920px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#10151d;color:#eef2f7}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}a{color:#7dbaff}</style><a href="/demo/">← Dental X AI</a><pre>'+text+'</pre></html>');}

const modelReviewReport=path.join(root,'docs/MODEL-REVIEW-2026-11-14-RU.md');if(fs.existsSync(modelReviewReport)){const text=fs.readFileSync(modelReviewReport,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-model-review.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — проверка моделей и лицензий</title><style>body{max-width:1000px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#10151d;color:#eef2f7}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}a{color:#7dbaff}</style><a href="/demo/">← Dental X AI</a><pre>'+text+'</pre></html>');}
const expansionReport=path.join(root,'docs/DATASET-EXPANSION-2026-11-14-RU.md');if(fs.existsSync(expansionReport)){const text=fs.readFileSync(expansionReport,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-detector-expansion.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — дополнительное обучение и проверка</title><style>body{max-width:1000px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#10151d;color:#eef2f7}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}a{color:#7dbaff}</style><nav><a href="/demo/">← Dental X AI</a> · <a href="https://doi.org/10.17632/2w8ppb94s4.1">PanoraDent</a> · <a href="https://doi.org/10.17632/rtt726b26d.3">DentalOPG</a> · <a href="https://zenodo.org/records/15487430">Набор имплантов: ограничения</a></nav><pre>'+text+'</pre></html>');}
const implantReport=path.join(root,'docs/IMPLANT-TRAINING-2026-11-14-RU.md');if(fs.existsSync(implantReport)){const text=fs.readFileSync(implantReport,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));fs.writeFileSync(path.join(downloads,'Dental-X-AI-implant-training.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dental X AI — импланты и реставрации</title><style>body{max-width:1000px;margin:auto;padding:24px;font:16px/1.7 system-ui;background:#10151d;color:#eef2f7}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}a{color:#7dbaff}</style><nav><a href="/demo/">← Dental X AI</a> · <a href="https://doi.org/10.17632/2w8ppb94s4.1">PanoraDent</a> · <a href="https://doi.org/10.17632/rtt726b26d.3">DentalOPG</a> · <a href="https://doi.org/10.6084/m9.figshare.32846093.v1">Başkent · импланты и реставрации</a></nav><pre>'+text+'</pre></html>');}

// Latest training evidence is separate from the active model's historical card.
const xrayReview=path.join(root,'docs/XRAY-TRAINING-AND-RELEASE-2026-11-30-RU.md');
if(fs.existsSync(xrayReview)){
 const text=fs.readFileSync(xrayReview,'utf8').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 fs.writeFileSync(path.join(downloads,'Carevigate-xray-review.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Carevigate — обучение рентген-модели</title><style>body{max-width:940px;margin:auto;padding:24px;font:16px/1.65 system-ui;background:#f4f7fc;color:#18324f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}a{color:#165fbe}</style><a href="/demo/">Carevigate</a><pre>'+text+'</pre></html>');
}

// Keep historical download URLs while presenting the current product name in generated guides.
for(const name of fs.readdirSync(downloads)){
 if(!name.endsWith('.html'))continue;const file=path.join(downloads,name);
 const content=fs.readFileSync(file,'utf8');const branded=content.replaceAll('DENTAL X AI','CAREVIGATE').replaceAll('Dental X AI','Carevigate').replaceAll('Dental-X AI','Carevigate');
 if(branded!==content)fs.writeFileSync(file,branded);
}
