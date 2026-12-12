(() => {
 'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const classes=Object.freeze({suspected_caries:{caption:'Кариес?',title:'Подозрение на кариес',color:'#b91c1c',css:'od-caries'},implant:{caption:'Имплант',title:'Возможный имплант',color:'#166534',css:'od-implant'},crown:{caption:'Коронка',title:'Возможная коронка',color:'#7c3aed',css:'od-crown'},filling:{caption:'Пломба',title:'Возможная пломба',color:'#2563eb',css:'od-filling'},root_canal_treatment:{caption:'Каналы',title:'Признаки лечения каналов',color:'#b45309',css:'od-root-canal'},impacted_wisdom_tooth:{caption:'Зуб мудрости',title:'Возможный ретинированный зуб мудрости',color:'#0f766e',css:'od-wisdom'}});
 const metric=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(n*100)+'%':'нет оценки';
 function mount(host,options={}){
  const user=options.audience==='user',endpoint=user?'/api/dental/detector':'/api/owner/detector';
  if(host.querySelector('[data-owner-detector]'))return;
  const section=el('details',undefined,'owner-detector');section.dataset.ownerDetector='';
  section.dataset.detectorAudience=user?'user':'owner';section.append(el('summary',user?'Рамки на панорамном снимке · экспериментально':'Рентген · ИИ-разметка · только владелец, ждём ответа Минздрава РК'));
  const content=el('div');section.append(content);host.append(section);let loaded=false,epoch=0,controller,release=()=>{};
  section.addEventListener('toggle',async()=>{
   if(!section.open){release();return;}if(loaded)return;loaded=true;content.replaceChildren(el('p','Проверяем модель…'));
   try{const r=await fetch(endpoint,{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||(user?'Войдите в аккаунт.':'Войдите как владелец.'));if(!section.isConnected)return;
    content.replaceChildren(el('p','Только техническое исследование на обезличенных панорамных снимках. Модель не проверена клинически. Ошибки и пропуски ожидаемы; не используйте результат для решений о здоровье.','notice'));
    if(!data.available){content.append(el('p','Веса ещё обучаются или не прошли техническую проверку.'));return;}
    const guide=el('a',user?'Ограничения и результаты проверки':'Отчёт об обучении и лицензиях');guide.href=data.additionalModels?.length?'/downloads/Dental-X-AI-implant-training.html':data.evaluationProtocol?'/downloads/Dental-X-AI-detector-expansion.html':'/downloads/Dental-X-AI-own-detector.html';guide.target='_blank';guide.rel='noopener';content.append(guide);const modelReview=el('a','Проверка GitHub-моделей и лицензий');modelReview.href='/downloads/Dental-X-AI-model-review.html';modelReview.target='_blank';modelReview.rel='noopener';if(!user)content.append(modelReview);
    const latest=el('a','Последнее обучение и ограничения выпуска · 30.11.2026');latest.href='/downloads/Carevigate-xray-review.html';latest.target='_blank';latest.rel='noopener';content.append(latest);
    content.append(el('h4',user?'Автоматические метки на панорамном снимке':data.model));const test=data.heldOutTest?.classes?.suspected_caries;
    const missed=Number.isFinite(test?.fn)?test.fn:null,total=missed!==null&&Number.isFinite(test?.tp)?missed+test.tp:null;
    content.querySelector('.notice').textContent='Детекторы не проверены клинически.'+(total?' Детектор кариеса пропустил '+missed+' из '+total+' размеченных областей кариеса.':'')+' Это тест разработки, а не готовый анализ снимка. Не используйте результат для решений о здоровье.';
    content.append(el('p','Кариес · фиксированная проверочная выборка: '+(data.heldOutTest?.images??'—')+' снимков; precision '+metric(test?.precision)+', recall '+metric(test?.recall)+'. Это метрики рамок при IoU 0,5, не вероятность болезни и не независимая клиническая проверка. '+(data.evaluationProtocol||'Набор уже использовался для предыдущей версии.'),'small'));
    const supported=new Set(Array.isArray(data.classes)?data.classes:['suspected_caries']);
    if(!user)content.append(el('p','Эпох в последнем запуске детектора кариеса: '+data.trainingEpochs+'. '+(supported.has('implant')?'Имплант — отдельный обученный класс.':'Импланты этой моделью не распознаются.'),'small'));
    for(const model of Array.isArray(data.additionalModels)?data.additionalModels:[]){const details=el('details',undefined,'od-metrics');details.append(el('summary','Качество имплантов и реставраций'));details.append(el('p','Отложенная проверка: '+(model.heldOutTest?.images??'—')+' снимков. Это не независимая клиническая проверка. Эпох в запуске: '+(model.trainingEpochs??'—')+'.','small'));const metrics=el('ul');for(const key of Array.isArray(model.classes)?model.classes:[]){const type=classes[key],row=model.heldOutTest?.classes?.[key];if(!type||!row)continue;metrics.append(el('li',type.title+': precision '+metric(row.precision)+', recall '+metric(row.recall)+'. Пропуски: '+(Number.isFinite(row.fn)?row.fn:'—')+'.'));}details.append(metrics);content.append(details);}
    const references=[...(Array.isArray(data.source?.sources)?data.source.sources:[data.source]),...(Array.isArray(data.additionalModels)?data.additionalModels.map(m=>m.source):[])];
    if(!user)for(const ref of references){if(!ref?.source)continue;let url;try{url=new URL(ref.source);}catch{continue;}if(url.protocol!=='https:'||url.hostname!=='doi.org')continue;const a=el('a','Источник данных · CC BY 4.0 · '+url.pathname.slice(1));a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';content.append(a);}
    const form=el('form'),label=el('label','Обезличенный панорамный снимок'),file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.required=true;label.append(file);
    const checkLabel=el('label',undefined,'od-consent'),check=el('input');check.type='checkbox';check.required=true;checkLabel.append(check,document.createTextNode('Разрешаю временную обработку на сервере. Удалены ФИО и другие идентификаторы. Понимаю, что это исследовательский результат, непригодный для решений о здоровье.'));
    const submit=el('button',user?'Показать рамки':'Проверить исследовательскую модель','button secondary');submit.type='submit';const clear=el('button','Очистить снимок и результат','button secondary');clear.type='button';
    const status=el('p');status.setAttribute('role','status');const output=el('div',undefined,'od-output');form.append(label,checkLabel,submit,clear,status,output);content.append(form);
    const reset=()=>{epoch++;controller?.abort();file.value='';output.replaceChildren();status.textContent='';submit.disabled=false;};
    release=reset;host.closest('dialog')?.addEventListener('close',reset);
    const unmount=new MutationObserver(()=>{if(!section.isConnected){reset();unmount.disconnect();host.closest('dialog')?.removeEventListener('close',reset);document.removeEventListener('dental-account-logout',cleanup);}});unmount.observe(document.body,{childList:true,subtree:true});
    clear.onclick=reset;file.onchange=()=>{epoch++;controller?.abort();output.replaceChildren();status.textContent='';submit.disabled=false;};
    const cleanup=()=>{reset();document.removeEventListener('dental-account-logout',cleanup);};document.addEventListener('dental-account-logout',cleanup,{once:true});
    form.onsubmit=async e=>{
     e.preventDefault();if(!check.checked||!file.files?.[0])return;const source=file.files[0];const requestEpoch=++epoch;controller?.abort();controller=new AbortController();const localController=controller;let bitmap;
     output.replaceChildren();submit.disabled=true;status.textContent='Обработка…';const timer=setTimeout(()=>localController.abort(),50000);
     try{
      if(source.size>12*1024*1024||!['image/jpeg','image/png','image/webp'].includes(source.type))throw Error('Выберите JPG, PNG или WebP до 12 МБ.');
      bitmap=await createImageBitmap(source);if(bitmap.width*bitmap.height>12000000||Math.min(bitmap.width,bitmap.height)<64)throw Error('Нужно изображение от 64 пикселей до 12 Мп.');
      const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));const canvas=el('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();bitmap=null;
      const base64=canvas.toDataURL('image/jpeg',.85).split(',')[1];if(base64.length>900000)throw Error('Уменьшите размер снимка.');
      if(requestEpoch!==epoch||!section.isConnected)return;
      const response=await fetch(endpoint+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',signal:localController.signal,body:JSON.stringify({kind:'panoramic',consent:true,acknowledgeResearch:true,imageBase64:base64})});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Не удалось выполнить проверку.');if(requestEpoch!==epoch||!section.isConnected)return;
      if(result.clinicalValidation!==false||result.publicDeploymentApproved!==false)throw Error('Некорректный исследовательский ответ.');
      if(!Number.isFinite(result.width)||!Number.isFinite(result.height)||result.width<1||result.height<1)throw Error('Некорректный размер результата.');
      if(!Array.isArray(result.detections))throw Error('Сервер вернул некорректный результат модели.');
      if(result.medicalReleaseReady===true)throw Error('Некорректный статус исследовательской модели.');
      const rows=result.detections.slice(0,60).filter(row=>Object.hasOwn(classes,row.label)&&supported.has(row.label)&&[row.x1,row.x2,row.y1,row.y2,row.conf].every(Number.isFinite)&&row.conf>=0&&row.conf<=1&&row.x1>=0&&row.y1>=0&&row.x2<=result.width&&row.y2<=result.height&&row.x2>row.x1&&row.y2>row.y1);
      if(result.detections.length&&!rows.length)throw Error('Сервер вернул метки, но интерфейс не смог их отобразить. Это ошибка совместимости, а не пустой результат модели.');
      const sx=canvas.width/result.width,sy=canvas.height/result.height;
      const visibleWidth=Math.max(180,Math.min(canvas.width,output.clientWidth||form.clientWidth||innerWidth-80)),labelScale=canvas.width/visibleWidth;
      const list=el('ol',undefined,'od-findings');
      for(const [index,row]of rows.entries()){
       const type=classes[row.label],x=row.x1*sx,y=row.y1*sy,w=(row.x2-row.x1)*sx,h=(row.y2-row.y1)*sy;
       ctx.save();ctx.fillStyle=type.color;ctx.globalAlpha=.13;ctx.fillRect(x,y,w,h);ctx.restore();ctx.strokeStyle=type.color;ctx.lineWidth=Math.max(2,2*labelScale);ctx.strokeRect(x,y,w,h);
       const text=(index+1)+'. '+(type.caption||type.title),font=Math.max(11,Math.round(12*labelScale)),padding=Math.max(4,4*labelScale);ctx.font='600 '+font+'px system-ui';const labelWidth=Math.min(canvas.width,ctx.measureText(text).width+padding*2),labelHeight=font+padding*2;const labelX=Math.min(Math.max(0,x),Math.max(0,canvas.width-labelWidth)),labelY=Math.max(0,Math.min(canvas.height-labelHeight,y+h+4*labelScale));ctx.fillStyle=type.color;ctx.fillRect(labelX,labelY,labelWidth,labelHeight);ctx.fillStyle='#fff';ctx.fillText(text,labelX+padding,labelY+font+2,Math.max(1,labelWidth-padding*2));
       const item=el('li',undefined,type.css);item.dataset.findingClass=row.label;item.append(el('strong',type.title),el('span','Неподтверждённый кандидат модели. Рамка — примерная область, не точная граница.'));list.append(item);
      }
      const legend=el('div',undefined,'od-legend');legend.setAttribute('aria-label','Расшифровка цветов');
      for(const [key,type]of Object.entries(classes).filter(([key])=>rows.some(row=>row.label===key))){
       const item=el('span',undefined,'od-legend-item '+type.css);const dot=el('span',undefined,'od-swatch');dot.setAttribute('aria-hidden','true');item.append(dot,document.createTextNode(type.title));legend.append(item);
      }
      canvas.setAttribute('role','img');
      if(rows.length){
       canvas.setAttribute('aria-label','Пронумерованные неподтверждённые кандидаты модели; описание под снимком');
       output.append(canvas,legend,el('p','Цвет обозначает тип кандидата, а не тяжесть заболевания или подтверждение диагноза.','small'),list,el('p',result.disclaimer,'notice'));
       status.textContent='Модель выдала '+rows.length+' неподтверждённых меток. Снимок не сохранён в аккаунте.';
      }else{
       canvas.setAttribute('aria-label','Исходный снимок без меток модели');
       const empty=el('section',undefined,'od-empty notice');empty.dataset.emptyDetection='';
       empty.append(el('h4','Результат: 0 меток'),el('p','На этом снимке модель не выделила ни одной области. Это не подтверждает отсутствие кариеса: модель может пропускать изменения. '+(supported.has('implant')?'Импланты и другие объекты тоже могут быть пропущены.':'Импланты эта версия не распознаёт.')));
       output.append(canvas,empty);status.textContent='Результат модели: 0 меток. Распознавание на этом снимке не подтверждено.';
      }
      const versions=Array.isArray(result.modelVersions)?result.modelVersions.filter(v=>typeof v.sha256==='string'&&/^[a-f0-9]{64}$/.test(v.sha256)):[];
      if(versions.length){const provenance=el('details',undefined,'od-metrics');provenance.append(el('summary','Версии моделей для проверки результата'));provenance.append(el('p','Снимок должен оценить стоматолог. Эти версии — исследовательские, без клинического допуска.','small'));for(const version of versions)provenance.append(el('p',String(version.architecture||'Модель')+' · SHA-256 '+version.sha256,'small'));output.append(provenance);}
     }catch(error){if(requestEpoch===epoch&&section.isConnected)status.textContent=error.name==='AbortError'?'Проверка отменена или превышено время ожидания.':error.message;}
     finally{clearTimeout(timer);bitmap?.close();if(requestEpoch===epoch)submit.disabled=false;}
    };
   }catch(error){loaded=false;if(section.isConnected){content.replaceChildren(el('p',error.message));if(user){const login=el('button','Войти в аккаунт','button');login.type='button';login.onclick=()=>{section.closest('dialog')?.close();window.DentalAccount?.open();};content.append(login);}}}
  });
 }
 function openUser(){let dialog=document.getElementById('user-detector-dialog');if(dialog?.open)return;if(dialog)dialog.remove();dialog=el('dialog');dialog.id='user-detector-dialog';dialog.setAttribute('aria-label','Экспериментальная разметка панорамного снимка');const heading=el('header',undefined,'image-review-heading');heading.append(el('h2','Рамки на рентгене'));const close=el('button','×','icon-button');close.type='button';close.setAttribute('aria-label','Закрыть');close.onclick=()=>dialog.close();heading.append(close);dialog.append(heading);const host=el('div');dialog.append(host);document.body.append(dialog);mount(host,{audience:'user'});dialog.addEventListener('close',()=>{const details=host.querySelector('details');if(details)details.open=false;},{once:true});dialog.showModal();host.querySelector('details').open=true;}
 document.addEventListener('click',event=>{if(event.target.closest('[data-user-detector]')){document.getElementById('image-review-dialog')?.close();openUser();}});
 window.DentalOwnerDetector=Object.freeze({mount});window.DentalExperimentalDetector=Object.freeze({open:openUser});
})();
