const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve('client/public/demo'),newIndex=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const version=newIndex.match(/name="dental-build" content="([^"]+)"/)[1],old='previous-build';let current=old;
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');if(url.pathname.startsWith('/api/')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({user:null}));return;}
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.includes('..')){res.writeHead(404).end();return;}
  const file=path.join(root,name);if(!fs.existsSync(file)){res.writeHead(404).end();return;}
  const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json'};res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');
  const data=fs.readFileSync(file);res.end(['index.html','sw.js'].includes(name)?data.toString().replaceAll(version,current):data);
 });
 await new Promise(r=>server.listen(4180,'127.0.0.1',r));
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const context=await b.newContext(),p=await context.newPage();
 try{
  await p.goto('http://127.0.0.1:4180/');await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.reload();await p.evaluate(()=>window.DentalDemo.navigate('services'));await p.locator('[data-symptom-diary]').click();await p.locator('#symptom-diary-dialog [name=note]').fill('Несохранённая заметка');
  current=version;await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});
  await p.locator('.app-update-notice').waitFor();assert.equal(await p.locator('#symptom-diary-dialog [name=note]').inputValue(),'Несохранённая заметка');
  await p.locator('#symptom-diary-dialog [data-diary-close]').click();await p.locator('.app-update-notice button').click();await p.waitForLoadState('load');
  await p.waitForFunction(v=>document.querySelector('meta[name=dental-build]')?.content===v,version);
  const refs=await p.locator('script[src],link[rel=stylesheet]').evaluateAll(es=>es.map(e=>e.src||e.href));assert.ok(refs.every(s=>new URL(s).searchParams.get('v')===version));
  const caches=await p.evaluate(()=>window.caches.keys());assert.ok(caches.includes('dental-x-demo-'+version));assert.ok(!caches.includes('dental-x-demo-'+old));
  await context.setOffline(true);await p.reload();await p.locator('[data-symptom-diary]').waitFor();assert.equal(await p.locator('meta[name=dental-build]').getAttribute('content'),version);
  console.log(JSON.stringify({passed:true,upgrade_from_previous_cache:true,versioned_dependencies:true,no_forced_reload_or_draft_loss:true,offline:true}));
 }finally{await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});
