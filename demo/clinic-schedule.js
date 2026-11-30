(() => {
 'use strict';
 let dialog,epoch=0,draft,clinicId,owner;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const days=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
 const url=()=>`${owner?'/api/owner/clinic-desk':'/api/clinic-desk'}/${encodeURIComponent(clinicId)}/schedule`;
 async function api(method='GET',body){const r=await fetch(url(),{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Не удалось сохранить расписание.');return d;}
 function read(){
  const f=dialog.querySelector('form');if(!f)return;
  draft.providers=draft.providers.map(p=>{const h=f.querySelector(`[data-schedule-provider="${p.id}"]`);return {...p,name:h.querySelector('[name=name]').value,active:h.querySelector('[name=active]').checked,days:[...h.querySelectorAll('[name=day]:checked')].map(x=>Number(x.value)),start:h.querySelector('[name=start]').value,end:h.querySelector('[name=end]').value,breakStart:h.querySelector('[name=breakStart]').value||null,breakEnd:h.querySelector('[name=breakEnd]').value||null};});
  draft.services=draft.services.map(s=>{const h=f.querySelector(`[data-schedule-service="${s.id}"]`);return {...s,name:h.querySelector('[name=name]').value,active:h.querySelector('[name=active]').checked,durationMinutes:Number(h.querySelector('[name=duration]').value)};});
 }
 function render(){
  const host=dialog.querySelector('[data-schedule-body]');
  host.innerHTML=`<p>Рабочие часы по Алматы (UTC+5). Услуга должна целиком помещаться в смену без пересечения перерыва и других приёмов этого врача.</p><p class="small">Это расписание внутри Carevigate. Записи из других систем нужно учитывать отдельно. Добавление врача здесь не подтверждает его медицинскую квалификацию и не выдаёт доступ к документам.</p><form><h3>Врачи и рабочие часы</h3>${draft.providers.map(p=>`<fieldset class="desk-card" data-schedule-provider="${p.id}"><legend>Врач</legend><label>Имя / обозначение врача<input class="input" name="name" required maxlength="100" value="${esc(p.name)}"></label><label class="check-row"><input type="checkbox" name="active" ${p.active?'checked':''}><span>Принимает записи</span></label><div class="actions">${days.map((d,i)=>`<label class="check-row"><input type="checkbox" name="day" value="${i}" ${p.days.includes(i)?'checked':''}><span>${d}</span></label>`).join('')}</div><div class="desk-form-grid"><label>Начало смены<input class="input" type="time" name="start" value="${esc(p.start)}" required></label><label>Конец смены<input class="input" type="time" name="end" value="${esc(p.end)}" required></label><label>Перерыв с<input class="input" type="time" name="breakStart" value="${esc(p.breakStart||'')}"></label><label>Перерыв до<input class="input" type="time" name="breakEnd" value="${esc(p.breakEnd||'')}"></label></div></fieldset>`).join('')||'<p>Врачи пока не добавлены.</p>'}<button class="button secondary" type="button" data-schedule-add="provider">Добавить врача</button><h3>Услуги и длительность</h3>${draft.services.map(s=>`<fieldset class="desk-card" data-schedule-service="${s.id}"><legend>Услуга</legend><label>Название<input class="input" name="name" value="${esc(s.name)}" required maxlength="100"></label><label>Длительность, минут<input class="input" type="number" name="duration" min="5" max="180" step="1" value="${s.durationMinutes}" required></label><label class="check-row"><input type="checkbox" name="active" ${s.active?'checked':''}><span>Доступна для записи</span></label></fieldset>`).join('')||'<p>Услуги пока не добавлены.</p>'}<button class="button secondary" type="button" data-schedule-add="service">Добавить услугу</button><p class="small">Чтобы приостановить врача или услугу, снимите отметку доступности. Изменения, нарушающие будущие подтверждённые визиты, сервер отклонит: сначала согласуйте переносы.</p><button class="button" type="submit">Сохранить расписание</button></form>`;
  host.querySelectorAll('[data-schedule-add]').forEach(b=>b.onclick=()=>{
   read();const id=crypto.randomUUID();if(b.dataset.scheduleAdd==='provider'){if(draft.providers.length>=40)return;draft.providers.push({id,name:'',active:true,days:[1,2,3,4,5],start:'09:00',end:'18:00',breakStart:'13:00',breakEnd:'14:00'});}else{if(draft.services.length>=40)return;draft.services.push({id,name:'',active:true,durationMinutes:30});}render();
  });
  host.querySelector('form').onsubmit=async e=>{
   e.preventDefault();const f=e.currentTarget;if(!f.reportValidity())return;read();const b=f.querySelector('[type=submit]'),n=epoch;b.disabled=true;
   try{await api('PUT',draft);if(n!==epoch)return;dialog.querySelector('[data-schedule-status]').textContent='Расписание сохранено. Новые подтверждения будут проверяться по этим часам.';document.dispatchEvent(new CustomEvent('carevigate-schedule-updated',{detail:{clinicId}}));}
   catch(e){if(n===epoch)dialog.querySelector('[data-schedule-status]').textContent=e.message;}finally{if(b.isConnected)b.disabled=false;}
  };
 }
 async function open(id,isOwner=false){
  if(dialog?.open)return;clinicId=id;owner=isOwner;const n=++epoch;
  if(!dialog){dialog=document.createElement('dialog');dialog.id='clinic-schedule-dialog';dialog.className='account-dialog clinic-desk-dialog';document.body.append(dialog);dialog.addEventListener('close',()=>{if(!dialog.open){epoch++;dialog.replaceChildren();if(!document.querySelector('dialog[open]'))document.body.classList.remove('section-menu-open');}});}
  dialog.innerHTML='<button class="control account-close" aria-label="Закрыть">×</button><h2>Расписание клиники</h2><p role="status" aria-live="polite" data-schedule-status></p><div data-schedule-body>Загрузка…</div>';
  dialog.querySelector('.account-close').onclick=()=>dialog.close();dialog.showModal();document.body.classList.add('section-menu-open');
  try{const d=await api();if(n!==epoch||!dialog.open)return;draft=d.configuration||{providers:[],services:[]};render();}catch(e){if(n===epoch)dialog.querySelector('[data-schedule-body]').textContent=e.message;}
 }
 document.addEventListener('dental-account-logout',()=>dialog?.close());
 window.CarevigateSchedule={open};
})();
