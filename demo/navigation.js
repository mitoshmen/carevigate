(() => {
 'use strict';
 let anchor=window.scrollY,scrollHidden=false,frame=0,menuWasOpen=false;
 const mobile=window.matchMedia('(max-width:900px)');
 const editing=()=>{const el=document.activeElement;return Boolean(el&&((el.tagName==='TEXTAREA'||el.tagName==='SELECT')||(el.tagName==='INPUT'&&!['checkbox','radio','button','submit','file','range'].includes(el.type))));};
 function sync(reset=false){
  const bar=document.querySelector('.mobile-quick-nav');
  if(reset){anchor=window.scrollY;scrollHidden=false;}
  const menuOpen=document.body.classList.contains('section-menu-open');
  if(menuWasOpen&&!menuOpen)scrollHidden=false;
  menuWasOpen=menuOpen;
  const header=document.querySelector('.app-header');
  const headerHasKeyboardFocus=header?.contains(document.activeElement)&&document.activeElement?.matches(':focus-visible');
  const headerHidden=mobile.matches&&(menuOpen||(scrollHidden&&!headerHasKeyboardFocus));
  if(header){header.classList.toggle('navigation-header-hidden',headerHidden);header.setAttribute('aria-hidden',String(headerHidden));header.inert=headerHidden;header.querySelectorAll('button,a,select').forEach(el=>{if(headerHidden)el.setAttribute('tabindex','-1');else el.removeAttribute('tabindex');});}
  if(!bar)return;
  const barHasKeyboardFocus=bar?.contains(document.activeElement)&&document.activeElement?.matches(":focus-visible");
  const hidden=mobile.matches&&(menuOpen||editing()||(scrollHidden&&!barHasKeyboardFocus));
  bar.classList.toggle('quick-nav-hidden',hidden);
  bar.setAttribute('aria-hidden',String(hidden));bar.inert=hidden;
  bar.querySelectorAll('button').forEach(button=>{if(hidden)button.setAttribute('tabindex','-1');else button.removeAttribute('tabindex');});
 }
 window.addEventListener('scroll',()=>{
  if(frame)return;
  frame=requestAnimationFrame(()=>{
   frame=0;const y=Math.max(0,window.scrollY),delta=y-anchor;
   if(y<20){scrollHidden=false;anchor=y;}
   else if(Math.abs(delta)>=14){
    const bar=document.querySelector('.mobile-quick-nav');
    const header=document.querySelector('.app-header');
    const keyboardFocus=document.activeElement?.matches(':focus-visible');
    if(!keyboardFocus||(!bar?.contains(document.activeElement)&&!header?.contains(document.activeElement)))scrollHidden=delta>0;
    anchor=y;
   }
   sync();
  });
 },{passive:true});
 document.addEventListener('focusin',()=>sync());
 document.addEventListener('focusout',()=>requestAnimationFrame(()=>sync()));
 window.addEventListener('resize',()=>sync(true),{passive:true});
 window.visualViewport?.addEventListener('resize',()=>sync(),{passive:true});
 new MutationObserver(()=>sync()).observe(document.body,{attributes:true,attributeFilter:['class']});
 const app=document.getElementById('app');if(app)new MutationObserver(()=>sync(true)).observe(app,{childList:true});
 sync(true);
 document.addEventListener('click',e=>{const b=e.target.closest('[data-lang-set]');if(!b)return;const sel=document.getElementById('language');if(!sel||sel.value===b.dataset.langSet)return;sel.value=b.dataset.langSet;sel.dispatchEvent(new Event('change',{bubbles:true}));});
})();
