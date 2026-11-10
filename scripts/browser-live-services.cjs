const {chromium}=require('/workspace/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict');
const nav=require('./browser-navigation.cjs');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
let clinics=[],appointments=[],subscriptionRequests=[],writes=0;
await context.route('**/api/**',async route=>{const r=route.request(),p=new URL(r.url()).pathname;let body={},status=200;const input=r.postDataJSON();
if(p==='/api/auth/me')body={user:null};else if(p==='/api/auth/providers')body={google:true,telegram:true};
else if(p==='/api/owner/session')body={configured:true,authenticated:true};else if(p==='/api/owner/status')body={databaseConfigured:true,geminiConfigured:true,publicOriginConfigured:true};
else if(p==='/api/owner/booking')body={clinics,appointments,subscriptionRequests};
else if(p==='/api/owner/booking/clinics'){clinics.push({...input,id:'123e4567-e89b-42d3-a456-426614174001'});body={id:clinics[0].id};writes++;}
else if(p.startsWith('/api/owner/booking/appointments/')){Object.assign(appointments[0],input,{confirmedDate:input.date,confirmedTime:input.time});body={ok:true};}
else if(p==='/api/booking/clinics')body={clinics};else if(p==='/api/booking/appointments'&&r.method()==='GET')body={appointments};
else if(p==='/api/booking/appointments'){appointments.push({...input,id:input.requestId,clinicName:clinics[0].name,requestedDate:input.date,requestedTime:input.time,status:'requested'});body={id:input.requestId,status:'requested'};writes++;}
else if(p.endsWith('/cancel')){appointments[0].status='cancelled';body={updated:true};}
else if(p==='/api/subscriptions/requests'){subscriptionRequests.push(input);body={status:'awaiting_provider',charged:false,subscriptionActive:false};writes++;}
else {status=404;body={error:'Unknown test API'};}
await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept(d.type()==='prompt'?d.defaultValue():undefined));
await page.goto('http://127.0.0.1:4175/');await page.evaluate(()=>window.DentalDemo.navigate('services'));await page.locator('[data-real-booking]').click();await page.getByText('Клиники для записи ещё не подключены.',{exact:false}).waitFor();assert.equal(await page.locator('[data-request-form]').count(),0);await page.locator('[data-service-close]').click();
await page.evaluate(()=>window.DentalAccount.open(true));await page.locator('[data-real-owner]').click();const d=page.locator('#live-services-dialog');await d.locator('[data-clinic-form]').waitFor();await d.locator('[name=name]').fill('Проверочная клиника <img>');await d.locator('[name=address]').fill('Тестовый адрес');await d.locator('[name=phone]').fill('+7 777 123 45 67');await d.locator('[name=agreementConfirmed]').check();await d.locator('[name=active]').check();await d.locator('[data-clinic-form] button').click();await d.getByRole('button',{name:'Приостановить заявки'}).waitFor();assert.equal(await d.locator('img').count(),0);await d.locator('[data-service-close]').click();await page.locator('#account-dialog').evaluate(x=>x.close());
await page.locator('[data-real-booking]').click();await d.locator('[data-request-form]').waitFor();await d.locator('[name=name]').fill('Тест Пациент');await d.locator('[name=phone]').fill('+7 777 123 45 67');const date=new Date(Date.now()+86400000*2).toISOString().slice(0,10);await d.locator('[name=date]').fill(date);await d.locator('[name=time]').fill('10:30');await d.locator('[name=consent]').check();await d.locator('[data-request-form] button').click();await d.getByText('Ожидает согласования',{exact:true}).waitFor();assert.equal(appointments.length,1);assert.equal((await page.evaluate(()=>localStorage.getItem('dentalx_demo_v1')||'')).includes('Тест Пациент'),false);
for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});await page.screenshot({path:'/workspace/dental-x/artifacts/booking-width-'+width+'.png'});const overflow=await d.evaluate(e=>({client:e.clientWidth,scroll:e.scrollWidth,children:[...e.querySelectorAll('*')].filter(n=>n.getBoundingClientRect().right>e.getBoundingClientRect().right).map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth])}));assert.ok(overflow.scroll<=overflow.client+1,'dialog overflow '+width+' '+JSON.stringify(overflow));}
await d.locator('[data-service-close]').click();await page.evaluate(()=>window.DentalAccount.open(true));await page.locator('[data-real-owner]').click();await d.locator('[data-confirm]').click();await d.getByText('Согласовано администратором',{exact:true}).waitFor();await d.locator('[data-service-close]').click();await page.locator('#account-dialog').evaluate(x=>x.close());
await nav(page,'billing');await page.locator('[data-live-plan=doctor]').click();await page.getByText('Выбор сохранён в аккаунте.',{exact:false}).waitFor();assert.equal(await page.locator('input[autocomplete=cc-number],#billing-number,#billing-cvc').count(),0);assert.equal(subscriptionRequests.length,1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await nav(page,'visits');await page.locator('[data-live-appointments]').getByText('Согласовано администратором',{exact:true}).waitFor();await page.screenshot({path:'/workspace/dental-x/artifacts/live-booking-preview.png',fullPage:true});assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,patientRequest:true,ownerClinicAndConfirmation:true,noCardForm:true,widths:[320,390,1440],mockApi:true,writes}));await browser.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
