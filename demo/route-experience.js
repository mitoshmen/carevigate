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
  function navigatorShell() {
    return `<section class="cv-navigator" data-cv-navigator><div class="cv-toolbar"><h3>${words('Маршрут перед вами','Your indoor route','Ішкі бағыт')}</h3><div class="eq-actions" role="group" aria-label="Вид схемы"><button class="button secondary" type="button" data-cv-view="3d" aria-pressed="false">Объёмный вид</button><button class="button secondary" type="button" data-cv-view="2d" aria-pressed="true">План этажа</button></div></div><div class="eq-actions" data-cv-floors role="group" aria-label="Этаж"></div><div class="eq-actions" data-cv-camera hidden><button type="button" class="button secondary" data-cv-rotate="-30" aria-label="Повернуть влево">↶</button><button type="button" class="button secondary" data-cv-rotate="30" aria-label="Повернуть вправо">↷</button><button type="button" class="button secondary" data-cv-zoom="0.2" aria-label="Увеличить">＋</button><button type="button" class="button secondary" data-cv-zoom="-0.2" aria-label="Уменьшить">−</button></div><div data-cv-scene></div><p class="small">${words('Зелёная точка — отмеченный вами шаг, синяя линия — маршрут. Этаж меняется при переходе по лестнице или лифту. Это не GPS-слежение.','Spatial route diagram, not an architectural 3D model. You mark your progress; indoor GPS is not used.','Көлемді бағыт сызбасы, ғимараттың 3D-моделі емес. Қадамдарды өзіңіз белгілейсіз; ішкі GPS қолданылмайды.')}</p><div class="cv-step-card" aria-live="polite" data-cv-step></div><div class="eq-actions"><button class="button secondary" type="button" data-cv-prev>${words('Назад','Back','Артқа')}</button><button class="button" type="button" data-cv-next>${words('Я здесь · дальше','I’m here · next','Осындамын · әрі қарай')}</button><button class="button secondary" type="button" data-cv-speak aria-pressed="false">${words('Озвучивать шаги','Speak directions','Қадамдарды дыбыстау')}</button></div><p class="small" role="status" data-cv-voice-status></p></section>`;
  }
  function mountNavigator(host,map,route,preview) {
    const root=host.querySelector('[data-cv-navigator]');
    if (!root) return;
    let step=0,view='2d',floor=route.nodes[0].floor,angle=-30,zoom=1,voiceEnabled=false;
    const floors=[...new Set(map.nodes.map(n=>n.floor))].sort((a,b)=>a-b);
    const path=route.nodes.map(n=>n.id);
    const selectedEdge=(a,b)=>path.some((id,i)=>(id===a&&path[i+1]===b)||(id===b&&path[i+1]===a));
    const project=(n,level,z=0)=>{if(view==='2d')return {x:n.x*5,y:n.y*5};const r=angle*Math.PI/180,dx=(n.x-50)*4.1,dy=(n.y-50)*4.1;return {x:250+dx*Math.cos(r)-dy*Math.sin(r),y:270+(dx*Math.sin(r)+dy*Math.cos(r))*.58-level*170-z*2.4};};
    const poly=(ps,cls)=>`<polygon class="${cls}" points="${ps.map(p=>p.x+','+p.y).join(' ')}"/>`;
    const segment=(a,b,cls)=>`<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    const wall=(a,b,level)=>poly([project(a,level),project(b,level),project(b,level,8),project(a,level,8)],'cv-wall');
    const message=()=>{
      const n=route.nodes[step],previous=route.nodes[step-1];
      const instruction=step===0?words('Начните здесь. Далее: ','Start here. Next: ','Осы жерден бастаңыз. Келесі: ')+(route.nodes[1]?.label||n.label):previous.floor!==n.floor?(n.kind==='lift'?words('На лифте на этаж','Take the lift to floor','Лифтпен қабатқа көтеріліңіз'):words('По лестнице на этаж','Take the stairs to floor','Баспалдақпен қабатқа көтеріліңіз'))+' '+n.floor:words('От точки «','From “','Бастапқы нүкте: «')+previous.label+words('» следуйте по синей линии','” follow the blue line','» көк сызықпен жүріңіз');
      return {n,instruction};
    };
    function paint() {
      const {n,instruction}=message();
      root.querySelector('[data-cv-floors]').innerHTML=floors.map(f=>`<button class="button secondary" type="button" data-cv-floor="${f}" aria-pressed="${floor===f}">${f===0?'Ground / 0':f} ${words('этаж','floor','қабат')}</button>`).join('');
      const points=map.nodes.filter(n=>n.floor===floor).map(n=>({...n,...project(n,0)}));
      const corners=[{x:2,y:2},{x:98,y:2},{x:98,y:98},{x:2,y:98}];
      let shapes='';
      if(view==='3d')shapes+=poly(corners.map(p=>project(p,0,-4)),'cv-slab-side');
      shapes+=poly(corners.map(p=>project(p,0)),'cv-floor-plate');
      for(const a of (map.areas||[]).filter(a=>a.floor===floor)){
        const corners=[{x:a.x,y:a.y},{x:a.x+a.w,y:a.y},{x:a.x+a.w,y:a.y+a.h},{x:a.x,y:a.y+a.h}];
        shapes+=poly(corners.map(p=>project(p,0)),'cv-room-floor cv-room-'+a.tone);
        if(view==='3d'){
          shapes+=wall(corners[0],corners[1],0)+wall(corners[0],corners[3],0)+wall(corners[1],corners[2],0);
          const y=a.y+a.h;
          if(a.door)shapes+=wall({x:a.x,y},{x:a.door-4,y},0)+wall({x:a.door+4,y},{x:a.x+a.w,y},0);
          else shapes+=wall(corners[2],corners[3],0);
        }
        const c=project({x:a.x+a.w/2,y:a.y+a.h/2},0);
        shapes+=`<text class="cv-room-name" x="${c.x}" y="${c.y}" text-anchor="middle">${esc(a.label)}</text>`;
      }
      const controls=root.querySelector('[data-cv-camera]');if(controls)controls.hidden=view!=='3d';
      const lookup=new Map(points.map(n=>[n.id,n]));
      for(const e of map.edges){const a=lookup.get(e.from),b=lookup.get(e.to);if(!a||!b)continue;shapes+=`<line class="${e.closed?'cv-closed':selectedEdge(e.from,e.to)?'cv-active-path':'cv-hall'}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;}
      for(const p of points){const active=p.id===n.id;if(p.kind==='corridor'&&!active)continue;shapes+=`<g role="button" tabindex="0" data-cv-dest="${esc(p.id)}" aria-label="${esc(p.label)}"><title>${esc(p.label)}</title><circle class="cv-hit" cx="${p.x}" cy="${p.y}" r="18"/><circle class="${active?'cv-current':'cv-point'}" cx="${p.x}" cy="${p.y}" r="${active?8:5}"/><text x="${p.kind==='reception'||p.x>350?p.x-14:p.x+14}" y="${p.y+19}" text-anchor="${p.kind==='reception'||p.x>350?'end':'start'}">${esc(map.areas&&p.kind==='room'?'':p.kind==='room'?(p.label.match(/\d+/)?.[0]||p.label.split(' / ')[0]):p.kind==='lift'?'Лифт':p.kind==='stairs'?'Лестница':p.kind==='reception'?'Стойка':p.kind==='corridor'?'Поворот':p.label)}</text></g>`;}
      const bounds=corners.map(p=>project(p,0)),minX=Math.min(...bounds.map(p=>p.x))-45,minY=Math.min(...bounds.map(p=>p.y))-45,width=Math.max(...bounds.map(p=>p.x))-minX+45,height=Math.max(...bounds.map(p=>p.y))-minY+45;
      root.querySelector('[data-cv-scene]').innerHTML=`<svg class="cv-scene" viewBox="${minX+(width-width/zoom)/2} ${minY+(height-height/zoom)/2} ${width/zoom} ${height/zoom}" role="group" aria-label="${preview?words('Условная схема','Illustrative map','Шартты сызба'):words('Маршрут по проверенной схеме','Route on verified map','Расталған сызбадағы бағыт')}">${shapes}</svg>`;
      root.querySelector('[data-cv-step]').innerHTML=`<span class="eyebrow">${preview?words('Пример · ','Example · ','Үлгі · '):''}${words('Шаг','Step','Қадам')} ${step+1} / ${route.nodes.length}</span><h3>${esc(n.label)}</h3><p>${esc(instruction)} · ${n.floor} ${words('этаж','floor','қабат')}</p>${step===route.nodes.length-1?'<p>'+words('Вы дошли до выбранной точки. Сверьте номер кабинета с записью.','You reached your destination. Check the room against your appointment.','Таңдалған нүктеге жеттіңіз. Кабинетті жазылумен салыстырыңыз.')+'</p>':''}`;
      root.querySelector('[data-cv-prev]').disabled=step===0;root.querySelector('[data-cv-next]').disabled=step===route.nodes.length-1;
      root.querySelectorAll('[data-cv-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cvView===view)));
      root.querySelectorAll('[data-cv-dest]').forEach(p=>{
        const select=()=>{const form=host.closest('#eq-content').querySelector('[data-eq-map-form]');form.elements.to.value=p.dataset.cvDest;form.requestSubmit();};
        p.onclick=select;p.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select();}};
      });
    }
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.cvView){view=b.dataset.cvView;zoom=1;paint();}
      if(b.dataset.cvFloor){floor=Number(b.dataset.cvFloor);paint();}
      if(b.dataset.cvRotate){angle+=Number(b.dataset.cvRotate);paint();}
      if(b.dataset.cvZoom){zoom=Math.max(.8,Math.min(1.8,zoom+Number(b.dataset.cvZoom)));paint();}
      if(b.hasAttribute('data-cv-next')||b.hasAttribute('data-cv-prev')){step=Math.max(0,Math.min(route.nodes.length-1,step+(b.hasAttribute('data-cv-next')?1:-1)));floor=route.nodes[step].floor;paint();}
      if(b.hasAttribute('data-cv-speak')){voiceEnabled=!voiceEnabled;b.setAttribute('aria-pressed',String(voiceEnabled));if(!voiceEnabled)window.speechSynthesis?.cancel();}
      if(voiceEnabled&&(b.hasAttribute('data-cv-speak')||b.hasAttribute('data-cv-next')||b.hasAttribute('data-cv-prev'))){
        const status=root.querySelector('[data-cv-voice-status]');
        if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){status.textContent=words('Озвучка недоступна в этом браузере.','Speech is unavailable in this browser.','Бұл браузерде дыбыстау қолжетімсіз.');return;}
        const {n,instruction}=message(),u=new SpeechSynthesisUtterance(n.label+'. '+instruction+'. '+n.floor+' этаж.');
        u.lang=({ru:'ru-RU',en:'en-US',kk:'kk-KZ'})[window.DentalDemo?.getState().lang||'ru'];
        u.onerror=()=>{if(root.isConnected)status.textContent=words('Не удалось озвучить. Следуйте текстовым подсказкам.','Speech failed. Follow the text directions.','Дыбыстау сәтсіз. Мәтіндік нұсқауды қолданыңыз.');};
        speechSynthesis.cancel();speechSynthesis.speak(u);
        status.textContent=words('Озвучка включена. Следующий шаг прочитается автоматически после вашего нажатия.','Speech enabled. Each step is read after you advance.','Дыбыстау қосылды. Әр қадам батырманы басқаннан кейін оқылады.');
      }
    };
    document.addEventListener("dental-before-navigate",()=>window.speechSynthesis?.cancel(),{once:true});
    paint();
  }
  window.CarevigateRoute=Object.freeze({exampleMap,referenceMap,navigatorShell,mountNavigator});
})();
