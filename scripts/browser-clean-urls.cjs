const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const {spawn}=require('node:child_process');const assert=require('node:assert/strict');
(async()=>{
 const child=spawn('node',['dist/index.js'],{cwd:process.cwd(),env:{...process.env,NODE_ENV:'production',PORT:'4187',DATABASE_URL:'',APP_PUBLIC_ORIGIN:'https://carevigate.com',TELEGRAM_NOTIFICATION_BOT_TOKEN:'',RESEND_API_KEY:'',RESEND_FROM:''},stdio:'ignore'});
 let browser;
 try {
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:4187/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,150));}
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1440,height:960}}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:4187/demo/');assert.equal(new URL(p.url()).pathname,'/');await p.locator('.app-header').waitFor();
  assert.equal(await p.evaluate(()=>CarevigatePages.href('profile')),'/profile');assert.equal(await p.evaluate(()=>CarevigatePages.href('home')),'/');
  await p.goto('http://127.0.0.1:4187/profile');assert.equal(await p.evaluate(()=>CarevigatePages.read().route),'profile');
  await p.reload();assert.equal(new URL(p.url()).pathname,'/profile');
  await p.goto('http://127.0.0.1:4187/demo/visits');assert.equal(new URL(p.url()).pathname,'/visits');assert.equal(await p.evaluate(()=>CarevigatePages.read().route),'visits');
  const sw=await p.evaluate(async()=>{const r=await Promise.race([navigator.serviceWorker.ready,new Promise((_,j)=>setTimeout(()=>j(Error('worker timeout')),20000))]);return {scope:r.scope,active:r.active?.scriptURL};});assert(sw.scope.endsWith(':4187/'));assert(sw.active.endsWith('/sw.js'));
  const manifest=await (await p.request.get('http://127.0.0.1:4187/demo/manifest.webmanifest')).json();assert.equal(manifest.scope,'/');assert.equal(manifest.start_url,'/');
  await p.goto('http://127.0.0.1:4187/profile');await ctx.setOffline(true);await p.reload();await p.locator('.app-header').waitFor();assert.equal(await p.evaluate(()=>CarevigatePages.read().route),'profile');await ctx.setOffline(false);
  await p.setViewportSize({width:390,height:844});await p.goto('http://127.0.0.1:4187/');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);
  console.log('PASS clean URLs: legacy redirects, root/profile/visits, reload, root PWA scope, offline fallback, mobile.');
 } finally {await browser?.close();child.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exit(1)});
