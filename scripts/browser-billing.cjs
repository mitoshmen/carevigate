const nav=require('./browser-navigation.cjs');
const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..'),KEY='dentalx_demo_v1';
const base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
const singleHtml=process.env.DEMO_SINGLE_HTML?fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8'):null;
const sentinel='TEST-HOLDER-48179';
const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const pause=page=>page.waitForTimeout(850);

async function capture(page,file){
 await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
 await page.waitForFunction(()=>scrollY===0);
 await page.waitForTimeout(350);
 await page.screenshot({path:path.join(root,'artifacts',file),fullPage:true});
}

async function privateState(page){
 const snapshot=await page.evaluate(key=>({raw:localStorage.getItem(key),state:window.DentalDemo.getState()}),KEY);
 for(const text of [snapshot.raw||'',JSON.stringify(snapshot.state)]){
  assert.ok(!text.includes('4242424242424242')&&!text.includes('4242 4242 4242 4242'),'a card number must never enter persisted/public app state');
  assert.ok(!text.includes(sentinel),'cardholder text must never enter persisted/public app state');
  assert.ok(!text.includes('12/30'),'expiry must never enter persisted/public app state');
 }
 const billing=snapshot.state.billing;
 assert.deepEqual(Object.keys(billing).sort(),['doctor','patient']);
 for(const record of Object.values(billing))assert.deepEqual(Object.keys(record),['plan'],'only a plan may be stored in demo billing');
 return snapshot.state;
}

async function fillTest(page){
 await page.locator('#billing-use-test-card').click();
 await page.locator('#billing-name').fill(sentinel);
 await page.locator('#billing-consent').check();
}

async function overflow(page,label){
 for(const width of [320,360,390,768,1440,1920]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${label}: horizontal overflow at ${width}px`);
 }
}

(async()=>{
 fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],external=[];
 async function fresh({width=1440,reducedMotion='no-preference',init}={}){
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme:'dark',reducedMotion,serviceWorkers:'block'});
  if(init)await context.addInitScript(init);
  if(singleHtml)await context.route('**/*',route=>route.request().url()===base?route.fulfill({status:200,contentType:'text/html',body:singleHtml}):route.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(base).origin)external.push(r.url());});
  await page.goto(base,{waitUntil:'networkidle'});
  if(singleHtml)assert.equal(await page.locator('script[src],link[rel="stylesheet"]').count(),0,'single HTML must bundle billing assets');
  await page.evaluate(()=>{
   window.__billingActivations=[];
   const original=window.DentalDemoBilling;
   window.DentalDemoBilling={...original,bind(options){
    return original.bind({...options,onActivate:async payload=>{
     window.__billingActivations.push(JSON.parse(JSON.stringify(payload)));
     return options.onActivate(payload);
    }});
   }};
  });
  return page;
 }
 try{
  const page=await fresh();
  await page.locator('#create-demo-account').click();
  assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),null);
  assert.match(await page.locator('#billing-demo').innerText(),/демо|демонстрац/i);
  await overflow(page,'plans');await page.setViewportSize({width:1440,height:1000});
  await capture(page,'billing-plans-desktop.png');
  await page.locator('[data-billing-plan="patient"]').click();
  assert.equal(await page.locator('#billing-card-form').count(),0,'free patients should not see card entry');
  await page.locator('#billing-free-continue').click();
  await page.locator('.billing-receipt').waitFor();
  assert.equal((await privateState(page)).billing.patient.plan,'patient');
  assert.equal(await page.evaluate(()=>window.DentalDemo.getState().profile),null,'registration finishes at explicit receipt Continue');
  await page.locator('#billing-continue').click();
  assert.equal((await read(page)).profile,'patient');
  await page.locator('#logout').click();await page.locator('#create-demo-account').click();
  await page.locator('[data-billing-plan="doctor"]').click();
  await page.locator('#billing-card-form').waitFor();
  assert.equal(await page.locator('#billing-consent').isChecked(),false);
  assert.equal(await page.locator('#billing-submit').isDisabled(),true);
  await page.locator('#billing-number').fill('5555555555554444');
  await page.locator('#billing-name').fill(sentinel);
  await page.locator('#billing-expiry').fill('12/30');await page.locator('#billing-cvc').fill('123');
  await page.locator('#billing-consent').check();
  assert.equal(await page.locator('#billing-submit').isDisabled(),true,'non-allowlisted cards must not be accepted by a demo');
  assert.equal((await privateState(page)).billing.doctor.plan,null);
  await fillTest(page);
  await page.locator('#billing-cvc').focus();
  assert.equal(await page.locator('#billing-flip').getAttribute('aria-pressed'),'true');
  await page.locator('#billing-flip').click();
  assert.equal(await page.locator('#billing-flip').getAttribute('aria-pressed'),'false');
  await page.locator('#billing-expiry').fill('00/00');assert.equal(await page.locator('#billing-submit').isDisabled(),true);
  await page.locator('#billing-expiry').fill('12/30');await page.locator('#billing-cvc').fill('999');assert.equal(await page.locator('#billing-submit').isDisabled(),true);
  await fillTest(page);await privateState(page);
  await overflow(page,'checkout');await page.setViewportSize({width:1440,height:1000});
  await capture(page,'billing-card-desktop.png');
  await page.locator('#billing-outcome').selectOption('decline');await page.locator('#billing-submit').click();
  await pause(page);assert.equal(await page.locator('.billing-receipt').count(),0);assert.equal((await read(page)).billing.doctor.plan,null);
  await page.locator('#billing-outcome').selectOption('success');
  await fillTest(page);
  await page.locator('#billing-submit').evaluate(button=>{button.click();button.click();});
  await page.locator('.billing-receipt').waitFor();
  assert.equal((await privateState(page)).billing.doctor.plan,'doctor');
  const callbacks=await page.evaluate(()=>window.__billingActivations);
  assert.deepEqual(callbacks,[{plan:'patient'},{plan:'doctor'}],'decline/double-submit must not create extra activations or leak form fields');
  assert.match(await page.locator('.billing-receipt').innerText(),/0\s*₸/);
  await overflow(page,'receipt');await page.locator('#billing-continue').click();assert.equal((await read(page)).profile,'doctor');
  await page.locator('#logout').click();await page.locator('#profile-patient').click();await nav(page,'settings');
  const pendingExport=page.waitForEvent('download');await page.locator('#export-data').click();
  const exportedDownload=await pendingExport;const exported=JSON.parse(fs.readFileSync(await exportedDownload.path(),'utf8'));
  assert.equal(exported.billing.doctor.plan,null,'patient export must exclude the doctor demo plan');
  assert.equal((await read(page)).billing.doctor.plan,'doctor','export must not mutate the saved doctor plan');
  assert.ok(!JSON.stringify(exported).includes(sentinel));
  await page.locator('#logout').click();await page.locator('#profile-doctor').click();
  await nav(page,'billing');await page.locator('[data-billing-plan="clinic"]').click();
  await fillTest(page);await page.locator('#billing-submit').click();await page.locator('#billing-cancel-processing').click();await pause(page);
  assert.equal((await privateState(page)).billing.doctor.plan,'doctor');
  await fillTest(page);await page.locator('#billing-submit').click();await nav(page,'profile');await pause(page);
  assert.equal((await privateState(page)).billing.doctor.plan,'doctor','leaving checkout must invalidate delayed success');
  await nav(page,'billing');await page.locator('[data-billing-plan="clinic"]').click();await fillTest(page);
  await page.locator('#billing-submit').click();await page.locator('#logout').click();await pause(page);
  assert.equal((await privateState(page)).profile,null);assert.equal((await read(page)).billing.doctor.plan,'doctor');
  await page.locator('#profile-doctor').click();await nav(page,'billing');await page.locator('[data-billing-plan="clinic"]').click();await fillTest(page);
  await page.locator('#billing-submit').click();await nav(page,'settings');await page.locator('#delete-demo').click();await page.locator('#confirm-accept').click();
  await page.locator('#profile-doctor').waitFor();await pause(page);assert.equal(await page.evaluate(key=>localStorage.getItem(key),KEY),null);
  // Locale/theme re-renders clear all transient card fields and retain the chosen demo plan.
  const mobile=await fresh({width:390});await mobile.locator('#create-demo-account').click();
  for(const lang of ['ru','en','kk']){
   await mobile.locator('#language').selectOption(lang);await overflow(mobile,'plans '+lang);
   await mobile.locator('[data-billing-plan="clinic"]').click();
   await fillTest(mobile);await mobile.locator('#theme-toggle').click();
   assert.equal(await mobile.locator('#billing-number').inputValue(),'','theme changes should discard transient card entry');
   await overflow(mobile,'checkout '+lang);await fillTest(mobile);
   await mobile.locator('#billing-submit').click();await mobile.locator('.billing-receipt').waitFor();await overflow(mobile,'receipt '+lang);
   await mobile.locator('#billing-reset-demo').click();
  }
  await mobile.locator('#language').selectOption('ru');
  await mobile.setViewportSize({width:390,height:844});
  await mobile.locator('[data-billing-plan="clinic"]').click();await fillTest(mobile);
  await capture(mobile,'billing-mobile.png');
  const reduced=await fresh({width:390,reducedMotion:'reduce'});await reduced.locator('#create-demo-account').click();await reduced.locator('[data-billing-plan="doctor"]').click();
  assert.equal(await reduced.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),true);
  await fillTest(reduced);await reduced.locator('#billing-cvc').focus();
  const transitions=await reduced.locator('#billing-animated-card').evaluate(el=>getComputedStyle(el).transitionDuration);
  assert.ok(transitions.split(',').every(s=>parseFloat(s)<=0.01),'reduced motion must disable card movement');
  const memory=await fresh({init:()=>{
   Storage.prototype.getItem=()=>{throw new Error('Storage blocked')};
   Storage.prototype.setItem=()=>{throw new Error('Storage blocked')};
   Storage.prototype.removeItem=()=>{throw new Error('Storage blocked')};
  }});
  await memory.locator('#create-demo-account').click();await memory.locator('[data-billing-plan="patient"]').click();await memory.locator('#billing-free-continue').click();
  await memory.locator('.billing-receipt').waitFor();assert.match(await memory.locator('.billing-receipt').innerText(),/памят|вкладк/);
  assert.equal(await memory.evaluate(()=>window.DentalDemo.getState().billing.patient.plan),'patient');
  const stale=await fresh();await stale.locator('#profile-doctor').click();await nav(stale,'billing');await stale.locator('[data-billing-plan="clinic"]').click();await fillTest(stale);
  await stale.evaluate(key=>window.dispatchEvent(new StorageEvent('storage',{key,newValue:null})),KEY);
  for(const id of ['billing-number','billing-name','billing-expiry','billing-cvc']){
   const field=stale.locator('#'+id);
   if(await field.count())assert.equal(await field.inputValue(),'','storage changes must clear transient card values');
  }
  assert.equal((await privateState(stale)).billing.doctor.plan,null);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS billing demo: free signup without card, allowlisted test checkout, consent/errors/decline/retry/double-submit, zero charge receipt, exact metadata/patient export only, cancel/navigation/logout/delete/storage-change guards, memory-only disclosure, RU/EN/KK, themes, reduced motion, 320–1920px, no JS errors or external traffic');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
