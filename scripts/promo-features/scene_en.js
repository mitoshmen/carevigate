// Treatment plan reel: a night metro map. Stages are stations, a course is a line that extends itself.
import{stage,el,set,fit,phone,when,B,TOTAL,clamp,lerp,seg,out,io,inn,back,rnd,cue,start,fonts,CY,LA,mid,boxes}from'./core.js';
const BG='#190d2b',CO='#ff5d49',AM='#ffc53d',LI='#cbaaff',WH='#fff7ef';
const J='fontsource-jost/files/jost-latin-';await fonts([['Jost',J+'500-normal.woff2','500',LA],['Jost',J+'700-normal.woff2','700',LA],['Jost',J+'800-normal.woff2','800',LA],['Hand','fontsource-caveat/files/caveat-latin-700-normal.woff2','700',LA]]);
stage.style.background=BG;
const css=document.createElement('style');css.textContent=`.j{font:800 92px/1 Jost;color:${WH};white-space:nowrap;letter-spacing:-.02em}.lb{font:700 30px/1 Jost;color:${WH};white-space:nowrap}
.sign{background:${WH};color:${BG};border-radius:14px;padding:12px 20px;font:800 34px/1 Jost;white-space:nowrap}svg{overflow:visible}
.fl{display:inline-block;width:50px;height:72px;margin:0 3px;border-radius:8px;background:linear-gradient(#34224f 0 49%,#0d0618 49% 51%,#2a1a42 51%);color:${AM};font:800 50px/70px Jost;text-align:center;vertical-align:top}`;document.head.append(css);
const T=(k,i)=>when(k,i),K1=B.k.t0,A0=B.a.t0,B0=B.b.t0,C0=B.c.t0,D0=B.d.t0,O0=B.o.t0;
// faint map lines that drift behind everything
const LQ=t=>{const K2=T('k',1);return t<K2-.1?lerp(0,.66,seg(t,.05,K2-.1)):lerp(.66,1,seg(t,K2-.1,K2+.55));};
const back0=el(`<svg width="1200" height="1700"><g fill="none" stroke="#37224f" stroke-width="10" stroke-linejoin="round">${['M-20 300H360L620 560V1100L880 1360H1300','M200 -20V620L520 940H1240','M-20 1240H300L760 780V-20','M980 -20V400L640 740V1720','M-20 760H180L560 1140V1720'].map(d=>`<path d="${d}"/>`).join('')}</g>${[[360,300],[620,860],[200,460],[520,940],[300,1240],[760,420],[980,240],[640,1300]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="13" fill="${BG}" stroke="#4a2f69" stroke-width="7"/>`).join('')}</svg>`);
const head=(lines,cols,max=96,w=620)=>lines.map((t,i)=>{const e=el(t,`color:${cols[i]||WH}`,stage,'a j');const f=fit(e,w,max);e.style.transformOrigin='0 50%';return{e,f};});
// words slide out from behind a line, like names on a departure board
function show(hs,t,t0,t1,y=136,gap=.1){let yy=y;hs.forEach((h,i)=>{const q=out(seg(t,t0+i*gap,t0+i*gap+.32)),z=inn(seg(t,t1-.14,t1));set(h.e,{x:48,y:yy+(1-q)*46-z*30,o:q>0?1-z:0});h.e.style.clipPath=`inset(${-10}% -5% ${(1-q)*100-10}% -5%)`;yy+=h.f*1.02;});}
const station=(x,y,col,parent)=>{const e=el('',`left:${x-23}px;top:${y-23}px;width:46px;height:46px;border-radius:50%;background:${WH};border:9px solid ${col}`,parent);return e;};
// k — tangled line with eight stops
const W1=el('','width:720px;height:1280px');const pathD='M80 470H470Q560 470 560 550T470 630H190Q100 630 100 715T190 800H520Q610 800 610 885T520 970H130';
const AT=[.05,.13,.2,.345,.44,.62,.71,.9],pm=document.createElementNS('http://www.w3.org/2000/svg','path');pm.setAttribute('d',pathD);const PTS=AT.map(a=>{const p=pm.getPointAtLength(pm.getTotalLength()*a);return[p.x,p.y];});
el(`<svg width="720" height="1280"><path id="kl" d="${pathD}" fill="none" stroke="${CO}" stroke-width="20" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1.2"/></svg>`,'',W1);const kl=W1.querySelector('#kl');
const KS=PTS.map(([x,y],i)=>{const chk=i>5,s=station(x,y,chk?AM:CO,W1),l=el(chk?'Check-up':'Session',`left:${x-60}px;top:${y+34}px;width:120px;text-align:center;font-size:24px`,W1,'a lb');return{s,l,q:el('?',`left:${x-24}px;top:${y-21}px;width:48px;text-align:center;font:800 40px/1 Jost;color:${BG}`,W1)};});
const hk1=head(['SIX REHAB','SESSIONS.'],[WH,CO],112),hk2=head(['TWO','CHECK-UPS.'],[WH,AM],112),hk3=head(['WHICH ONE','IS NEXT?'],[WH,AM],118);
const train=c=>`<svg width="96" height="60" viewBox="0 0 96 60"><rect x="3" y="4" width="90" height="46" rx="16" fill="${c}" stroke="${BG}" stroke-width="5"/><rect x="14" y="14" width="20" height="16" rx="4" fill="${BG}"/><rect x="39" y="14" width="20" height="16" rx="4" fill="${BG}"/><rect x="64" y="14" width="18" height="16" rx="4" fill="${BG}"/></svg>`;
const TA=AT.map(a=>{let t=0;while(LQ(t)<a&&t<9)t+=.01;return t;});
const tr0=el(train(WH),'width:96px;height:60px',W1);
const along=(p,q)=>{const L=p.getTotalLength(),a=p.getPointAtLength(q*L),b=p.getPointAtLength(Math.min(L,q*L+2)),c=p.getPointAtLength(Math.max(0,q*L-2));return[a.x,a.y,Math.atan2(b.y-c.y,b.x-c.x)*57.3];};
// a — a paper note that nobody can read a week later
const note=el(`<div style="font:700 58px/76px Hand;color:#3a2b1c"><div class="n">rehab – Monday?</div><div class="n">then 5th or 6th…</div><div class="n" style="text-decoration:line-through">doctor on 12</div><div class="n">4 more times (or 5?)</div><div class="n">ask about check-up</div></div>`,`width:560px;height:480px;padding:46px 44px;background:#fbf0d3;background-image:repeating-linear-gradient(transparent 0 74px,#e2cfa0 74px 76px);clip-path:polygon(0 2%,97% 0,100% 30%,98% 62%,100% 97%,60% 100%,3% 98%,1% 60%)`),nl=[...note.querySelectorAll('.n')];
const ha=head(['ON A PAPER','NOTE…'],[WH,LI],108),ha2=head(['NOBODY','REMEMBERS'],[WH,CO],112);
// phone on the right, the patient's line on the left
const P=phone({w:432,h:930,r:54,pad:12,tap:CO,css:`background:#000;box-shadow:0 0 0 3px #59407c,0 40px 80px rgba(0,0,0,.6)`});
const LX=66,Y0=420,ST=98,DT=['1 Feb','5 Feb','9 Feb','13 Feb','17 Feb','21 Feb'],rail=el('',`left:${LX-10}px;top:${Y0}px;width:20px;height:${ST*5}px;border-radius:10px;background:${CO};transform-origin:50% 0`);
const SS=DT.map((d,i)=>({s:station(LX,Y0+i*ST,CO,stage),l:el(d,`left:${LX+40}px;top:${Y0+i*ST-16}px`,stage,'a lb'),c:el(`<svg width="30" height="30" viewBox="0 0 30 30"><path d="M5 16L12 23L26 7" fill="none" stroke="${BG}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,`left:${LX-15}px;top:${Y0+i*ST-15}px`)}));
const tr1=el(train(AM),'width:96px;height:60px');
const hb=head(['EVERY STAGE','HAS A DATE'],[WH,AM],104),hc=head(['NEED','A COURSE?'],[WH,CO],116),hc2=head(['HOW MANY,','HOW OFTEN'],[WH,AM],108),hc3=head(['DATES FILL IN','THEMSELVES'],[WH,CO],100),hd=head(['WHAT IS DONE,','WHAT IS NEXT'],[WH,AM],98);
// d — three lines through one hub
const W3=el('','width:720px;height:1280px'),SP=[['Rehab',CO,'M360 720L200 560V400',[200,400]],['Oncology',LI,'M360 720L520 560V470',[520,470]],['Dentistry',AM,'M360 720V910',[360,910]]];
el(`<svg width="720" height="1280" fill="none">${SP.map(([,c,d],i)=>`<path id="sp${i}" d="${d}" stroke="${c}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1.2"/>`).join('')}</svg>`,'',W3);
const spp=SP.map((_,i)=>W3.querySelector('#sp'+i)),sps=SP.map(([n,c,,[x,y]])=>({s:station(x,y,c,W3),l:el(n,`left:${x-120}px;top:${y+(y>800?36:-84)}px;width:240px;text-align:center;font-size:46px`,W3,'a lb')}));
const hub=el(`<img src="work/logo.png" style="width:96px;display:block">`,`left:290px;top:650px;width:140px;height:140px;border-radius:50%;background:${WH};border:10px solid ${BG};box-shadow:0 0 0 8px ${WH};display:flex;align-items:center;justify-content:center`,W3);
const hs=head(['ANY','SPECIALTY'],[WH,CO],124);
// o — terminal: split-flap board
const logo=el(`<img src="work/logo.png" style="width:190px;display:block;margin:auto">`,`width:250px;height:236px;background:${WH};border-radius:40px;padding:30px;box-shadow:0 0 0 10px ${CO}`),ot=head(['Carevigate'],[WH],116);
const FT=['FREE PILOT ','FOR CLINICS'],flap=FT.map(r=>el([...r].map(()=>'<span class="fl"></span>').join(''),'white-space:nowrap;width:640px')),fls=flap.map(f=>[...f.children]);
const url=el('carevigate.com',`background:${CO};color:${WH};font-size:54px;padding:16px 28px 20px`,stage,'a sign'),ig=el('@carevigate','font-size:36px',stage,'a lb'),ln=el('',`left:0;top:0;height:20px;width:760px;background:${CO};transform-origin:0 50%`);
const demo=el('demo data',`font:700 19px Inter;color:${WH};background:#ffffff22;padding:6px 14px;border-radius:20px`);
const pop=(t,t0,d=.35,s=2)=>back(seg(t,t0,t0+d),s),AZ='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function draw(t){
 set(back0,{x:-120-t*9,y:-100-t*7,r:-2});
 // k
 const K2=T('k',1),K3=T('k',2),zk=io(seg(t,A0-.2,A0+.25));show(hk1,t,K1+.02,K2-.02);show(hk2,t,K2,K3-.02);show(hk3,t,K3,A0);
 const lq=LQ(t);kl.style.strokeDashoffset=1-lq;
 set(W1,{y:20+zk*1200,o:zk<1?1:0,r:zk*10});KS.forEach((k,i)=>{const t0=TA[i],q=pop(t,t0),a=t>K3+i*.05;set(k.s,{s:q*(1+.12*Math.max(0,Math.sin((t-K3)*9-i))*(a?1:0))*(1+.55*out(seg(t,K3+i*.05,K3+i*.05+.2))),o:t>t0?1:0});set(k.l,{o:t>t0+.1?(a?1-seg(t,K3+i*.05,K3+i*.05+.1):1):0});set(k.q,{s:pop(t,K3+i*.05,.3,3)*1.15,o:a?1:0});});
 {const q=t<K3?0:.5+.5*Math.sin((t-K3)*3.4-1.57),L=along(kl,clamp(q,.001,.999));set(tr0,{x:L[0]-48,y:L[1]-62,r:0,o:t>K3+.1?1:0});}
 // a
 const A2=T('a',1);show(ha,t,A0+.1,A2-.05);show(ha2,t,A2,B0);{const q=pop(t,A0+.05,.5,1.2),f=inn(seg(t,B0-.35,B0+.05));set(note,{x:80,y:lerp(1400,480,q)+f*900,r:lerp(14,-3,q)+f*40,s:1-f*.5,o:q>0&&f<1?1:0});nl.forEach((n,i)=>{const d=seg(t,A2+i*.12,A2+.5+i*.12);n.style.filter=`blur(${d*9}px)`;n.style.opacity=1-d*.72;});}
 // phone
 let v={a:'form0',y:0},px=250,py=1400,o=0;const F=boxes.form4,B2=T('b',1),B3=T('b',2),C2=T('c',1),C3=T('c',2),C4=T('c',3),D2=T('d',1),D3=T('d',2),bc=`border:6px solid ${CO};border-radius:20px`;
 if(t>B0-.1&&t<D3+.1){o=1;const q=pop(t,B0-.05,.55,1.1),z=inn(seg(t,D3-.25,D3+.08));py=lerp(1400,396,q)+z*1000;
  if(t<C0){const m=B2+.35;v={a:'form0',b:'form1',m:seg(t,m+.28,m+.38),y:lerp(0,lerp(F.pick[1]-260,F.date[1]-330,io(seg(t,B3-.45,B3))),io(seg(t,B0+.3,B0+.9))),box:t<B3-.2?F.pick:F.date,boxK:t<B3-.2?out(seg(t,B0+.9,B0+1.2)):out(seg(t,B3,B3+.25)),boxCss:bc,tapAt:[F.pick[0]+260,F.pick[1]+22,seg(t,m,m+.6)]};if(t>B3-.1)v={...v,a:'form1',b:'form2',m:seg(t,B3+.1,B3+.25)};}
  else if(t<D0-.05){const add=C4+.12,y1=F.count[1]-420;v={a:'form2',b:'form3',m:seg(t,C2+.45,C2+.55),y:lerp(F.date[1]-330,y1,io(seg(t,C0,C0+.6))),box:t<C3-.1?F.count:F.every,boxK:t<C3-.1?out(seg(t,C2-.1,C2+.15)):out(seg(t,C3-.05,C3+.15)),boxCss:bc};
   if(t>C3-.1)v={...v,a:'form3',b:'form4',m:seg(t,C3+.35,C3+.45)};if(t>C4-.1)v={...v,a:'form4',b:undefined,box:F.add,tapAt:[...mid('form4','add'),seg(t,add,add+.55)]};if(t>add+.32)v={a:'form4',b:'course',m:seg(t,add+.32,add+.42),y:v.y};if(t>add+.42)v={a:'course',y:lerp(330,740,io(seg(t,add+.6,D0+.1)))};}
  else{const n=boxes.plan;v={a:'course',b:'plan',m:seg(t,D0-.05,D0+.08),y:lerp(290,n.next[1]-330,io(seg(t,D2-.4,D2+.15))),box:t<D2-.2?n.total:n.next,boxK:t<D2-.2?out(seg(t,D0+.35,D0+.65)):out(seg(t,D2,D2+.25)),boxCss:`border:7px solid ${t<D2-.2?CO:'#f0a800'};border-radius:24px`};if(t>D0+.08)v.a='plan';}
 }
 P.show(v);set(P.e,{x:px,y:py,r:0,o});
 // the line on the left
 {const add=C4+.5,z=io(seg(t,D3-.25,D3+.05)),ext=t<add?0:seg(t,add,add+5*.2);set(rail,{x:-z*300,sy:Math.max(.001,ext),o:t>add?1:0});SS.forEach((x,i)=>{const t0=i?add+i*.2:B3+.15,q=pop(t,t0,.3,2.6),dn=i<2&&t>D0+.3+i*.22,nx=i===2&&t>D2;set(x.s,{x:-z*300,s:q*(nx?1.25+.1*Math.sin(t*9):1),o:t>t0?1:0});x.s.style.background=dn?CO:WH;x.s.style.borderColor=nx?AM:CO;set(x.c,{x:-z*300,s:pop(t,D0+.3+i*.22,.3,3),o:dn?1:0});set(x.l,{x:-z*300+(1-out(seg(t,t0,t0+.25)))*-20,o:t>t0?(t>D0+.3&&!nx&&!dn?.6:1):0});x.l.style.color=nx?AM:WH;});
  const q=io(seg(t,D2-.4,D2+.1));set(tr1,{x:LX-48-z*300,y:lerp(Y0-30,Y0+2*ST-86,q),s:back(seg(t,D2-.6,D2-.35)),o:t>D2-.6?1:0});}
 show(hb,t,B0+.15,C0);show(hc,t,C0+.05,C2-.05);show(hc2,t,C2,C4-.05);show(hc3,t,C4,D0);show(hd,t,D0+.05,D3-.05);
 // specialties
 {const z=inn(seg(t,O0-.2,O0+.1)),D6=T('d',5);set(W3,{y:105,s:1+z*1.6,o:t>D3-.2?1-z:0});set(hub,{s:pop(t,D3-.15,.4),r:0,o:1});SP.forEach((_,i)=>{const t0=T('d',2+i)-.08;spp[i].style.strokeDashoffset=1-io(seg(t,t0,t0+.4));spp[i].style.opacity=t>t0?1:0;set(sps[i].s,{s:pop(t,t0+.28,.3,2.6),o:t>t0+.28?1:0});set(sps[i].l,{s:lerp(.7,1,out(seg(t,t0+.2,t0+.45))),o:seg(t,t0+.2,t0+.35)});});show(hs,t,D6-.05,O0,136);}
 // o
 {const O2=T('o',1),O3=T('o',2),x=t-O0;set(ln,{y:476,sx:io(seg(t,O0,O0+.6)),o:x>0?1:0});set(logo,{x:236,y:140,s:pop(t,O0+.1,.5,1.6),o:x>.1?1:0});ot[0].e.style.clipPath='none';set(ot[0].e,{x:(720-ot[0].e.offsetWidth)/2,y:520,o:seg(t,O0+.35,O0+.55)});
  flap.forEach((f,r)=>{set(f,{x:44,y:680+r*88,o:t>O2-.35?1:0});fls[r].forEach((c,i)=>{const t0=O2+r*.25+i*.045,ch=FT[r][i];c.textContent=t>=t0?ch:t<O2-.35?'':AZ[Math.floor(rnd(i*7+r*31+Math.floor(t*22))*26)];c.style.color=t>=t0?AM:'#8c6fb5';});});
  set(url,{x:44,y:884,s:pop(t,O3-.05,.35)*(1+.012*Math.sin((t-O3)*5)),o:t>O3-.05?1:0});url.style.transformOrigin='0 50%';set(ig,{x:48,y:992,o:seg(t,O3+.4,O3+.6)});}
 set(demo,{x:700-demo.offsetWidth,y:92,o:t>B0+.3&&t<D3-.2?1:0});
}
const K2=T('k',1),C4=T('c',3);TA.forEach(t=>cue(t,'pop'));cue(T('k',2),'boom');cue(A0,'whoosh');cue(T('a',1),'suck');cue(B0,'whoosh');cue(T('b',1)+.6,'tap');cue(T('b',2)+.15,'ding');cue(C0,'whoosh');cue(T('c',1)+.5,'tap');cue(T('c',2)+.4,'tap');cue(C4+.35,'tap');for(let i=1;i<6;i++)cue(C4+.5+i*.2,'tick');cue(D0+.3,'tick');cue(D0+.52,'tick');cue(T('d',1),'ding');for(let i=2;i<5;i++)cue(T('d',i),'pop');cue(T('d',5),'boom');cue(O0,'whoosh');for(let i=0;i<8;i++)cue(T('o',1)-.3+i*.12,'flip');cue(T('o',2),'ding');
export const ready=P.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))).then(()=>start(draw));
