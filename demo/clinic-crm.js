(() => {
 'use strict';
 let dialog,epoch=0,clinicId='',owner=false,view='board',appointmentId='',query='',stage='all',cursor=null,preview=false,displayKey='';
 const stages={new:'Новое',contacted:'Связались',waiting:'Ожидаем ответа',booked:'Записан',completed:'Визит завершён',cancelled:'Отменено'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const base=()=>owner?'/api/owner/clinic-desk':'/api/clinic-desk';
 const path=()=>`${base()}/${encodeURIComponent(clinicId)}/crm`;
 const time=v=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(v));
 const status=text=>{if(dialog?.open)dialog.querySelector('[data-crm-status]').textContent=text;};
 async function api(url,method='GET',body){const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Не удалось загрузить CRM.');return d;}
 function managerOptions(managers,id){return '<option value="">Не назначен</option>'+managers.map(m=>`<option value="${esc(m.id)}" ${id===m.id?'selected':''}>${esc(m.name||'Сотрудник')}</option>`).join('')+(id&&!managers.some(m=>m.id===id)?`<option value="${esc(id)}" selected>Прежний сотрудник — доступ отозван</option>`:'');}
 function taskMarkup(t,detail=false,managers=[],readOnly=false){
  const overdue=t.state==='open'&&+new Date(t.dueAt)<Date.now();
  return `<article class="crm-task ${overdue?'crm-overdue':''}"><div><strong>${esc(t.title)}</strong><p>${detail?'':esc(t.name)+' · '}${esc(time(t.dueAt))} · ${t.state==='done'?'Выполнено':overdue?'Просрочено':'К выполнению'}</p>${t.assigneeId?`<p class="small">Ответственный: ${esc(t.assigneeName||managers.find(m=>m.id===t.assigneeId)?.name||'Сотрудник')}</p>`:''}</div>${preview||readOnly?'':`<div class="actions">${detail?`<button class="button secondary" data-crm-task="${esc(t.id)}" data-version="${t.version}" data-next="${t.state==='done'?'open':'done'}">${t.state==='done'?'Вернуть в работу':'Готово'}</button><button class="text-button" data-crm-delete="${esc(t.id)}" data-version="${t.version}">Удалить</button>`:`<button class="button secondary" data-crm-case="${esc(t.appointmentId)}">Открыть карточку</button>`}</div>`}</article>`;
 }
 function boardMarkup(d){
  const counts=d.counts||{};
  return `<p class="small">Обращения созданы из заявок на запись. Статусы приёма обновляются из записей клиники.</p><div class="crm-funnel" role="group" aria-label="Воронка по всем обращениям клиники">${Object.entries(stages).map(([v,label])=>`<button type="button" data-crm-stage="${v}" aria-pressed="${stage===v}"><span>${label}</span><strong>${Number(counts[v]||0)}</strong></button>`).join('')}</div>
   ${preview?'':`<form data-crm-search class="crm-search"><label>Имя или телефон<input class="input" name="q" type="search" value="${esc(query)}" maxlength="80" placeholder="Найти обращение"></label><label>Этап<select class="input" name="stage"><option value="all">Все этапы</option>${Object.entries(stages).map(([v,t])=>`<option value="${v}" ${stage===v?'selected':''}>${t}</option>`).join('')}</select></label><button class="button secondary">Найти</button></form>`}
   <h3>Обращения</h3><div class="crm-cases">${d.items.map(a=>`<article class="desk-card"><div class="desk-card-heading"><h3>${esc(a.name)}</h3><span class="desk-state">${stages[a.stage]}</span></div><p>${esc(a.phone)}</p><p class="small">${a.confirmedDate?'Приём':'Желаемое время'}: ${esc(a.confirmedDate||a.requestedDate)} · ${esc(a.confirmedTime||a.requestedTime)} (Алматы)</p><p class="small">Ответственный: ${esc(a.assigneeName||'Не назначен')}</p><button type="button" class="button secondary" data-crm-case="${esc(a.id)}">Открыть карточку</button></article>`).join('')||'<p>Обращений по выбранным условиям пока нет.</p>'}</div>${d.nextCursor?'<button type="button" class="button secondary" data-crm-next>Следующая страница</button>':''}<h3>Ближайшие задачи</h3><p class="small">Сроки указаны по Алматы (UTC+5). Задачи видны сотрудникам в CRM; внешние сообщения по ним не отправляются.</p>${d.tasks.map(t=>taskMarkup(t)).join('')||'<p>Открытых задач пока нет.</p>'}${d.moreTasks?'<p class="small">Показаны первые 100 задач по сроку. Остальные доступны в карточках обращений.</p>':''}`;
 }
 function caseMarkup(d){
  const a=d.appointment,c=d.case,readOnly=preview||!d.clinic.active;
  return `<button type="button" class="text-button" data-crm-back>← К обращениям</button><article class="desk-card"><div class="desk-card-heading"><h3>${esc(a.name)}</h3><span class="desk-state">${stages[c.stage]}</span></div><p>${preview?esc(a.phone):`<a href="tel:${esc(a.phone.replace(/[^+\d]/g,''))}">${esc(a.phone)}</a>`}</p><p>${a.confirmedDate?'Согласованный приём':'Желаемый приём'}: ${esc(a.confirmedDate||a.requestedDate)} · ${esc(a.confirmedTime||a.requestedTime)} (Алматы)</p><p class="small">Подтверждение, перенос и отмена приёма доступны в заявках клиники.</p></article>
   ${readOnly?'<p class="notice">Доступен просмотр. Изменения не сохраняются.</p>':''}<form data-crm-card><label>Этап связи<select class="input" name="stage" ${a.status!=='requested'||readOnly?'disabled':''}>${['new','contacted','waiting'].map(v=>`<option value="${v}" ${c.contactStage===v?'selected':''}>${stages[v]}</option>`).join('')}</select></label>${a.status!=='requested'?'<p class="small">Этап «Записан», завершение и отмена определяются актуальным статусом приёма.</p>':''}<label>Ответственный<select class="input" name="assigneeId" ${readOnly?'disabled':''}>${managerOptions(d.managers,c.assigneeId)}</select></label><label>Организационная заметка<textarea class="input" name="note" rows="3" maxlength="1000" ${readOnly?'readonly':''} placeholder="Например: перезвонить после 18:00">${esc(c.note)}</textarea></label><p class="small">Для связи и организации визита. Медицинские сведения, диагнозы и снимки здесь не размещайте.</p>${readOnly?'':'<button class="button">Сохранить карточку</button>'}</form>
   <h3>Задачи по обращению</h3>${d.tasks.map(t=>taskMarkup(t,true,d.managers,readOnly)).join('')||'<p>Задач пока нет.</p>'}${readOnly?'':`<details><summary>Добавить задачу</summary><form data-crm-task-form><label>Что сделать<input class="input" name="title" required maxlength="160" placeholder="Перезвонить и согласовать время"></label><label>Срок (Алматы, UTC+5)<input class="input" name="dueLocal" type="datetime-local" required></label><label>Ответственный<select class="input" name="assigneeId">${managerOptions(d.managers,c.assigneeId)}</select></label><button class="button secondary">Создать задачу</button></form></details>`}
   <h3>Связанные визиты</h3>${d.history.map(v=>`<p class="small">${esc(v.confirmedDate||v.requestedDate)} · ${esc(v.confirmedTime||v.requestedTime)} · ${stages[v.status==='confirmed'?'booked':v.status==='requested'?'new':v.status]}</p>`).join('')||'<p class="small">Других записей этого профиля с тем же именем в клинике пока нет.</p>'}`;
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
   if(preview){d=example();if(view==='detail')d=exampleDetail(appointmentId);else if(stage!=='all')d.items=d.items.filter(a=>a.stage===stage);}
   else d=await api(view==='detail'?path()+'/'+encodeURIComponent(appointmentId):path()+'?'+new URLSearchParams({q:query,stage,...(cursor?{cursor}:{})}));
   if(n!==epoch||!dialog.open)return;
   dialog.querySelector('[data-crm-title]').textContent=(preview?'Пример CRM':'CRM')+' · '+d.clinic.name;
   host.innerHTML=(preview?'<p class="notice">Вымышленные данные для знакомства с интерфейсом. Изменения и отправка сообщений отключены.</p>':'')+(view==='detail'?caseMarkup(d):boardMarkup(d));
   bind(host,d);const key=[view,clinicId,appointmentId,preview].join('|');if(key!==displayKey){dialog.scrollTop=0;displayKey=key;}status(message);
  }catch(e){if(n===epoch&&dialog.open){host.textContent=e.name==='TimeoutError'?'Сервер отвечает дольше обычного. Обновите данные.':e.message;}}
 }
 async function change(button,url,method,body,message){
  const n=epoch;button.disabled=true;status('Сохраняем…');
  try{await api(url,method,body);if(n===epoch&&dialog.open)await load(message);}catch(e){if(n===epoch)status(e.message);}finally{if(button.isConnected)button.disabled=false;}
 }
 function bind(host,d){
  host.querySelectorAll('[data-crm-case]').forEach(b=>b.onclick=()=>{appointmentId=b.dataset.crmCase;view='detail';load();});
  host.querySelector('[data-crm-back]')?.addEventListener('click',()=>{view='board';load();});
  host.querySelectorAll('[data-crm-stage]').forEach(b=>b.onclick=()=>{stage=stage===b.dataset.crmStage?'all':b.dataset.crmStage;cursor=null;displayKey='';load();});
  host.querySelector('[data-crm-search]')?.addEventListener('submit',e=>{e.preventDefault();query=e.currentTarget.elements.q.value;stage=e.currentTarget.elements.stage.value;cursor=null;displayKey='';load();});
  host.querySelector('[data-crm-next]')?.addEventListener('click',()=>{cursor=d.nextCursor;displayKey='';load();});
  const f=host.querySelector('[data-crm-card]');
  if(f&&!preview&&d.clinic.active)f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;change(f.querySelector('button'),path()+'/'+appointmentId,'PUT',{version:d.case.version,stage:f.elements.stage.value,assigneeId:f.elements.assigneeId.value||null,note:f.elements.note.value},'Карточка сохранена.');};
  const taskForm=host.querySelector('[data-crm-task-form]');
  if(taskForm){const requestId=crypto.randomUUID();taskForm.onsubmit=e=>{e.preventDefault();if(!taskForm.reportValidity())return;change(taskForm.querySelector('button'),path()+'/'+appointmentId+'/tasks','POST',{requestId,title:taskForm.elements.title.value,dueLocal:taskForm.elements.dueLocal.value,assigneeId:taskForm.elements.assigneeId.value||null},'Задача создана.');};}
  host.querySelectorAll('[data-crm-task]').forEach(b=>b.onclick=()=>change(b,path()+'/'+appointmentId+'/tasks/'+b.dataset.crmTask,'PATCH',{version:Number(b.dataset.version),state:b.dataset.next},'Задача обновлена.'));
  host.querySelectorAll('[data-crm-delete]').forEach(b=>b.onclick=()=>{if(confirm('Удалить эту организационную задачу?'))change(b,path()+'/'+appointmentId+'/tasks/'+b.dataset.crmDelete,'DELETE',{version:Number(b.dataset.version)},'Задача удалена.');});
 }
 function example(){return {clinic:{id:'example',name:'Пример клиники',active:true},counts:{new:1,contacted:1,waiting:0,booked:1,completed:0,cancelled:0},items:[{id:'example-1',name:'Пример пациента 1',phone:'+7 000 000 00 01',status:'requested',stage:'new',requestedDate:'2026-12-10',requestedTime:'10:00'},{id:'example-2',name:'Пример пациента 2',phone:'+7 000 000 00 02',status:'requested',stage:'contacted',requestedDate:'2026-12-10',requestedTime:'11:00',assigneeName:'Пример менеджера'},{id:'example-3',name:'Пример пациента 3',phone:'+7 000 000 00 03',status:'confirmed',stage:'booked',requestedDate:'2026-12-10',requestedTime:'12:00',confirmedDate:'2026-12-10',confirmedTime:'12:00'}],tasks:[{id:'sample-task',appointmentId:'example-2',title:'Согласовать время по телефону',dueAt:'2026-12-09T05:00:00Z',state:'open',name:'Пример пациента 2',version:0}],nextCursor:null};}
 function exampleDetail(id){const d=example(),a=d.items.find(a=>a.id===id)||d.items[0];return {clinic:d.clinic,appointment:a,case:{stage:a.stage,contactStage:a.stage==='contacted'?'contacted':'new',version:0,note:'Организационная заметка для примера.',assigneeId:null},managers:[],tasks:d.tasks.filter(t=>t.appointmentId===a.id),history:[]};}
 function open(id=null,isOwner=false){
  if(dialog?.open)return;displayKey='';owner=isOwner;clinicId=id||'';view=id?'board':'directory';preview=false;query='';stage='all';cursor=null;
  if(!dialog){dialog=document.createElement('dialog');dialog.id='clinic-crm-dialog';dialog.className='account-dialog clinic-desk-dialog crm-dialog';document.body.append(dialog);dialog.addEventListener('close',()=>{if(dialog.open)return;epoch++;dialog.replaceChildren();if(!document.querySelector('dialog[open]'))document.body.classList.remove('section-menu-open');});}
  dialog.innerHTML='<button class="control account-close" aria-label="Закрыть">×</button><h2 data-crm-title>CRM · Клиенты и задачи</h2><div class="actions"><button class="text-button" type="button" data-crm-refresh>Обновить</button>'+(owner?'<button class="text-button" type="button" data-crm-directory>Все клиники</button>':'')+'</div><p role="status" aria-live="polite" data-crm-status></p><div data-crm-body></div>';
  dialog.querySelector('.account-close').onclick=()=>dialog.close();dialog.querySelector('[data-crm-refresh]').onclick=()=>load();dialog.querySelector('[data-crm-directory]')?.addEventListener('click',()=>{view='directory';preview=false;load();});dialog.showModal();document.body.classList.add('section-menu-open');load();
 }
 function mount(){const target=document.querySelector('#account-content [data-owner-panel]')?.parentElement;if(target&&!target.querySelector('[data-crm-owner]')){const b=document.createElement('button');b.type='button';b.className='button secondary full';b.dataset.crmOwner='';b.textContent='CRM · Клиенты и задачи';target.append(b);}}
 document.addEventListener('click',e=>{const b=e.target.closest('[data-clinic-crm]');if(b)open(b.dataset.clinicCrm);if(e.target.closest('[data-crm-owner]'))open(null,true);});
 document.addEventListener('dental-account-logout',()=>dialog?.close());new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});window.CarevigateCrm={open};mount();
})();
