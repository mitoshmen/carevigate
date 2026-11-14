const {chromium}=require('/workspace/browser-tools/node_modules/playwright');const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const context=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});let posts=[];
 await context.route('**/api/**',r=>{
  const path=new URL(r.request().url()).pathname;let data={};
  if(path==='/api/auth/me')data={user:{id:'owner-research-fixture',profile:{name:'Тест',role:'patient',language:'ru'}}};
  if(path==='/api/owner/detector')data={available:true,classes:['suspected_caries'],model:'Research <img src=x onerror=alert(1)>',trainingEpochs:12,source:{source:'https://doi.org/10.17632/rtt726b26d.3'},heldOutTest:{images:240,classes:{suspected_caries:{precision:.2,recall:.1}}}};
  if(path==='/api/owner/detector/preview'){posts.push(r.request().postDataJSON());data={detections:[{label:'suspected_caries',conf:.5,x1:60,y1:50,x2:100,y2:80},{label:'implant',conf:.95,x1:220,y1:90,x2:270,y2:120}],width:320,height:160,clinicalValidation:false,publicDeploymentApproved:false,disclaimer:'Только исследование.'};}
  return r.fulfill({contentType:'application/json',body:JSON.stringify(data)});
 });
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(process.env.AUDIT_BASE||'http://127.0.0.1:4179/demo/');await p.waitForFunction(()=>window.DentalOwnerDetector&&window.DentalAccount?.current()?.profile);
 assert.equal(await p.locator('[data-owner-detector]').count(),0);
 await p.evaluate(()=>{const d=document.createElement('dialog');d.id='research-fixture';const host=document.createElement('div');d.append(host);document.body.append(d);window.DentalOwnerDetector.mount(host);d.showModal();});
 await p.locator('[data-owner-detector] summary').click();await p.locator('[data-owner-detector] input[type=file]').waitFor();
 assert.equal(await p.locator('[data-owner-detector] img').count(),0);
 const base64=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=160;const x=c.getContext('2d');x.fillStyle='#777';x.fillRect(0,0,320,160);return c.toDataURL('image/png').split(',')[1];});
 const setFile=()=>p.locator('[data-owner-detector] input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')});
 await setFile();await p.locator('[data-owner-detector] input[type=checkbox]').check();await p.getByRole('button',{name:'Проверить исследовательскую модель',exact:true}).click();await p.locator('.od-output canvas').waitFor();
 assert.equal(await p.locator('.od-findings li').count(),1);assert.equal(await p.locator('[data-finding-class=implant]').count(),0);assert.ok((await p.locator('.od-legend .od-implant').textContent()).includes('пока не обучено'));assert.ok(await p.evaluate(()=>{const x=document.querySelector('.od-output canvas').getContext('2d'),red=x.getImageData(60,50,1,1).data,other=x.getImageData(235,105,1,1).data;return red[0]>red[1]+50&&Math.abs(other[0]-other[1])<3;}));assert.equal(posts.length,1);assert.equal(posts[0].consent,true);assert.equal(posts[0].acknowledgeResearch,true);assert.equal(posts[0].kind,'panoramic');assert.equal(Object.hasOwn(posts[0],'cloudConsent'),false);
 for(const width of [320,390,1440]){await p.setViewportSize({width,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 await p.getByRole('button',{name:'Очистить снимок и результат'}).click();assert.equal(await p.locator('.od-output canvas').count(),0);assert.equal(await p.locator('[data-owner-detector] input[type=file]').inputValue(),'');
 await setFile();await p.getByRole('button',{name:'Проверить исследовательскую модель',exact:true}).click();await p.locator('.od-output canvas').waitFor();await p.evaluate(()=>document.querySelector('#research-fixture').close());await p.locator('.od-output canvas').waitFor({state:'detached'});assert.equal(await p.locator('.od-output canvas').count(),0);
 const stored=await p.evaluate(()=>JSON.stringify({...localStorage}));assert.ok(!stored.includes(base64));assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,ownerOnlyEntry:true,noAutomaticUpload:true,explicitResearchConsent:true,noXss:true,clearOnClose:true,noImageStorage:true,responsive:true,labeledRedCandidates:true,legend:true,noUntrainedImplantBoxes:true}));await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
