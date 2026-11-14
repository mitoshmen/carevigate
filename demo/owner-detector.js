(() => {
 'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const metric=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(n*100)+'%':'нет оценки';
 function mount(host){
  if(host.querySelector('[data-owner-detector]'))return;
  const section=el('details',undefined,'owner-detector');section.dataset.ownerDetector='';
  section.append(el('summary','Собственный детектор · исследовательский просмотр'));
  const content=el('div');section.append(content);host.append(section);let loaded=false,epoch=0,controller,release=()=>{};
  section.addEventListener('toggle',async()=>{
   if(!section.open){release();return;}if(loaded)return;loaded=true;content.replaceChildren(el('p','Проверяем модель…'));
   try{const r=await fetch('/api/owner/detector',{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||'Войдите как владелец.');if(!section.isConnected)return;
    content.replaceChildren(el('p','Только техническое исследование на обезличенных панорамных снимках. Модель не проверена клинически. Ошибки и пропуски ожидаемы; не используйте результат для решений о здоровье.','notice'));
    if(!data.available){content.append(el('p','Веса ещё обучаются или не прошли техническую проверку.'));return;}
    const guide=el('a','Отчёт об обучении и лицензиях');guide.href='/downloads/Dental-X-AI-own-detector.html';guide.target='_blank';guide.rel='noopener';content.append(guide);
    content.append(el('h4',data.model));const test=data.heldOutTest?.classes?.suspected_caries;
    content.append(el('p','Отложенный тест: '+(data.heldOutTest?.images??'—')+' снимков; precision '+metric(test?.precision)+', recall '+metric(test?.recall)+'. Это метрики рамок при IoU 0,5 на одном наборе, не вероятность болезни и не независимая клиническая проверка.','small'));
    content.append(el('p','Обучение: '+data.trainingEpochs+' эпох. Класс: подозрительная область кариеса. Импланты не распознаются.','small'));
    if(data.source?.source){const a=el('a','Источник данных · CC BY 4.0');a.href='https://doi.org/10.17632/rtt726b26d.3';a.target='_blank';a.rel='noopener noreferrer';content.append(a);}
    const form=el('form'),label=el('label','Обезличенный панорамный снимок'),file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.required=true;label.append(file);
    const checkLabel=el('label',undefined,'od-consent'),check=el('input');check.type='checkbox';check.required=true;checkLabel.append(check,document.createTextNode('Разрешаю временную обработку на сервере. Удалены ФИО и другие идентификаторы. Понимаю, что это исследовательский результат, непригодный для решений о здоровье.'));
    const submit=el('button','Проверить исследовательскую модель','button secondary');submit.type='submit';const clear=el('button','Очистить снимок и результат','button secondary');clear.type='button';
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
      const response=await fetch('/api/owner/detector/preview',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',signal:localController.signal,body:JSON.stringify({kind:'panoramic',consent:true,acknowledgeResearch:true,imageBase64:base64})});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Не удалось выполнить проверку.');if(requestEpoch!==epoch||!section.isConnected)return;
      if(result.clinicalValidation!==false||result.publicDeploymentApproved!==false)throw Error('Некорректный исследовательский ответ.');
      if(!Number.isFinite(result.width)||!Number.isFinite(result.height)||result.width<1||result.height<1)throw Error('Некорректный размер результата.');
      const rows=Array.isArray(result.detections)?result.detections.slice(0,30):[];
      for(const row of rows){if(row.label!=='suspected_caries'||![row.x1,row.x2,row.y1,row.y2,row.conf].every(Number.isFinite))continue;const sx=canvas.width/result.width,sy=canvas.height/result.height;if(row.x1<0||row.y1<0||row.x2>result.width||row.y2>result.height||row.x2<=row.x1||row.y2<=row.y1)continue;ctx.strokeStyle='#ffb74d';ctx.lineWidth=Math.max(2,canvas.width/350);ctx.strokeRect(row.x1*sx,row.y1*sy,(row.x2-row.x1)*sx,(row.y2-row.y1)*sy);}
      canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Исследовательские кандидаты модели, не подтверждённые находки');output.append(canvas,el('p',result.disclaimer,'notice'),el('p',rows.length?'Оранжевые рамки — неподтверждённые кандидаты модели.':'Модель не выдала рамок. Это не исключает кариес или другие проблемы.'));status.textContent='Исследовательская проверка завершена. Снимок не сохранён в аккаунте.';
     }catch(error){if(requestEpoch===epoch&&section.isConnected)status.textContent=error.name==='AbortError'?'Проверка отменена или превышено время ожидания.':error.message;}
     finally{clearTimeout(timer);bitmap?.close();if(requestEpoch===epoch)submit.disabled=false;}
    };
   }catch(error){loaded=false;if(section.isConnected)content.replaceChildren(el('p',error.message));}
  });
 }
 window.DentalOwnerDetector=Object.freeze({mount});
})();
