(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const words = (ru,en,kk) => ({ru,en,kk})[window.DentalDemo?.getState().lang || 'ru'] || ru;
  const exampleMap={
    nodes:[
      {id:'entry',label:'Вход',floor:1,x:50,y:91,kind:'entrance'},
      {id:'desk',label:'Регистратура',floor:1,x:50,y:73,kind:'reception'},
      {id:'hall1',label:'Главный коридор',floor:1,x:50,y:50,kind:'corridor'},
      {id:'lift1',label:'Лифт · 1 этаж',floor:1,x:85,y:50,kind:'lift'},
      {id:'stairs1',label:'Лестница · 1 этаж',floor:1,x:14,y:50,kind:'stairs'},
      {id:'lift2',label:'Лифт · 2 этаж',floor:2,x:85,y:50,kind:'lift'},
      {id:'stairs2',label:'Лестница · 2 этаж',floor:2,x:14,y:50,kind:'stairs'},
      {id:'hall2',label:'Коридор · 2 этаж',floor:2,x:50,y:50,kind:'corridor'},
      {id:'door201',label:'Вход в кабинет 201',floor:2,x:26,y:50,kind:'corridor'},
      {id:'room',label:'Кабинет 201',floor:2,x:26,y:25,kind:'room'},
      {id:'door202',label:'Вход в кабинет 202',floor:2,x:70,y:50,kind:'corridor'},
      {id:'room202',label:'Кабинет 202',floor:2,x:70,y:25,kind:'room'},
    ],
    edges:[['entry','desk',12],['desk','hall1',15],['hall1','lift1',22],['hall1','stairs1',18,true],['lift1','lift2',5],['stairs1','stairs2',4,true],['lift2','hall2',22],['stairs2','door201',8,true],['door201','hall2',12],['door201','room',12],['hall2','door202',10],['door202','room202',12]].map(([from,to,meters,stairs])=>({from,to,meters,stairs:!!stairs})),
    areas:[
      {floor:1,x:6,y:6,w:34,h:31,label:'Зона ожидания',tone:'mint'},
      {floor:1,x:58,y:64,w:35,h:22,label:'Регистратура',tone:'blue'},
      {floor:1,x:58,y:6,w:35,h:31,label:'Консультации',tone:'lavender'},
      {floor:2,x:8,y:6,w:36,h:31,label:'201',tone:'mint',door:26},
      {floor:2,x:54,y:6,w:36,h:31,label:'202',tone:'lavender',door:70},
      {floor:2,x:8,y:64,w:36,h:23,label:'Ожидание',tone:'blue'},
      {floor:2,x:57,y:64,w:33,h:23,label:'Служебная зона',tone:'neutral'},
    ],
  };
  const referenceMap={
    source:{name:'Forth Valley Royal Hospital · Шотландия',url:'https://nhsforthvalley.com/wp-content/uploads/2014/02/FVRH-Map-Ground-Floor.pdf'},
    nodes:[
      {id:'entry',label:'Главный вход / Main entrance',floor:0,x:75,y:35,kind:'entrance'},
      {id:'hall',label:'Центральный холл',floor:0,x:57,y:39,kind:'corridor'},
      {id:'pharmacy',label:'Аптека / Pharmacy',floor:0,x:69,y:9,kind:'room'},
      {id:'north',label:'Северная часть коридора',floor:0,x:62,y:27,kind:'corridor'},
      {id:'oncology',label:'Онкология / Oncology',floor:0,x:46,y:23,kind:'room'},
      {id:'outpatients',label:'Поликлинический приём / Outpatients',floor:0,x:65,y:54,kind:'room'},
      {id:'south',label:'Южная часть коридора',floor:0,x:41,y:63,kind:'corridor'},
      {id:'xray',label:'Рентген / X-Ray',floor:0,x:59,y:70,kind:'room'},
    ],
    edges:[['entry','hall'],['hall','north'],['north','pharmacy'],['north','oncology'],['hall','outpatients'],['hall','south'],['south','xray']].map(([from,to])=>({from,to,meters:1,stairs:false})),
  };
  function navigatorShell(){return `<section class="cv-navigator cv-navigation-v2" data-cv-navigator><div class="cv-nav-toolbar"><div><span class="eyebrow">${words('ВАШ МАРШРУТ','YOUR ROUTE','СІЗДІҢ БАҒЫТЫҢЫЗ')}</span><h3 data-cv-goal></h3></div><div class="cv-view-switch" role="group" aria-label="Вид карты"><button type="button" data-cv-view="2d" aria-pressed="true">2D · ${words('План','Plan','Жоспар')}</button><button type="button" data-cv-view="3d" aria-pressed="false">3D · ${words('Объём','Spatial','Көлем')}</button></div></div><div class="cv-nav-body"><div class="cv-map-workspace"><div class="cv-map-top"><div data-cv-floors role="group" aria-label="Этаж"></div><div data-cv-camera class="cv-camera-controls" hidden><button type="button" data-cv-rotate="-30" aria-label="Повернуть влево">↶</button><button type="button" data-cv-rotate="30" aria-label="Повернуть вправо">↷</button><button type="button" data-cv-zoom="0.2" aria-label="Увеличить">＋</button><button type="button" data-cv-zoom="-0.2" aria-label="Уменьшить">−</button></div></div><div data-cv-scene></div><div class="cv-map-legend"><span><i class="cv-dot here"></i>${words('Вы здесь','You are here','Сіз осындасыз')}</span><span><i class="cv-dot goal"></i>${words('Кабинет','Destination','Кабинет')}</span><span><i class="cv-legend-path"></i>${words('Путь','Route','Жол')}</span></div><p class="small" data-cv-map-hint></p><p role="status" class="small" data-cv-render-status></p></div><aside class="cv-guidance"><div class="cv-step-card" aria-live="polite" data-cv-step></div><div class="cv-step-actions"><button type="button" class="button" data-cv-next>${words('Я у ориентира · далее','At the landmark · next','Бағдарға жеттім · әрі қарай')}</button><button type="button" class="button secondary" data-cv-prev>${words('Предыдущий шаг','Previous step','Алдыңғы қадам')}</button><button type="button" class="button secondary" data-cv-speak aria-pressed="false">${words('Голосовые подсказки','Voice guidance','Дауыстық нұсқау')}</button></div><button type="button" class="text-button" data-cv-show-map>Показать карту</button><p class="small" data-cv-voice-status role="status"></p><p class="small">${words('Отмечайте пройденный шаг сами. Положение внутри здания не отслеживается.','Mark your progress yourself. Your indoor location is not tracked.','Қадамды өзіңіз белгілеңіз. Ішкі орналасу бақыланбайды.')}</p></aside></div></section>`;}
  function mountNavigator(host,map,route,preview){
    const root=host.querySelector('[data-cv-navigator]');if(!root)return;
    let step=0,view='2d',floor=route.nodes[0].floor,angle=-35,zoom=1,voice=false,renderer=null;
    const floors=[...new Set(map.nodes.map(n=>n.floor))].sort((a,b)=>a-b),path=route.nodes.map(n=>n.id),goal=route.nodes.at(-1),scene=root.querySelector('[data-cv-scene]');
    const short=n=>n.kind==='lift'?'Лифт':n.kind==='stairs'?'Лестница':n.kind==='reception'?'Стойка регистрации':n.label.split(' / ')[0];
    const xy=n=>({x:n.x*5,y:n.y*5});
    const line=(a,b,cls)=>`<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    const chosen=(a,b)=>path.some((id,i)=>(id===a&&path[i+1]===b)||(id===b&&path[i+1]===a));
    function directions(){const current=route.nodes[step],next=route.nodes[step+1];if(!next)return {current,title:words('Вы у цели','You have arrived','Мақсатқа жеттіңіз'),instruction:words('Сверьте номер кабинета и время записи.','Check your room number and appointment time.','Кабинет пен қабылдау уақытын тексеріңіз.')};return {current,title:short(next),instruction:next.floor!==current.floor?(next.kind==='lift'?words('Поднимитесь на лифте на этаж ','Take the lift to floor ','Лифтпен қабатқа көтеріліңіз: '):words('Перейдите по лестнице на этаж ','Take the stairs to floor ','Баспалдақпен қабатқа өтіңіз: '))+next.floor:words('Следуйте по синей линии к следующему ориентиру.','Follow the blue line to the next landmark.','Көк сызықпен келесі бағдарға өтіңіз.')};}
    function chooseDestination(id){const f=host.closest('#eq-content').querySelector('[data-eq-map-form]');f.elements.from.value=route.nodes[step].id;f.elements.to.value=id;f.requestSubmit();const target=host.querySelector('[data-cv-dest="'+CSS.escape(id)+'"]');(target||f.elements.to).focus({preventScroll:true});}
    function plan(){
      let content='<rect class="cv-plan-base" x="5" y="5" width="490" height="490" rx="12"/>';
      for(const area of (map.areas||[]).filter(a=>a.floor===floor)){
        content+=`<rect class="cv-room-floor cv-room-${area.tone}" x="${area.x*5}" y="${area.y*5}" width="${area.w*5}" height="${area.h*5}" rx="3"/>`;
        const words=area.label.split(' '),lines=area.label.length>12&&words.length>1?[words.slice(0,-1).join(' '),words.at(-1)]:[area.label],x=(area.x+area.w/2)*5,y=(area.y+area.h/2)*5;
        content+=`<text class="cv-room-name" text-anchor="middle" x="${x}" y="${y-(lines.length-1)*10}">${lines.map((t,i)=>`<tspan x="${x}" dy="${i?23:0}">${esc(t)}</tspan>`).join('')}</text>`;
        if(area.door)content+=line({x:(area.door-4)*5,y:(area.y+area.h)*5},{x:(area.door+4)*5,y:(area.y+area.h)*5},'cv-plan-door');
      }
      for(const e of map.edges){const a=map.nodes.find(n=>n.id===e.from),b=map.nodes.find(n=>n.id===e.to);if(a.floor!==floor||b.floor!==floor)continue;content+=line(xy(a),xy(b),e.closed?'cv-closed':chosen(e.from,e.to)?'cv-active-path':'cv-hall');}
      for(const n of map.nodes.filter(n=>n.floor===floor&&(n.kind!=='corridor'||n.id===route.nodes[step].id))){const p=xy(n),current=n.id===route.nodes[step].id,target=n.id===goal.id;content+=`<g role="button" tabindex="0" data-cv-dest="${esc(n.id)}" aria-label="${esc(n.label)}"><title>${esc(n.label)}</title><circle class="cv-hit" cx="${p.x}" cy="${p.y}" r="20"/><circle class="${current?'cv-current':target?'cv-destination':'cv-point'}" cx="${p.x}" cy="${p.y}" r="${current||target?8:5}"/>${map.areas&&n.kind==='room'?'':`<text x="${p.x>300||n.kind==='reception'?p.x-12:p.x+12}" y="${p.y+20}" text-anchor="${p.x>300||n.kind==='reception'?'end':'start'}">${esc(n.kind==='corridor'?'Поворот':n.kind==='reception'?'Стойка':short(n))}</text>`}</g>`;}
      scene.innerHTML=`<svg class="cv-scene cv-plan-v2" viewBox="-20 -20 540 540" role="group" aria-label="2D план этажа ${floor}">${content}</svg>`;
      scene.querySelectorAll('[data-cv-dest]').forEach(p=>{p.onclick=()=>chooseDestination(p.dataset.cvDest);p.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();chooseDestination(p.dataset.cvDest);}};});
    }
    function paint(){
      renderer?.dispose();renderer=null;
      root.querySelector('[data-cv-goal]').textContent=goal.label+' · '+words('этаж ','floor ','қабат ')+goal.floor;
      root.querySelector('[data-cv-floors]').innerHTML=floors.map(f=>`<button type="button" data-cv-floor="${f}" aria-pressed="${floor===f}">${words('Этаж ','Floor ','Қабат ')}${f}</button>`).join('');
      if(view==='3d'){
        try{renderer=window.CarevigateIndoor3D?.mount(scene,{map,route,floor,current:route.nodes[step],angle,zoom,onCamera:(a,z)=>{angle=a;zoom=z;}});}catch{renderer=null;}
        if(!renderer){view='2d';root.querySelector('[data-cv-render-status]').textContent=words('3D недоступен в этом браузере. Открыт план 2D.','3D is unavailable in this browser. Showing 2D.','Бұл браузерде 3D қолжетімсіз. 2D жоспары ашылды.');plan();}
      }else plan();
      root.querySelector('[data-cv-camera]').hidden=view!=='3d';
      root.querySelectorAll('[data-cv-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cvView===view)));
      root.querySelector('[data-cv-map-hint]').textContent=view==='3d'?words('Поверните модель пальцем или мышью. Масштаб меняется кнопками + и −.'+(map.areas?.length?'':' Геометрия комнат не предоставлена: показана схема связей.'),'Drag to rotate. Use + and − to zoom.','Бұру үшін саусақпен жылжытыңыз. Масштабты + және − арқылы өзгертіңіз.'):words('Нажмите на точку на плане, чтобы выбрать новое место назначения.','Select a point on the plan to change your destination.','Мақсатты өзгерту үшін жоспардағы нүктені таңдаңыз.');
      const d=directions(),last=step===route.nodes.length-1,total=Math.max(1,route.nodes.length-1);
      root.querySelector('[data-cv-step]').innerHTML=`<span class="eyebrow">${last?words('МАРШРУТ ЗАВЕРШЁН','ROUTE COMPLETE','БАҒЫТ АЯҚТАЛДЫ'):words('ШАГ ','STEP ','ҚАДАМ ')+(step+1)+' / '+total}</span><p class="cv-you-are">${words('Сейчас: ','Now: ','Қазір: ')}${esc(short(d.current))} · ${words('этаж ','floor ','қабат ')}${d.current.floor}</p><h3>${esc(d.title)}</h3><p>${esc(d.instruction)}</p>`;
      root.querySelector('[data-cv-prev]').disabled=step===0;root.querySelector('[data-cv-next]').disabled=last;
      root.querySelector('[data-cv-next]').textContent=step===route.nodes.length-2?words('Я у кабинета','At the room','Кабинетке жеттім'):words('Я у ориентира · далее','At the landmark · next','Бағдарға жеттім · әрі қарай');
    }
    function speak(){if(!voice)return;const status=root.querySelector('[data-cv-voice-status]');if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){status.textContent=words('Озвучка недоступна. Используйте текстовые подсказки.','Speech unavailable. Follow the text directions.','Дыбыстау қолжетімсіз. Мәтіндік нұсқауды қолданыңыз.');return;}const d=directions(),u=new SpeechSynthesisUtterance(d.title+'. '+d.instruction);u.lang=({ru:'ru-RU',en:'en-US',kk:'kk-KZ'})[window.DentalDemo?.getState().lang||'ru'];u.onerror=e=>{if(root.isConnected&&!['canceled','interrupted'].includes(e.error))status.textContent=words('Не удалось озвучить шаг.','Could not read this step.','Қадамды дыбыстау сәтсіз.');};speechSynthesis.cancel();speechSynthesis.speak(u);status.textContent=words('Голосовые подсказки включены.','Voice guidance is on.','Дауыстық нұсқау қосылды.');}
    root.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-cv-show-map')){root.querySelector('.cv-map-workspace').scrollIntoView({block:'start',behavior:'smooth'});}if(b.dataset.cvView){view=b.dataset.cvView;zoom=1;root.querySelector('[data-cv-render-status]').textContent='';paint();}if(b.dataset.cvFloor){floor=Number(b.dataset.cvFloor);paint();root.querySelector('[data-cv-floor="'+floor+'"]')?.focus({preventScroll:true});}if(b.dataset.cvRotate){angle+=Number(b.dataset.cvRotate);paint();}if(b.dataset.cvZoom){zoom=Math.max(.8,Math.min(1.8,zoom+Number(b.dataset.cvZoom)));paint();}if(b.hasAttribute('data-cv-next')||b.hasAttribute('data-cv-prev')){step=Math.max(0,Math.min(route.nodes.length-1,step+(b.hasAttribute('data-cv-next')?1:-1)));floor=route.nodes[step].floor;paint();speak();}if(b.hasAttribute('data-cv-speak')){voice=!voice;b.setAttribute('aria-pressed',String(voice));if(voice)speak();else{window.speechSynthesis?.cancel();root.querySelector('[data-cv-voice-status]').textContent='';}}};
    root.addEventListener('carevigate-3d-unavailable',()=>{view='2d';root.querySelector('[data-cv-render-status]').textContent='3D временно недоступен. Открыт 2D план.';paint();});
    const cleanup=new AbortController();let printDetailsOpen;window.addEventListener('beforeprint',()=>{if(view==='3d'){view='2d';paint();}const details=host.querySelector('.cv-flat-details');if(details){printDetailsOpen=details.open;details.open=true;}},{signal:cleanup.signal});window.addEventListener('afterprint',()=>{const details=host.querySelector('.cv-flat-details');if(details&&printDetailsOpen!==undefined)details.open=printDetailsOpen;},{signal:cleanup.signal});document.addEventListener('dental-before-navigate',()=>{renderer?.dispose();renderer=null;window.speechSynthesis?.cancel();},{signal:cleanup.signal});
    const observer=new MutationObserver(()=>{if(!root.isConnected){renderer?.dispose();renderer=null;observer.disconnect();cleanup.abort();window.speechSynthesis?.cancel();}});observer.observe(document.getElementById('app'),{subtree:true,childList:true});paint();
  }
  window.CarevigateRoute=Object.freeze({exampleMap,referenceMap,navigatorShell,mountNavigator});
})();
