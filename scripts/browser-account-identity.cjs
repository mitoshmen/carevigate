const {chromium}=require('/workspace/browser-tools/node_modules/playwright'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),ctx=await b.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const a={id:'account-A',displayName:'Provider A',ownerPanelVisible:false,profile:{name:'Анна',role:'patient',language:'ru'}},u={id:'account-B',displayName:'Имя автора',ownerPanelVisible:false,profile:null};let current=a,temporary=1,holdSession=false,releaseSession,sessionEntered;const accounts=new Map([['account-A',a],['account-B',u]]);
 await ctx.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;let d={};
  if(path==='/api/auth/me'&&holdSession){const snapshot=current;sessionEntered();await new Promise(r=>releaseSession=r);await route.fulfill({json:{user:snapshot}});return;}
  if(path==='/api/auth/me'){if(temporary-->0){await route.fulfill({status:503,json:{error:'temporary'}});return;}d={user:current};}
  if(path==='/api/auth/providers')d={google:true,telegram:false};
  if(path==='/api/auth/logout'){current=null;d={ok:true};}
  if(path==='/api/auth/profile'){const profile=req.postDataJSON();current.profile={...profile,roleLocked:true};d={profile:current.profile};}
  if(path==='/api/clinic-desk')d={clinics:[]};await route.fulfill({json:d});
 });
 await p.addInitScript(()=>{const sample={version:5,lang:'ru',theme:'light',profile:'patient',route:'home',activeCaseId:null,patientCaseId:null,userProfiles:{doctor:{},patient:{name:'Имя автора'}},cases:[]};localStorage.setItem('dentalx_demo_v1',JSON.stringify(sample));});
 await p.goto('http://127.0.0.1:4177/profile');await p.waitForFunction(()=>DentalAccount.current()?.profile?.name==='Анна');await p.locator('[data-account-autosave] [name=name]').waitFor();assert.equal(await p.locator('[data-account-autosave] [name=name]').inputValue(),'Анна');assert.equal(await p.locator('[data-profile-owner]').isVisible(),false);assert(!(await p.locator('body').innerText()).includes('Имя автора'));
 await p.reload();await p.waitForFunction(()=>DentalAccount.current()?.profile?.name==='Анна');assert((await p.evaluate(()=>DentalDemoStore.storageKey())).endsWith(':account:account-A'));
 await p.evaluate(()=>DentalAccount.logout());await p.waitForFunction(()=>DentalAccount.current()===null);assert.equal(accounts.get('account-A').profile.name,'Анна');
 current=u;await p.reload();await p.locator('#account-name').waitFor();assert.equal(await p.locator('#account-name').inputValue(),'');await p.locator('#account-name').fill('Айжан');await p.locator('#account-role').selectOption('patient');await p.locator('#account-profile-form button').click();await p.waitForFunction(()=>DentalAccount.current()?.profile?.name==='Айжан');assert((await p.evaluate(()=>DentalDemoStore.storageKey())).endsWith(':account:account-B'));
 await p.evaluate(()=>DentalAccount.logout());current=a;await p.reload();await p.waitForFunction(()=>DentalAccount.current()?.profile?.name==='Анна');assert.equal(accounts.get('account-B').profile.name,'Айжан');
 await p.evaluate(()=>DentalAccount.open(true));assert.equal(await p.locator('[data-owner-panel]').count(),0);
 const entered=new Promise(r=>sessionEntered=r);holdSession=true;await p.evaluate(()=>{window.pendingSession=DentalAccount.refresh().catch(()=>null);});await entered;await p.evaluate(()=>DentalAccount.logout());releaseSession();await p.evaluate(()=>window.pendingSession);assert.equal(await p.evaluate(()=>DentalAccount.current()),null);assert.deepEqual(errors,[]);await b.close();console.log('PASS account identity: transient retry, blank onboarding, account isolation, reload restoration, logout keeps accounts, owner hidden');
})().catch(e=>{console.error(e);process.exit(1)});
