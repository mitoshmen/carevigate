// Diary reel: a school notebook, handwriting and pencil drawings; pages turn between the lines.
import{stage,el,set,phone,when,B,TOTAL,clamp,lerp,seg,out,io,inn,back,rnd,cue,start,fonts,CY,CX,LA,mid,boxes}from'./core.js';
const PAP='#fdf6e6',INK='#33256f',RED='#e2483d',YE='#ffe25a',PI='#ffb9cd',OR='#ffb45e';
const F='fontsource-caveat/files/caveat-';await fonts([['Hand',F+'cyrillic-700-normal.woff2','700',CY],['Hand',F+'cyrillic-ext-700-normal.woff2','700',CX],['Hand',F+'latin-700-normal.woff2','700',LA]]);
stage.style.background='#c99a63';
const css=document.createElement('style');css.textContent=`.h{font:700 92px/1 Hand;color:${INK};white-space:nowrap}
.pg{width:720px;height:1280px;transform-origin:0 50%;backface-visibility:hidden;background-color:${PAP};background-image:linear-gradient(#dccfb4 1.5px,transparent 1.5px),linear-gradient(90deg,#dccfb4 1.5px,transparent 1.5px);background-size:40px 40px;box-shadow:0 0 60px rgba(60,30,0,.35)}
.pg:before{content:'';position:absolute;left:96px;top:0;bottom:0;width:3px;background:${RED}66}
.hl{position:absolute;left:-10px;right:-14px;bottom:4px;height:44%;border-radius:8px 20px 10px 18px;z-index:-1;transform-origin:0 50%}
.tp{width:150px;height:44px;background:#f4d98ccc;box-shadow:0 2px 6px rgba(0,0,0,.12)}
.st{white-space:nowrap;color:${INK}}svg{overflow:visible}`;document.head.append(css);
const T=(k,i)=>when(k,i),order=['k','a','b','c','d','o'],pg={};
for(const k of[...order].reverse()){const p=el('','',stage,'a pg');for(let i=0;i<9;i++)el('',`left:14px;top:${70+i*142}px;width:34px;height:34px;border-radius:50%;background:#c99a63;box-shadow:inset 0 4px 6px rgba(0,0,0,.35)`,p);pg[k]=p;}
// handwriting: letters appear from left to right, a marker runs under the word
const wr=(text,page,x,y,size=92,color=INK,mark)=>{const e=el(`<span style="position:relative;z-index:1">${text}${mark?`<i class="hl" style="background:${mark}"></i>`:''}</span>`,`font-size:${size}px;color:${color}`,pg[page],'a h');e.style.zIndex=1;{const w=e.scrollWidth;if(w>562)e.style.fontSize=size*562/w+'px';}const m=e.querySelector('.hl');return(t,t0,dur=.45,t1=1e9)=>{const q=seg(t,t0,t0+dur),z=seg(t,t1,t1+.12);set(e,{x,y,r:-1.5,o:q>0?1-z:0});e.style.clipPath=`inset(-30% ${(1-q)*104-4}% -30% -4%)`;if(m)m.style.transform=`scaleX(${out(seg(t,t0+dur*.8,t0+dur+.3))}) rotate(-1deg)`;};};
const draw1=(svg,css,page)=>{const e=el(svg,css,page?pg[page]:stage);const ps=[...e.querySelectorAll('[data-d]')];ps.forEach(p=>{p.setAttribute('pathLength',1);p.style.strokeDasharray='1 1.2';});return{e,go:q=>ps.forEach((p,i)=>{const a=+p.dataset.d,b=+(p.dataset.e||a+.3);const v=seg(q,a,b);p.style.strokeDashoffset=1-v;p.style.opacity=v>0?1:0;})};};
const S=(d,a,b,c=INK,w=6)=>`<path d="${d}" data-d="${a}" data-e="${b}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// k — a calendar nobody filled in
const k1=wr('Қашаннан бері','k',130,130,100),k2=wr('мазалайды?','k',130,232,112,RED,YE),k3=wr('Дәрігер сұрайды…','k',130,160,96),k4=wr('Ұмытып қалдыңыз','k',126,160,96,RED);
let g='';for(let i=0;i<=5;i++)g+=S(`M${4+rnd(i)*5} ${70+i*72}Q240 ${64+i*72+rnd(i+9)*12} 486 ${70+i*72}`,.05+i*.05,.3+i*.05,INK,5);for(let i=0;i<=6;i++)g+=S(`M${i*80+4} 70Q${i*80+rnd(i)*8} 250 ${i*80+6} 432`,.2+i*.05,.45+i*.05,INK,5);
const cal=draw1(`<svg width="490" height="440">${S('M6 8Q240 0 484 10V70M6 8V70',0,.2,INK,6)}${g}</svg>`,'','k');
const qs=[...Array(11)].map((_,i)=>el('?',`font-size:${64+rnd(i)*26}px;color:${i%3?INK:RED}`,pg.k,'a h'));
const doc=draw1(`<svg width="300" height="300">${S('M86 96C86 30 206 30 206 96C206 168 86 168 86 96',0,.35)}${S('M22 292C24 200 90 178 146 178S268 200 272 292',.3,.7)}${S('M108 182V222C108 262 170 262 170 222M170 222V206',.55,.85,RED,7)}${S('M120 96h2M170 96h2M128 126Q146 140 164 126',.6,.9)}${S('M126 44h40M146 26v38',.7,1,INK,7)}</svg>`,'','k');
const bub=draw1(`<svg width="330" height="170">${S('M20 80C20 20 90 8 170 8S314 26 314 82 240 150 160 150C130 150 110 148 92 144L36 168L52 128C30 116 20 100 20 80',0,.6)}</svg><div class="a h" style="left:66px;top:30px;font-size:84px;color:${RED}">қашан?</div>`,'','k');
const scr=draw1(`<svg width="520" height="420">${S('M10 40L500 20L30 110L510 90L20 180L500 160L30 250L510 230L20 320L500 300L40 390L500 370',0,1,RED,16)}</svg>`,'','k');
// a
const a1=wr('Есте сақтаудың','a',130,130,96),a2=wr('қажеті жоқ','a',130,228,110,INK,YE),a3=wr('Көрсеткіштер','a',130,130,104),a4=wr('күнделігі','a',130,232,112,RED,PI);
const P=phone({w:420,h:900,r:52,pad:12,tap:RED,css:`background:#2a2150;box-shadow:0 26px 50px rgba(60,30,0,.4)`}),tapes=[el('','',stage,'a tp'),el('','',stage,'a tp')];
// b — coloured page tabs
const b1=wr('Әр бағытқа','b',130,130,104),b2=wr('бөлек бөлім','b',130,232,112,RED,YE);
const TAB=[['Жүктілік',PI,'pregnancy'],['Эндокринолог',YE,'endocrinology'],['Өкпе және<br>аллергия',OR,'pulmonology'],['Ұйқы және<br>көңіл күй','#d9c8ff','wellbeing']].map(([n,c,k])=>({k,e:el(n,`width:252px;height:104px;background:${c};border-radius:18px 0 0 18px;font:700 ${n.includes('<')?37:40}px/1 Hand;color:${INK};display:flex;align-items:center;padding:0 0 4px 18px;box-shadow:-6px 8px 18px rgba(60,30,0,.22)`,stage,'a st')}));
// c — numbers become a line
const c1=wr('Сандарды','c',130,130,104),c2=wr('жазасыз','c',130,232,112,INK,YE),c3=wr('График өзі','c',130,130,104),c4=wr('шығады','c',130,232,116,RED,PI);
const V=[6.0,6.4,5.9,6.6,6.1,6.3],X=i=>40+i*92,Y=v=>250-(v-5.7)*220;let pts='';V.forEach((v,i)=>pts+=(i?'L':'M')+X(i)+' '+Y(v));
const gr=draw1(`<svg width="560" height="320">${S('M10 10Q14 160 10 290Q280 284 550 292',0,.25,INK,6)}${S('M538 280L552 292L538 304',.22,.28,INK,6)}${S(pts,.25,.85,RED,9)}${V.map((v,i)=>S(`M${X(i)-9} ${Y(v)}a9 9 0 1 0 18 0a9 9 0 1 0 -18 0`,.25+i*.12,.33+i*.12,INK,7)).join('')}</svg>${V.map((v,i)=>`<div class="a h gv" style="left:${X(i)-22}px;top:${Y(v)-62}px;font-size:42px">${String(v.toFixed(1)).replace('.',',')}</div>`).join('')}<div class="a h" style="left:440px;top:300px;font-size:36px">Қант</div>`,'','c');
const pen=el(`<svg width="70" height="210" viewBox="0 0 70 210"><path d="M12 40L50 26L66 160L42 206L28 168Z" fill="${OR}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M28 168L66 160L42 206Z" fill="#f7dfb6" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M37 192L49 189L42 206Z" fill="${INK}"/><path d="M12 40L50 26L46 4L10 16Z" fill="${RED}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></svg>`,'transform-origin:42px 206px;width:70px;height:210px');
// d — locks
const d1=wr('Не көретінін','d',130,130,104),d2=wr('өзіңіз шешесіз','d',130,232,108,RED,YE);
const LK=[['Жүктілік',PI],['Эндокринолог',YE],['Өкпе және аллергия',OR],['Ұйқы және көңіл күй','#d9c8ff']].map(([n,c],i)=>{const e=el(`<svg width="66" height="80" viewBox="0 0 66 80" style="flex:none"><path class="sh" d="M16 36V22C16 -2 50 -2 50 22V36" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><rect x="6" y="36" width="54" height="40" rx="9" fill="${i===1?'#fff':INK}" stroke="${INK}" stroke-width="6"/></svg><span>${n}</span><b style="margin-left:auto;font:700 40px Hand;color:${RED}">${i===1?'ашық':''}</b>`,`width:560px;height:116px;background:${c};border-radius:16px;display:flex;align-items:center;gap:22px;padding:0 26px;font:700 46px/1 Hand;box-shadow:0 10px 20px rgba(60,30,0,.2)`,pg.d,'a st');return{e,sh:e.querySelector('.sh'),b:e.querySelector('b')};});
// o
const o0=el(`<img src="work/logo.png" style="width:240px;display:block;margin:auto">`,`width:320px;height:290px;background:#fff;border-radius:34px;padding:26px;box-shadow:0 16px 34px rgba(60,30,0,.25)`,pg.o),oT=el('','',pg.o,'a tp');
const o1=wr('Carevigate','o',150,470,132),o2=wr('Күнделік диагноз қоймайды,','o',126,640,58),o3=wr('бірақ ұмыттырмайды','o',126,706,72,RED,YE),o4=wr('carevigate.com','o',126,850,96,INK,PI),o5=el('@carevigate',`font-size:52px;color:${INK}`,pg.o,'a h'),o6=el('Дауыс: ISSAI, CC BY 4.0',`font:600 17px Inter;color:#7d6c50`,pg.o);
const demo=el('демо-деректер',`font:700 19px Inter;color:${INK};background:#fffc;padding:6px 14px;border-radius:20px`);
const pop=(t,t0,d=.42,s=1.8)=>back(seg(t,t0,t0+d),s);
function draw(t){
 order.forEach((k,i)=>{const nx=order[i+1],q=nx?io(seg(t,B[nx].t0-.18,B[nx].t0+.42)):0;pg[k].style.visibility=q>=1||(i>0&&t<B[k].t0-.2)?'hidden':'visible';pg[k].style.transform=`rotateY(${-q*115}deg)`;pg[k].style.filter=q>0?`brightness(${1-q*.35})`:'';});
 // k
 const Q=T('k',1),N=T('k',2);k1(t,B.k.v0-.05,.4,Q-.05);k2(t,B.k.v0+.35,.4,Q-.05);k3(t,Q,.45,N-.05);k4(t,N,.5);
 set(cal.e,{x:130,y:400,r:1});cal.go(seg(t,.05,1.15));
 qs.forEach((e,i)=>{const c=[1,4,8,10,13,15,18,20,22,26,28][i],t0=.7+i*.12,s=pop(t,t0,.3,2.6);set(e,{x:158+(c%6)*80,y:466+Math.floor(c/6)*72,r:rnd(i)*30-15+Math.sin(t*6+i)*4,s,o:t>t0?1:0});});
 set(doc.e,{x:110,y:850});doc.go(seg(t,Q-.2,Q+.55));set(bub.e,{x:376,y:820,s:pop(t,Q+.2,.35),r:Math.sin(t*5)*1.5,o:t>Q+.2?1:0});bub.go(1);bub.e.style.transformOrigin='0 100%';
 set(scr.e,{x:112,y:440});scr.go(seg(t,N+.1,N+.75));
 // a
 const A2=T('a',1);a1(t,B.a.t0+.2,.4,A2-.1);a2(t,B.a.t0+.6,.4,A2-.1);a3(t,A2,.45);a4(t,A2+.4,.4);
 // phone, taped to the page through a–d
 let v={a:'pregnancy',y:0,zoom:1},x=170,y=1400,r=2,o=0,tape=0;const C2=T('c',1),D0=B.d.t0,D2=T('d',1),b=boxes;
 if(t>B.a.t0+.3){o=1;const q=pop(t,B.a.t0+.45,.6,1.2);y=lerp(1400,380,q);tape=seg(t,B.a.t0+.95,B.a.t0+1.1);r=lerp(12,2,q);v={a:'pregnancy',y:lerp(0,150,io(seg(t,A2+.5,B.b.t0))),zoom:1};}
 if(t>=B.b.t0-.1){const m=io(seg(t,B.b.t0-.1,B.b.t0+.35));x=lerp(170,40,m);r=lerp(2,-1.5,m);let i=0;TAB.forEach((_,j)=>{if(t>=T('b',j))i=j;});const k=TAB[i].k,t0=T('b',i),pv=i?TAB[i-1].k:'pregnancy',s=io(seg(t,t0+.28,t0+.75));const back0=i===3?io(seg(t,T('b',4),T('b',4)+.4)):0;
  v={a:pv,b:k,m:seg(t,t0-.05,t0+.08),y:lerp(lerp(330,b[k].chart[1]-50,s),330,back0),zoom:1,box:b[k].kind,boxK:out(seg(t,t0,t0+.2))*(1-seg(t,t0+.3,t0+.5))+back0,boxCss:`border:6px solid ${RED};border-radius:20px`};if(i===0)v.a='pregnancy';}
 if(t>=B.c.t0-.1){const m=io(seg(t,B.c.t0-.1,B.c.t0+.35)),w=io(seg(t,C2-.2,C2+.3));x=lerp(40,150,m);y=lerp(380,770,w);const c0=B.c.v0,q=seg(t,c0+.55,c0+.75);v={a:'endocrinology',b:'typed',m:q,y:b.typed.grid[1]-90,zoom:1.04,box:b.typed.grid,boxK:out(seg(t,c0,c0+.3)),boxCss:`border:6px solid ${RED};border-radius:20px`,tapAt:[...mid('typed','save'),seg(t,C2-.5,C2-.02)]};
  if(t>C2-.75)v.y=lerp(v.y,b.typed.save[1]-420,io(seg(t,C2-.75,C2-.4)));if(t>C2-.15)v={a:'typed',b:'saved',m:seg(t,C2-.15,C2),y:lerp(b.typed.save[1]-420,b.saved.chart[1]-56,io(seg(t,C2-.1,C2+.4))),zoom:1,box:b.saved.chart,boxK:out(seg(t,C2+.5,C2+.8)),boxCss:`border:6px solid ${RED};border-radius:22px`};}
 if(t>=D0-.1){const m=io(seg(t,D0-.1,D0+.3)),z=inn(seg(t,D2-.25,D2+.15)),s=mid('shared','share');x=lerp(150,150,m);y=lerp(770,380,m)+z*1100;const p0=D0+1.25;v={a:'saved',b:'shared',m:seg(t,p0+.3,p0+.42),y:lerp(b.saved.chart[1]-56,b.shared.h-690,io(seg(t,D0-.05,D0+.5))),zoom:1,box:t>p0+.36?b.shared.share:b.saved.share,boxK:out(seg(t,D0+.7,D0+1)),boxCss:`border:6px solid ${RED};border-radius:20px`,tapAt:[42,s[1],seg(t,p0,p0+.65)]};tape*=1-seg(t,D2-.3,D2-.2);if(z>=1)o=0;}
 P.show(v);set(P.e,{x,y,r,o});tapes.forEach((e,i)=>set(e,{x:x+(i?300:-46),y:y+(i?-14:10),r:i?38:-40,o:tape*o*(t<C2-.2||t>D0?1:0)}));
 // b
 b1(t,B.b.t0+.12,.4);b2(t,B.b.t0+.5,.4);
 TAB.forEach((x,i)=>{const t0=T('b',i)-.06,q=pop(t,t0,.4,1.4),on=t>=T('b',i)&&(i===3||t<T('b',i+1)),z=inn(seg(t,B.c.t0-.25,B.c.t0));set(x.e,{x:lerp(740,on?450:478,q)+z*300,y:410+i*122,o:t>t0?1-seg(z,.95,1):0});x.e.style.paddingRight='0';});
 // c
 c1(t,B.c.t0+.12,.35,C2-.1);c2(t,B.c.t0+.45,.35,C2-.1);c3(t,C2,.4);c4(t,C2+.35,.35);
 const gq=seg(t,C2+.05,C2+1.15);set(gr.e,{x:112,y:410,o:t>C2-.05?1:0});gr.go(gq);[...gr.e.querySelectorAll('.gv')].forEach((e,i)=>e.style.opacity=gq>.3+i*.11?1:0);
 {const f=clamp((gq-.25)/.6)*5,i=Math.min(4,Math.floor(f)),k=f-i,px=lerp(X(i),X(i+1),k),py=lerp(Y(V[i]),Y(V[i+1]),k),z=inn(seg(t,B.d.t0-.25,B.d.t0));set(pen,{x:112+px-42+z*300,y:410+py-206-z*500,r:14+Math.sin(t*22)*(gq<.85?5:0),o:t>C2-.05&&z<1?1:0});}
 // d
 d1(t,D0+.12,.4);d2(t,D0+.55,.45);const D3=T('d',2);
 LK.forEach((x,i)=>{const q=pop(t,D2-.12+i*.07,.4,1.2),op=i===1?io(seg(t,D2+.3,D2+.6)):0,sh=i!==1&&t>D3?Math.sin((t-D3)*34)*6*Math.exp(-(t-D3)*4):0;set(x.e,{x:lerp(-640,126,q)+sh+(i===1?op*16:0),y:440+i*140,r:i===1?-1.5*op:0,s:i===1?1+.05*op:1,o:t>D2-.12+i*.07?(i===1?1:1-.0*op):0});x.sh.setAttribute('transform',`rotate(${op*-38} 16 36) translate(0 ${-op*4})`);x.b.style.opacity=op;x.e.style.outline=i===1&&op?`${6*op}px solid ${RED}`:'none';});
 // o
 const O=B.o.t0,O2=T('o',1),O3=T('o',2);set(o0,{x:200,y:140,r:-3,s:pop(t,O+.25,.5,1.5),o:t>O+.25?1:0});set(oT,{x:286,y:118,r:4,o:seg(t,O+.6,O+.7)});o1(t,O+.4,.5);o2(t,O2,.7);o3(t,O2+.95,.5);o4(t,O3,.6);set(o5,{x:130,y:966,r:-1.5,o:seg(t,O3+.6,O3+.8)});set(o6,{x:130,y:1044,o:seg(t,O3+.6,O3+.8)});
 set(demo,{x:700-demo.offsetWidth,y:92,o:t>B.a.t0+.8&&t<O-.1?.95:0});
}
const sc=(t,d)=>cue(t,'pen'+d);
sc(.1,9);sc(T('k',1),5);cue(T('k',1)+.2,'pop');cue(T('k',2),'boom');sc(T('k',2)+.1,8);for(const k of['a','b','c','d','o'])cue(B[k].t0-.12,'page');cue(B.a.t0+.6,'pop');sc(T('a',1),6);TAB.forEach((_,i)=>cue(T('b',i)-.02,'pop'));cue(B.c.v0+.6,'tap');cue(T('c',1)-.28,'tap');sc(T('c',1)+.05,11);cue(T('c',1)+1.2,'ding');cue(B.d.t0+1.5,'tap');cue(T('d',1)+.35,'click');cue(T('d',2),'rattle');sc(B.o.t0+.4,5);sc(T('o',1),7);cue(T('o',2),'ding');
export const ready=P.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))).then(()=>start(draw));
