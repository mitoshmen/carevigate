const nav=require('./browser-navigation.cjs');
const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..'),KEY='dentalx_demo_v1';
const base=process.env.DEMO_URL||'http://127.0.0.1:4175/';
// The managed browser blocks file:// navigation; exercise the identical single
// HTML through a local routed URL, with no server or subresource access.
const singleHtml=process.env.DEMO_SINGLE_HTML?fs.readFileSync(process.env.DEMO_SINGLE_HTML,'utf8'):null;
const digest=value=>crypto.createHash('sha256').update(value||'').digest('hex');
const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const preview=page=>page.locator('[data-profile-preview] img');

async function ready(page){
 await page.waitForFunction(()=>document.querySelector('#profile-form')?.getAttribute('aria-busy')==='false'&&!document.querySelector('#profile-save').disabled);
}
async function upload(page,buffer,name='portrait.png',mimeType='image/png'){
 await page.locator('#profile-photo').setInputFiles({name,mimeType,buffer});
 await ready(page);
}
async function assertPhoto(page,role,expected){
 const state=await read(page);
 assert.equal(digest(state.userProfiles[role].photo),digest(expected),'stored photo must match the expected role snapshot');
}
async function previewMatches(page,expected){
 const images=await preview(page).evaluateAll(nodes=>nodes.map(img=>img.getAttribute('src')));
 assert.equal(images.length,expected?2:0,'identity and editor previews should agree');
 for(const image of images)assert.equal(digest(image),digest(expected),'draft preview must match expected photo');
}
async function delayProcessor(page){
 await page.evaluate(()=>{
  window.__avatarOriginal=window.DentalDemoAvatar;
  window.__finishAvatar=null;
  window.DentalDemoAvatar={...window.__avatarOriginal,process:file=>new Promise((resolve,reject)=>{
   window.__finishAvatar=()=>window.__avatarOriginal.process(file).then(resolve,reject);
  })};
 });
}
async function finishProcessor(page){
 await page.evaluate(async()=>{
  if(typeof window.__finishAvatar!=='function')throw new Error('Deferred photo was not started');
  await window.__finishAvatar();
  window.DentalDemoAvatar=window.__avatarOriginal;
  delete window.__finishAvatar;delete window.__avatarOriginal;
  await new Promise(resolve=>requestAnimationFrame(resolve));
 });
}

(async()=>{
 fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],external=[];
 try{
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},colorScheme:'dark',serviceWorkers:'block',timezoneId:'Asia/Qyzylorda'});
   if(singleHtml)await context.route('**/*',route=>route.request().url()===base?route.fulfill({status:200,contentType:'text/html',body:singleHtml}):route.abort());
   const page=await context.newPage();
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>{
    if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==new URL(base).origin)external.push(request.url());
   });
   await page.goto(base,{waitUntil:'networkidle'});
   if(singleHtml)assert.equal(await page.locator('script[src],link[rel="stylesheet"]').count(),0,'the delivered HTML must include every script and stylesheet');
   await page.locator('#profile-patient').click();await nav(page,'profile');
   await page.locator('#profile-name').fill('Avatar patient');

   // Exercise real select events, the visible translated heading and actual panel colours.
   const colours={},headings={ru:/Место для ваших привычек/,en:/A space for your preferences/,kk:/Өз әдеттеріңізге арналған орын/};
   for(const [lang,theme]of [['ru','dark'],['en','light'],['kk','dark'],['ru','light'],['en','dark'],['kk','light']]){
    await page.locator('#profile-language').selectOption(lang);await page.locator('#profile-theme').selectOption(theme);await page.locator('#profile-save').click();
    await page.reload({waitUntil:'networkidle'});
    const saved=await read(page);
    assert.equal(saved.lang,lang);assert.equal(saved.theme,theme);
    assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    assert.equal(await page.locator('#language').inputValue(),lang);assert.equal(await page.locator('#profile-theme').inputValue(),theme);
    assert.match(await page.locator('h1').innerText(),headings[lang]);
    const colour=await page.locator('.profile-editor').evaluate(element=>getComputedStyle(element).backgroundColor);
    if(colours[theme])assert.equal(colour,colours[theme]);else colours[theme]=colour;
   }
   assert.notEqual(colours.dark,colours.light,'the saved appearance must change rendered colours');
   // Autofill and some select implementations update value without a change event.
   await page.evaluate(()=>{document.querySelector('#profile-language').value='en';document.querySelector('#profile-theme').value='dark';});
   await page.locator('#profile-save').click();await page.reload({waitUntil:'networkidle'});
   assert.equal((await read(page)).lang,'en');assert.equal((await read(page)).theme,'dark');
   assert.match(await page.locator('h1').innerText(),headings.en);
   assert.equal(await page.locator('.profile-editor').evaluate(element=>getComputedStyle(element).backgroundColor),colours.dark);

   const fixtures=await page.evaluate(()=>['#147ef5','#219967'].map(colour=>{
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
    const context=canvas.getContext('2d');context.fillStyle=colour;context.fillRect(0,0,640,480);context.fillStyle='#ffc875';context.fillRect(240,100,160,280);
    return canvas.toDataURL('image/png').split(',')[1];
   }));
   const patientPng=Buffer.from(fixtures[0],'base64'),doctorPng=Buffer.from(fixtures[1],'base64');
   await page.locator('[data-avatar="amber"]').click();await page.locator('#profile-save').click();
   await upload(page,patientPng);
   assert.equal(await preview(page).count(),2);await assertPhoto(page,'patient','');
   assert.equal(await page.locator('#profile-open img').count(),0,'draft photo must not enter the saved header');
   await page.locator('#profile-name').fill('Unsaved photo draft');
   await page.locator('#language').selectOption('ru');await page.locator('#theme-toggle').click();
   assert.equal(await page.locator('#profile-name').inputValue(),'Unsaved photo draft');assert.equal(await preview(page).count(),2);
   assert.equal((await read(page)).userProfiles.patient.name,'Avatar patient');await assertPhoto(page,'patient','');
   await page.locator('#profile-cancel').click();await previewMatches(page,'');
   assert.equal(await page.locator('#profile-name').inputValue(),'Avatar patient');

   await upload(page,patientPng);await page.locator('#profile-save').click();
   const patientPhoto=(await read(page)).userProfiles.patient.photo;
   assert.ok(patientPhoto.startsWith('data:image/jpeg;base64,/9j/'),'saved photo must be a re-encoded JPEG');
   assert.ok(patientPhoto.length<=120000);assert.equal((await read(page)).userProfiles.patient.avatar,'amber');
   const dimensions=await page.evaluate(async photo=>{const image=new Image();image.src=photo;await image.decode();return[image.naturalWidth,image.naturalHeight];},patientPhoto);
   assert.deepEqual(dimensions,[256,256]);
   await page.reload({waitUntil:'networkidle'});await previewMatches(page,patientPhoto);
   assert.equal(await page.locator('#profile-open img').count(),1);
   await page.locator('#profile-remove-photo').click();await previewMatches(page,'');await assertPhoto(page,'patient',patientPhoto);
   await page.locator('#profile-cancel').click();await previewMatches(page,patientPhoto);
   await page.locator('#profile-remove-photo').click();await page.locator('#profile-save').click();
   await assertPhoto(page,'patient','');assert.equal(await page.locator('#profile-open img').count(),0);
   assert.equal(await page.locator('#profile-open .user-avatar').getAttribute('data-color'),'amber');
   await upload(page,patientPng);await page.locator('#profile-save').click();

   // Failed replacements leave both the saved photo and visible draft intact.
   const corruptedPng=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
   const disguisedGif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
   for(const [buffer,name,mime]of [[corruptedPng,'broken.png','image/png'],[Buffer.alloc(8*1024*1024+1),'too-large.jpg','image/jpeg'],[disguisedGif,'fake.jpg','image/jpeg']]){
    await upload(page,buffer,name,mime);
    assert.ok(await page.locator('#profile-photo-status').evaluate(element=>element.classList.contains('error-text')),'invalid input must show a visible error');
    assert.ok((await page.locator('#profile-photo-status').innerText()).trim());
    await assertPhoto(page,'patient',patientPhoto);await previewMatches(page,patientPhoto);
   }

   // Each local role has its own saved photo and avatar colour.
   await page.locator('#logout').click();await page.locator('#profile-doctor').click();await nav(page,'profile');
   await previewMatches(page,'');await page.locator('#profile-name').fill('Avatar clinician');
   await upload(page,doctorPng);await page.locator('[data-avatar="mint"]').click();await page.locator('#profile-save').click();
   const doctorPhoto=(await read(page)).userProfiles.doctor.photo;
   assert.notEqual(digest(doctorPhoto),digest(patientPhoto));await assertPhoto(page,'patient',patientPhoto);
   await page.locator('#logout').click();await page.locator('#profile-patient').click();await nav(page,'profile');
   await previewMatches(page,patientPhoto);await assertPhoto(page,'doctor',doctorPhoto);
   assert.equal((await read(page)).userProfiles.patient.avatar,'amber');
   for(const viewport of [320,390,768,1440]){
    await page.setViewportSize({width:viewport,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`photo profile overflow at ${viewport}px`);
   }
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('#toast')).opacity==='0');
   await page.screenshot({path:path.join(root,`artifacts/profile-photo-${width===390?'mobile':'desktop'}.png`),fullPage:true});

   // A deferred conversion must never reappear after Cancel, logout, deletion or reset.
   await delayProcessor(page);await page.locator('#profile-photo').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:doctorPng});
   assert.equal(await page.locator('#profile-save').isDisabled(),true);assert.equal(await page.locator('#profile-form').getAttribute('aria-busy'),'true');
   await page.locator('#profile-form').evaluate(form=>form.requestSubmit());await assertPhoto(page,'patient',patientPhoto);
   await page.locator('#profile-cancel').click();await finishProcessor(page);await ready(page);await previewMatches(page,patientPhoto);await assertPhoto(page,'patient',patientPhoto);

   await delayProcessor(page);await page.locator('#profile-photo').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:doctorPng});
   await page.locator('#logout').click();await page.locator('#profile-patient').waitFor({state:'visible'});await finishProcessor(page);
   assert.equal((await read(page)).profile,null);await assertPhoto(page,'patient',patientPhoto);
   await page.locator('#profile-patient').click();await nav(page,'profile');await previewMatches(page,patientPhoto);

   await delayProcessor(page);await page.locator('#profile-photo').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:doctorPng});
   await nav(page,'settings');await page.locator('#delete-demo').click();await page.locator('#confirm-accept').click();
   await page.locator('#profile-patient').waitFor({state:'visible'});await finishProcessor(page);
   assert.equal(await page.evaluate(key=>localStorage.getItem(key),KEY),null,'a late photo must not recreate deleted data');
   await page.locator('#profile-patient').click();await nav(page,'profile');await previewMatches(page,'');

   await delayProcessor(page);await page.locator('#profile-photo').setInputFiles({name:'slow.png',mimeType:'image/png',buffer:patientPng});
   await nav(page,'settings');await page.locator('#reset-demo').click();await page.locator('#confirm-accept').click();
   await page.locator('#main').waitFor({state:'visible'});await finishProcessor(page);await nav(page,'profile');
   await ready(page);await previewMatches(page,'');await assertPhoto(page,'doctor','');await assertPhoto(page,'patient','');
   console.log(`PASS profile photo/settings ${width}px: six language/theme saves and reloads, computed colours, no-change submit regression, local JPEG256 draft/save/cancel/remove, role isolation, invalid files, delayed cancel/logout/delete/reset, responsive layout`);
   await context.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS avatar/profile integration: no JavaScript errors or external traffic');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
