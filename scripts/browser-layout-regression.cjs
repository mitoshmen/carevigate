const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');const nav=require('./browser-navigation.cjs');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/api/auth/**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({user:null,google:true,telegram:true})}));
 await p.goto('http://127.0.0.1:4175/');
 assert.ok(await p.locator('.legacy-onboarding').evaluate(e=>e.nextElementSibling?.classList.contains('workspace-tools')));
 assert.deepEqual(await p.locator('.workspace-tools>.button').evaluateAll(es=>es.map(e=>e.hasAttribute('data-image-review')?'image':e.hasAttribute('data-symptom-diary')?'diary':'booking')),['image','diary','booking']);
 await p.locator('#profile-patient').click();
 for(const theme of ['dark','light']){
  if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme){await p.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)});await p.waitForFunction(()=>!document.querySelector('.app-header').inert);await p.locator('#theme-toggle').click();}
  for(const route of ['profile','settings','dentists','help','product','billing','plan']){
   await nav(p,route);
   if(!['plan'].includes(route))assert.equal(await p.locator('.workspace-tools').count(),0,'unexpected tools '+route);
   else assert.ok(await p.locator('.page-head').evaluate(e=>e.nextElementSibling?.classList.contains('workspace-tools')));
   for(const width of [320,390,768,1440]){
    await p.setViewportSize({width,height:844});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+route+' '+width);
    if(width<900){
     const actions=await p.locator('.header-actions').boundingBox();assert.ok(actions.x>=0&&actions.x+actions.width<=width+1,'header overflow');
     const surface=await p.locator('.mobile-quick-nav').evaluate(e=>getComputedStyle(e).backgroundColor);assert.ok(!surface.includes('rgba'),'transparent bottom bar');
    }
   }
  }
 }
 await p.setViewportSize({width:390,height:844});await nav(p,'profile');
 await p.locator('#profile-name').fill('Проверка профиля');
 await p.locator('#profile-save').scrollIntoViewIfNeeded();await p.locator('#profile-save').click();
 await p.evaluate(()=>{document.activeElement.blur();scrollTo(0,document.body.scrollHeight)});
 await p.waitForTimeout(250);
 const save=await p.locator('#profile-save').boundingBox(),bar=await p.locator('.mobile-quick-nav').boundingBox();assert.ok(save.y+save.height<=bar.y,'save button under bottom nav');
 await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'artifacts/layout-fixed-profile.png'});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,page_heading_first:true,profile_no_tools:true,stable_tool_order:true,opaque_nav:true,save_not_obscured:true,widths:[320,390,768,1440]}));await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
