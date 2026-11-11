(() => {
 'use strict';
 const labels={users:'Пользователей',newUsers7d:'Новых за 7 дней',clinics:'Клиник в базе',appointments:'Заявок на приём',planInterests:'Выборов тарифа (не оплат)'};
 const statuses={requested:'Ожидают согласования',confirmed:'Подтверждены',cancelled:'Отменены',completed:'Завершены'};
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 async function load(host){
  host.replaceChildren(el('p','Загружаем сводку…'));host.closest('dialog')?.classList.add('owner-expanded');
  try{
   const r=await fetch('/api/owner/dashboard',{cache:'no-store'}),data=await r.json();if(!host.isConnected)return;if(!r.ok)throw Error(data.error||'Не удалось загрузить сводку.');
   host.replaceChildren(el('h3','Сводка проекта'));const metrics=el('div',undefined,'owner-metrics');
   for(const [key,label]of Object.entries(labels)){const card=el('article');card.append(el('strong',String(data.metrics[key])),el('span',label));metrics.append(card);}host.append(metrics);
   const statusList=el('ul',undefined,'owner-status-list');for(const row of data.appointmentStatuses||[])statusList.append(el('li',(statuses[row.status]||row.status)+': '+row.value));host.append(el('h3','Состояние заявок'),statusList.childElementCount?statusList:el('p','Заявок пока нет.'),el('p',data.revenueNote,'notice'));
   host.append(el('h3','Новые пользователи'));const users=el('ul',undefined,'owner-users');
   for(const user of data.recentUsers||[]){const item=el('li');item.append(el('strong',user.name||'Профиль ещё не заполнен'),el('small',(user.role==='doctor'?'Врач':user.role==='patient'?'Пациент':'Роль не выбрана')+' · '+new Date(user.createdAt).toLocaleDateString('ru-RU')));users.append(item);}host.append(users.childElementCount?users:el('p','Зарегистрированных пользователей пока нет.'));
   const integrations=el('ul',undefined,'owner-status-list');for(const [key,label]of Object.entries({database:'База аккаунтов',google:'Google · вход',telegram:'Telegram · вход',notificationTelegram:'Telegram · уведомления',notificationEmail:'Email · уведомления',maps:'Каталог 2GIS',payments:'Платежи'}))integrations.append(el('li',label+': '+(data.connections[key]?'настройки добавлены':'не подключено')));host.append(el('h3','Подключения'),integrations,el('p','Наличие настроек не заменяет проверку реального запроса. Выбранный тариф не считается оплатой.','small'));
   const actions=el('div',undefined,'actions');const refresh=el('button','Обновить','button secondary');refresh.type='button';refresh.onclick=()=>load(host);const report=el('button','Скачать сводку','button secondary');report.type='button';report.onclick=()=>{const text=['Dental X AI — административная сводка',new Date().toLocaleString('ru-RU'),...Object.entries(labels).map(([k,v])=>v+': '+data.metrics[k]),data.revenueNote].join('\n');const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=el('a');a.href=url;a.download='Dental-X-AI-owner-summary.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};actions.append(refresh,report);host.append(actions);
   if(!host.parentElement.querySelector('[data-real-owner]')){const clinic=el('button','Клиники и заявки пациентов','button');clinic.type='button';clinic.dataset.realOwner='';host.append(clinic);}
   const setup=el('a','Врачи и настройка Telegram / email','button secondary');setup.href='/downloads/Dental-X-AI-clinical-guide.html';setup.target='_blank';setup.rel='noopener';host.append(setup);
   const deck=el('a','Презентация проекта · PDF','button secondary');deck.href='/downloads/Dental-X-AI-presentation.pdf';deck.target='_blank';deck.rel='noopener';host.append(deck);
  }catch(error){if(host.isConnected){host.replaceChildren(el('p',error.message));const retry=el('button','Повторить','button secondary');retry.type='button';retry.onclick=()=>load(host);host.append(retry);}}
 }
 function mount(){for(const host of document.querySelectorAll('[data-owner-dashboard]:not([data-loaded])')){host.dataset.loaded='true';host.className='owner-overview';load(host);}}
 new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});mount();
})();
