const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox'],...(process.env.AUDIT_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 const base=process.env.AUDIT_BASE||'http://127.0.0.1:4179';
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 let mutations=0;
 await context.route('**/api/**',route=>{
  const url=new URL(route.request().url());if(route.request().method()!=='GET')mutations++;
  let result={};
  if(url.pathname==='/api/auth/me')result={user:{id:'deep-link-fixture',profile:{name:'Тест',role:'patient',language:'ru'}}};
  if(url.pathname==='/api/family-schedule')result={month:url.searchParams.get('month'),members:[],appointments:[],truncated:false};
  return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const section of ['family','life','profile','services','plan']){
  await page.goto(base+'/demo/'+section,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(s=>window.DentalAccount?.current()?.profile&&window.DentalDemo?.getState().route===s,section);
  assert.ok(page.url().endsWith('/demo/#'+section));
  assert.equal(await page.getByRole('heading',{name:'404',exact:true}).count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 assert.equal(mutations,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,pathRedirect:true,hashHonoredAfterLogin:true,sections:5,noMutations:true,noBrowserErrors:true}));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
