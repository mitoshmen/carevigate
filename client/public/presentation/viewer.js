(() => {
 'use strict';
 const image=document.getElementById('slide'),large=document.getElementById('large-slide'),counter=document.getElementById('counter'),previous=document.getElementById('previous'),next=document.getElementById('next'),status=document.getElementById('viewer-status');
 let slides=[],index=0,startX=null,startY=null,skipClickUntil=0;
 const assetUrl=s=>s.src+'?v='+encodeURIComponent(s.revision||'1');
 function show(value){
  if(!slides.length)return;index=Math.max(0,Math.min(slides.length-1,value));
  image.src=assetUrl(slides[index]);image.alt=slides[index].title;large.href=assetUrl(slides[index]);
  counter.textContent=`${index+1} / ${slides.length}`;previous.disabled=index===0;next.disabled=index===slides.length-1;
  document.querySelectorAll('[data-slide-index]').forEach(b=>b.setAttribute('aria-current',String(Number(b.dataset.slideIndex)===index)));
  history.replaceState(null,'',`#slide-${index+1}`);status.textContent='';
 }
 large.addEventListener('click',e=>{if(Date.now()<skipClickUntil)e.preventDefault();});
 previous.onclick=()=>show(index-1);next.onclick=()=>show(index+1);
 document.addEventListener('keydown',e=>{if(e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();show(index+1);}if(e.key==='ArrowLeft'){e.preventDefault();show(index-1);}});
 image.addEventListener('touchstart',e=>{if(e.touches.length===1){startX=e.touches[0].clientX;startY=e.touches[0].clientY;}else startX=null;},{passive:true});
 image.addEventListener('touchend',e=>{if(startX===null)return;const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;startX=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4){skipClickUntil=Date.now()+500;show(index+(dx<0?1:-1));}},{passive:true});
 window.addEventListener('hashchange',()=>{const m=/^#slide-(\d+)$/.exec(location.hash);if(m)show(Number(m[1])-1);});
 image.onerror=()=>{status.textContent='Слайд не загрузился. Можно открыть или скачать PDF по кнопке выше.';};
 fetch('slides.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
  if(!Array.isArray(data)||data.length!==16||!data.every(s=>/^slides\/\d{2}\.jpg$/.test(s.src)&&typeof s.title==='string'))throw Error();
  slides=data;const host=document.getElementById('thumbnails');
  slides.forEach((s,i)=>{const b=document.createElement('button');b.type='button';b.dataset.slideIndex=String(i);b.setAttribute('aria-label',`Открыть слайд ${i+1}: ${s.title}`);const img=document.createElement('img');img.src=assetUrl(s);img.alt='';img.loading='lazy';img.width=320;img.height=180;const label=document.createElement('span');label.textContent=`${i+1}. ${s.title}`;b.append(img,label);b.onclick=()=>{show(i);document.querySelector('.viewer').scrollIntoView({block:'start'});};host.append(b);});
  const match=/^#slide-(\d+)$/.exec(location.hash);show(match?Number(match[1])-1:0);
 }).catch(()=>{status.textContent='Не удалось загрузить список слайдов. PDF и PowerPoint доступны по кнопкам выше.';});
})();
