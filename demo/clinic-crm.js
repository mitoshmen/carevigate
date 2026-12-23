(() => {
 'use strict';
 const sources={site:'Сайт и приложение',qr:'QR-плакат',rebook:'Повторная запись',waitlist:'Лист ожидания'};
 let from='board',dialog,epoch=0,clinicId='',owner=false,view='board',appointmentId='',query='',stage='all',cursor=null,preview=false,displayKey='',months='6';
 const stages={new:'Новое',contacted:'Связались',waiting:'Ожидаем ответа',booked:'Записан',missed:'Не пришёл',completed:'Визит завершён',cancelled:'Отменено'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const dot=v=>esc(String(v||'').slice(0,10).split('-').reverse().join('.'));
 const tr=t=>window.CarevigateI18n?.tr(t)||t;
 // Names and texts typed by people stay as written; only the made-up sample is translated.
 const own=()=>preview?'':' data-no-translate';
 const tabs=()=>`<nav class="crm-tabs" aria-label="Разделы CRM"><button type="button" class="button secondary" data-crm-view="board" aria-pressed="${view==='board'}">Обращения и задачи</button><button type="button" class="button secondary" data-crm-view="recall" aria-pressed="${view==='recall'}">Пора пригласить</button></nav>`;
 const base=()=>owner?'/api/owner/clinic-desk':'/api/clinic-desk';
 const path=()=>`${base()}/${encodeURIComponent(clinicId)}/crm`;
 const time=v=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(v));
 const status=text=>{if(dialog?.open)dialog.querySelector('[data-crm-status]').textContent=text;};
 async function api(url,method='GET',body){const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Не удалось загрузить CRM.');return d;}
 function managerOptions(managers,id){return '<option value="">Не назначен</option>'+managers.map(m=>`<option value="${esc(m.id)}" ${id===m.id?'selected':''}>${esc(m.name||'Сотрудник')}</option>`).join('')+(id&&!managers.some(m=>m.id===id)?`<option value="${esc(id)}" selected>Прежний сотрудник — доступ отозван</option>`:'');}
 function taskMarkup(t,detail=false,managers=[],readOnly=false){
  const overdue=t.state==='open'&&+new Date(t.dueAt)<Date.now();
  return `<article class="crm-task ${overdue?'crm-overdue':''}"><div><strong${own()}>${esc(t.title)}</strong><p>${detail?'':`<span${own()}>${esc(t.name)}</span> · `}${esc(time(t.dueAt))} · ${t.state==='done'?'Выполнено':overdue?'Просрочено':'К выполнению'}</p>${t.assigneeId?`<p class="small">Ответственный: ${esc(t.assigneeName||managers.find(m=>m.id===t.assigneeId)?.name||'Сотрудник')}</p>`:''}</div>${preview||readOnly?'':`<div class="actions">${detail?`<button class="button secondary" data-crm-task="${esc(t.id)}" data-version="${t.version}" data-next="${t.state==='done'?'open':'done'}">${t.state==='done'?'Вернуть в работу':'Готово'}</button><button class="text-button" data-crm-delete="${esc(t.id)}" data-version="${t.version}">Удалить</button>`:`<button class="button secondary" data-crm-case="${esc(t.appointmentId)}">Открыть карточку</button>`}</div>`}</article>`;
 }
 function boardMarkup(d){
  const counts=d.counts||{};
  return `${tabs()}<p class="small">Обращения созданы из заявок на запись. Статусы приёма обновляются из записей клиники.</p><div class="crm-funnel" role="group" aria-label="Воронка по всем обращениям клиники">${Object.entries(stages).map(([v,label])=>`<button type="button" data-crm-stage="${v}" aria-pressed="${stage===v}"><span>${label}</span><strong>${Number(counts[v]||0)}</strong></button>`).join('')}</div>
   ${preview?'':`<form data-crm-search class="crm-search"><label>Имя или телефон<input class="input" name="q" type="search" value="${esc(query)}" maxlength="80" placeholder="Найти обращение"></label><label>Этап<select class="input" name="stage"><option value="all">Все этапы</option>${Object.entries(stages).map(([v,t])=>`<option value="${v}" ${stage===v?'selected':''}>${t}</option>`).join('')}</select></label><button class="button secondary">Найти</button></form>`}
   ${preview||owner?'':`<div class="crm-export"><button type="button" class="button secondary" data-crm-export>${stage==='all'?'Скачать Excel':'Скачать этот этап в Excel'}</button><p class="small">До 5000 последних обращений, без заметок. В файле имена и телефоны: храните его только у сотрудников клиники.</p></div>`}
   <h3>Обращения</h3><div class="crm-cases">${d.items.map(a=>`<article class="desk-card"><div class="desk-card-heading"><h3${own()}>${esc(a.name)}</h3><span class="desk-state">${stages[a.stage]}</span></div><p>${esc(a.phone)}</p><p class="small">${a.confirmedDate?'Приём':'Желаемое время'}: ${dot(a.confirmedDate||a.requestedDate)} · ${esc(a.confirmedTime||a.requestedTime)} (Алматы)</p><p class="small">Ответственный: ${esc(a.assigneeName||'Не назначен')}</p><button type="button" class="button secondary" data-crm-case="${esc(a.id)}">Открыть карточку</button></article>`).join('')||'<p>Обращений по выбранным условиям пока нет.</p>'}</div>${d.nextCursor?'<button type="button" class="button secondary" data-crm-next>Следующая страница</button>':''}<h3>Ближайшие задачи</h3><p class="small">Сроки указаны по Алматы (UTC+5). Задачи видны сотрудникам в CRM; внешние сообщения по ним не отправляются.</p>${d.tasks.map(t=>taskMarkup(t)).join('')||'<p>Открытых задач пока нет.</p>'}${d.moreTasks?'<p class="small">Показаны первые 100 задач по сроку. Остальные доступны в карточках обращений.</p>':''}`;
 }
 function caseMarkup(d){
  const a=d.appointment,c=d.case,p=d.patient,readOnly=preview||!d.clinic.active,missed=c.stage==='missed';
  const fact=(n,t)=>`<div><strong>${Number(n||0)}</strong><span>${t}</span></div>`;
  const mark=d.canMarkMissed&&!readOnly?`<button type="button" class="button secondary" data-crm-mark="missed" data-on="${!missed}">${missed?'Снять отметку «Не пришёл»':'Отметить: не пришёл'}</button>${missed?'':'<p class="small">Время визита прошло. Если пациент был на приёме, отметьте визит завершённым в заявках клиники.</p>'}`:'';
  const invite=a.status==='completed'&&p.recallConsent?`<p class="small">${d.invitedAt?`Приглашён повторно: ${dot(new Date(+new Date(d.invitedAt)+5*3600000).toISOString())}`:'Пациент разрешил пригласить его повторно.'}</p>${readOnly?'':`<button type="button" class="button secondary" data-crm-mark="invited" data-on="${!d.invitedAt}">${d.invitedAt?'Снять отметку о приглашении':'Отметить: пригласили'}</button>`}`:'';
  return `<button type="button" class="text-button" data-crm-back>${view==='recall'||from==='recall'?'← К списку «Пора пригласить»':'← К обращениям'}</button><article class="desk-card"><div class="desk-card-heading"><h3${own()}>${esc(a.name)}</h3><span class="desk-state">${stages[c.stage]}</span></div><p>${preview?esc(a.phone):`<a href="tel:${esc(a.phone.replace(/[^+\d]/g,''))}">${esc(a.phone)}</a>`}</p><p>${a.confirmedDate?'Согласованный приём':'Желаемый приём'}: ${dot(a.confirmedDate||a.requestedDate)} · ${esc(a.confirmedTime||a.requestedTime)} (Алматы)</p><p class="small">Подтверждение, перенос и отмена приёма доступны в заявках клиники.</p>${mark}${invite}</article>
   <section class="crm-patient" aria-label="Пациент в этой клинике"><h3>Пациент в этой клинике</h3><div class="crm-facts">${fact(p.total,'всего заявок')}${fact(p.completed,'завершено')}${fact(p.missed,'не пришёл')}${fact(p.cancelled,'отменено')}</div><p class="small">С клиникой с ${dot(new Date(+new Date(p.since)+5*3600000).toISOString())}</p></section>
   ${readOnly?'<p class="notice">Доступен просмотр. Изменения не сохраняются.</p>':''}<form data-crm-card><label>Этап связи<select class="input" name="stage" ${a.status!=='requested'||readOnly?'disabled':''}>${['new','contacted','waiting'].map(v=>`<option value="${v}" ${c.contactStage===v?'selected':''}>${stages[v]}</option>`).join('')}</select></label>${a.status!=='requested'?'<p class="small">Этапы «Записан», «Завершён» и «Отменено» определяются актуальным статусом приёма.</p>':''}<label>Ответственный<select class="input" name="assigneeId" ${readOnly?'disabled':''}>${managerOptions(d.managers,c.assigneeId)}</select></label><label>Организационная заметка<textarea class="input" name="note" rows="3" maxlength="1000" ${readOnly?'readonly':''} placeholder="Например: перезвонить после 18:00">${esc(c.note)}</textarea></label><p class="small">Для связи и организации визита. Медицинские сведения, диагнозы и снимки здесь не размещайте.</p>${readOnly?'':'<button class="button">Сохранить карточку</button>'}</form>
   <h3>Задачи по обращению</h3>${d.tasks.map(t=>taskMarkup(t,true,d.managers,readOnly)).join('')||'<p>Задач пока нет.</p>'}${readOnly?'':`<details><summary>Добавить задачу</summary><form data-crm-task-form><label>Что сделать<input class="input" name="title" required maxlength="160" placeholder="Перезвонить и согласовать время"></label><label>Срок (Алматы, UTC+5)<input class="input" name="dueLocal" type="datetime-local" required></label><label>Ответственный<select class="input" name="assigneeId">${managerOptions(d.managers,c.assigneeId)}</select></label><button class="button secondary">Создать задачу</button></form></details>`}
   <h3>Другие визиты этого пациента</h3>${d.history.map(v=>`<button type="button" class="crm-visit" data-crm-case="${esc(v.id)}"><span>${dot(v.confirmedDate||v.requestedDate)} · ${esc(v.confirmedTime||v.requestedTime)}</span><span>${sources[v.source]||''}</span><span class="desk-state">${stages[v.stage]}</span></button>`).join('')||'<p class="small">Других записей этого профиля с тем же именем в клинике пока нет.</p>'}`;
 }
 // People whose last finished visit was long ago and who agreed to be invited. Calling them is up to the clinic.
 function recallMarkup(d){
  return `${tabs()}<p>Пациенты, у которых давно не было визита, нет новой записи и есть согласие на повторное приглашение.</p><label class="clinic-filter">Последний визит был<select class="input" data-crm-months>${[['3','3 месяца назад и раньше'],['6','6 месяцев назад и раньше'],['12','Год назад и раньше']].map(([v,t])=>`<option value="${v}" ${months===v?'selected':''}>${t}</option>`).join('')}</select></label>
   <div class="crm-cases">${d.items.map(a=>`<article class="desk-card"><div class="desk-card-heading"><h3${own()}>${esc(a.name)}</h3>${a.invitedAt?'<span class="desk-state">Приглашён</span>':''}</div><p>${preview?esc(a.phone):`<a href="tel:${esc(a.phone.replace(/[^+\d]/g,''))}">${esc(a.phone)}</a>`}</p><p class="small">Последний визит: ${dot(a.lastVisit)}</p><button type="button" class="button secondary" data-crm-case="${esc(a.id)}">Открыть карточку</button></article>`).join('')||'<p>Сейчас приглашать некого. Здесь появятся пациенты, которые при записи отметили, что клиника может пригласить их снова.</p>'}</div>${d.more?'<p class="small">Показаны первые 100 пациентов.</p>':''}<p class="small">Carevigate сам никому не звонит и не пишет. Когда и зачем приглашать, решает клиника.</p>`;
 }
 async function load(message=''){
  if(!dialog?.open)return;const n=++epoch,host=dialog.querySelector('[data-crm-body]');host.textContent='Загрузка…';
  try{
   let d;
   if(view==='directory'){
    d=await api('/api/owner/clinic-desk/crm');if(n!==epoch||!dialog.open)return;
    dialog.querySelector('[data-crm-title]').textContent='CRM · Клиенты и задачи';
    host.innerHTML=`<p>Выберите клинику. Как владелец вы можете просматривать CRM всех организаций; у менеджера доступ ограничен своей клиникой.</p>${d.clinics.map(c=>`<button class="button secondary" data-crm-clinic="${esc(c.id)}">${esc(c.name)}${c.active?'':' · приостановлена'}</button>`).join('')||'<p>Клиники пока не подключены. Реальные обращения появятся после подключения организации и выдачи прав.</p>'}<button type="button" class="button secondary" data-crm-preview>Посмотреть пример CRM</button>`;
    host.querySelectorAll('[data-crm-clinic]').forEach(b=>b.onclick=()=>{clinicId=b.dataset.crmClinic;view='board';preview=false;query='';stage='all';cursor=null;load();});
    host.querySelector('[data-crm-preview]').onclick=()=>{preview=true;view='board';stage='all';query='';cursor=null;load();};status(message);return;
   }
   if(preview){d=example();if(view==='detail')d=exampleDetail(appointmentId);else if(view==='recall')d=exampleRecall();else if(stage!=='all')d.items=d.items.filter(a=>a.stage===stage);}
   else d=await api(view==='detail'?path()+'/'+encodeURIComponent(appointmentId):view==='recall'?path()+'/recall?months='+months:path()+'?'+new URLSearchParams({q:query,stage,...(cursor?{cursor}:{})}));
   if(n!==epoch||!dialog.open)return;
   dialog.querySelector('[data-crm-title]').textContent=(preview?'Пример CRM':'CRM')+' · '+d.clinic.name;
   host.innerHTML=(preview?'<p class="notice">Вымышленные данные для знакомства с интерфейсом. Изменения и отправка сообщений отключены.</p>':'')+(view==='detail'?caseMarkup(d):view==='recall'?recallMarkup(d):boardMarkup(d));
   bind(host,d);const key=[view,clinicId,appointmentId,preview].join('|');if(key!==displayKey){dialog.scrollTop=0;displayKey=key;}status(message);
  }catch(e){if(n===epoch&&dialog.open){host.textContent=e.name==='TimeoutError'?'Сервер отвечает дольше обычного. Обновите данные.':e.message;}}
 }
 async function change(button,url,method,body,message){
  const n=epoch;button.disabled=true;status('Сохраняем…');
  try{await api(url,method,body);if(n===epoch&&dialog.open)await load(message);}catch(e){if(n===epoch)status(e.message);}finally{if(button.isConnected)button.disabled=false;}
 }
 async function download(button){
  button.disabled=true;status('Готовим файл…');
  try{
   const lang=document.documentElement.lang,r=await fetch(path()+'/export',{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json'},body:JSON.stringify({stage,lang:lang==='kk'||lang==='en'?lang:'ru'})});
   if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Не удалось подготовить файл. Попробуйте ещё раз.');
   const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=(r.headers.get('Content-Disposition')||'').match(/filename="([^"]+)"/)?.[1]||'Carevigate-CRM.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Файл скачан.');
  }catch(e){status(e.name==='TimeoutError'?'Сервер отвечает дольше обычного. Обновите данные.':e.message);}finally{if(button.isConnected)button.disabled=false;}
 }
 function bind(host,d){
  host.querySelectorAll('[data-crm-case]').forEach(b=>b.onclick=()=>{appointmentId=b.dataset.crmCase;if(view!=='detail')from=view;view='detail';load();});
  host.querySelectorAll('[data-crm-view]').forEach(b=>b.onclick=()=>{view=b.dataset.crmView;cursor=null;load();});
  const pick=host.querySelector('[data-crm-months]');if(pick)pick.onchange=()=>{months=pick.value;load();};
  host.querySelectorAll('[data-crm-mark]').forEach(b=>b.onclick=()=>change(b,path()+'/'+appointmentId+'/mark','PUT',{version:d.case.version,mark:b.dataset.crmMark,on:b.dataset.on==='true'},b.dataset.on==='true'?'Отметка сохранена.':'Отметка снята.'));
  const save=host.querySelector('[data-crm-export]');if(save)save.onclick=()=>download(save);
  host.querySelector('[data-crm-back]')?.addEventListener('click',()=>{view=from;load();});
  host.querySelectorAll('[data-crm-stage]').forEach(b=>b.onclick=()=>{stage=stage===b.dataset.crmStage?'all':b.dataset.crmStage;cursor=null;displayKey='';load();});
  host.querySelector('[data-crm-search]')?.addEventListener('submit',e=>{e.preventDefault();query=e.currentTarget.elements.q.value;stage=e.currentTarget.elements.stage.value;cursor=null;displayKey='';load();});
  host.querySelector('[data-crm-next]')?.addEventListener('click',()=>{cursor=d.nextCursor;displayKey='';load();});
  const f=host.querySelector('[data-crm-card]');
  if(f&&!preview&&d.clinic.active)f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;change(f.querySelector('button'),path()+'/'+appointmentId,'PUT',{version:d.case.version,stage:f.elements.stage.value,assigneeId:f.elements.assigneeId.value||null,note:f.elements.note.value},'Карточка сохранена.');};
  const taskForm=host.querySelector('[data-crm-task-form]');
  if(taskForm){const requestId=crypto.randomUUID();taskForm.onsubmit=e=>{e.preventDefault();if(!taskForm.reportValidity())return;change(taskForm.querySelector('button'),path()+'/'+appointmentId+'/tasks','POST',{requestId,title:taskForm.elements.title.value,dueLocal:taskForm.elements.dueLocal.value,assigneeId:taskForm.elements.assigneeId.value||null},'Задача создана.');};}
  host.querySelectorAll('[data-crm-task]').forEach(b=>b.onclick=()=>change(b,path()+'/'+appointmentId+'/tasks/'+b.dataset.crmTask,'PATCH',{version:Number(b.dataset.version),state:b.dataset.next},'Задача обновлена.'));
  host.querySelectorAll('[data-crm-delete]').forEach(b=>b.onclick=()=>{if(confirm(tr('Удалить эту организационную задачу?')))change(b,path()+'/'+appointmentId+'/tasks/'+b.dataset.crmDelete,'DELETE',{version:Number(b.dataset.version)},'Задача удалена.');});
 }
 // Made-up people for the preview; dates are counted from today.
 const day=n=>new Date(Date.now()+5*3600000+n*86400000).toISOString().slice(0,10);
 function example(){
  const person=(n,status,stage,date,time,more={})=>({id:'example-'+n,name:'Пример пациента '+n,phone:'+7 000 000 00 0'+n,status,stage,requestedDate:date,requestedTime:time,source:'site',...(status==='confirmed'||status==='completed'?{confirmedDate:date,confirmedTime:time}:{}),...more});
  return {clinic:{id:'example',name:'Пример клиники',active:true},counts:{new:1,contacted:1,waiting:0,booked:1,missed:1,completed:1,cancelled:0},
   items:[person(1,'requested','new',day(3),'10:00',{source:'qr'}),person(2,'requested','contacted',day(4),'11:00',{assigneeName:'Пример менеджера'}),person(3,'confirmed','booked',day(1),'12:00'),person(4,'confirmed','missed',day(-2),'09:30'),person(5,'completed','completed',day(-200),'15:00')],
   tasks:[{id:'sample-task',appointmentId:'example-2',title:'Согласовать время по телефону',dueAt:day(1)+'T05:00:00Z',state:'open',name:'Пример пациента 2',version:0}],nextCursor:null};
 }
 function exampleRecall(){const d=example(),a=d.items[4];return {clinic:d.clinic,months:6,items:months==='12'?[]:[{id:a.id,name:a.name,phone:a.phone,lastVisit:a.confirmedDate,invitedAt:null}],more:false};}
 function exampleDetail(id){
  const d=example(),a=d.items.find(a=>a.id===id)||d.items[0],old=a.id==='example-3'?[{...a,id:a.id,status:'completed',stage:'completed',confirmedDate:day(-90),source:'qr'}]:[],n=k=>[a,...old].filter(v=>v.stage===k).length;
  return {clinic:d.clinic,appointment:a,canMarkMissed:false,invitedAt:null,patient:{total:1+old.length,completed:n('completed'),missed:n('missed'),cancelled:0,since:day(old.length?-95:-5)+'T06:00:00Z',recallConsent:a.id==='example-5'},case:{stage:a.stage,contactStage:a.stage==='contacted'?'contacted':'new',version:0,note:tr('Организационная заметка для примера.'),assigneeId:null},managers:[],tasks:d.tasks.filter(t=>t.appointmentId===a.id),history:old};
 }
 function open(id=null,isOwner=false){
  if(dialog?.open)return;displayKey='';owner=isOwner;clinicId=id||'';view=id?'board':'directory';from='board';months='6';preview=false;query='';stage='all';cursor=null;
  if(!dialog){dialog=document.createElement('dialog');dialog.id='clinic-crm-dialog';dialog.className='account-dialog clinic-desk-dialog crm-dialog';document.body.append(dialog);dialog.addEventListener('close',()=>{if(dialog.open)return;epoch++;dialog.replaceChildren();if(!document.querySelector('dialog[open]'))document.body.classList.remove('section-menu-open');});}
  dialog.innerHTML='<button class="control account-close" aria-label="Закрыть">×</button><h2 data-crm-title>CRM · Клиенты и задачи</h2><div class="actions"><button class="text-button" type="button" data-crm-refresh>Обновить</button>'+(owner?'<button class="text-button" type="button" data-crm-directory>Все клиники</button>':'')+'</div><p role="status" aria-live="polite" data-crm-status></p><div data-crm-body></div>';
  dialog.querySelector('.account-close').onclick=()=>dialog.close();dialog.querySelector('[data-crm-refresh]').onclick=()=>load();dialog.querySelector('[data-crm-directory]')?.addEventListener('click',()=>{view='directory';preview=false;load();});dialog.showModal();document.body.classList.add('section-menu-open');load();
 }
 function mount(){const target=document.querySelector('#account-content [data-owner-panel]')?.parentElement;if(target&&!target.querySelector('[data-crm-owner]')){const b=document.createElement('button');b.type='button';b.className='button secondary full';b.dataset.crmOwner='';b.textContent='CRM · Клиенты и задачи';target.append(b);}}
 document.addEventListener('click',e=>{const b=e.target.closest('[data-clinic-crm]');if(b)open(b.dataset.clinicCrm);if(e.target.closest('[data-crm-owner]'))open(null,true);});
 document.addEventListener('dental-account-logout',()=>dialog?.close());new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});window.CarevigateCrm={open};mount();
})();
