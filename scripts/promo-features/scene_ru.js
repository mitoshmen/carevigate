// CRM reel: red poster, paper chaos that folds itself into one screen.
import{stage,el,set,fit,phone,when,B,TOTAL,clamp,lerp,seg,out,io,inn,back,rnd,cue,start,fonts,CY,LA,mid,boxes}from'./core.js';
const RED='#e2392b',CR='#fff1d8',INK='#17110f',YE='#ffc62e';
await fonts([['Dela','fontsource-dela-gothic-one/files/dela-gothic-one-cyrillic-400-normal.woff2','400',CY],['Dela','fontsource-dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2','400',LA],['Hand','fontsource-caveat/files/caveat-cyrillic-700-normal.woff2','700',CY],['Hand','fontsource-caveat/files/caveat-latin-700-normal.woff2','700',LA]]);
stage.style.background=RED;
const css=document.createElement('style');css.textContent=`
.d{font-family:Dela;line-height:1.02;letter-spacing:-.01em;white-space:nowrap}.h{font-family:Hand;font-weight:700}
.pap{background:${CR};color:${INK};box-shadow:0 18px 40px rgba(60,0,0,.35)}
.nt{padding:14px 16px;font:700 30px/1 Hand;color:${INK};box-shadow:0 10px 22px rgba(50,0,0,.3)}
.dots{inset:0;width:720px;height:1280px;background-image:radial-gradient(${INK} 1.6px,transparent 2px);background-size:14px 14px;opacity:.13;-webkit-mask-image:linear-gradient(200deg,#000,transparent 55%)}
.tag{background:${INK};color:${CR};padding:10px 20px 12px;font:400 34px/1 Dela;white-space:nowrap}
.xl td{border:2px solid #cbb994;padding:0 12px;height:50px;font:700 20px Inter;white-space:nowrap}.xl tr:first-child td{background:${INK};color:${CR};border-color:${INK}}`;document.head.append(css);
const bg1=el('',`width:720px;height:1280px;background:${RED}`),dots1=el('','',bg1,'a dots');
const bgC=el('',`width:720px;height:1400px;background:${CR};border-radius:60px 60px 0 0`),bgY=el('',`width:720px;height:1400px;background:${YE};border-radius:60px 60px 0 0`),bgC2=el('',`width:720px;height:1400px;background:${CR};border-radius:60px 60px 0 0`),bgR=el('',`width:720px;height:1400px;background:${RED}`);el('','',bgR,'a dots');
// headline: a block of lines, each line slams in
const head=(lines,color,max=92,w=632)=>lines.map((t,i)=>{const e=el(t,`color:${color};width:auto`,stage,'a d');e.style.transformOrigin='0 100%';const f=fit(e,w,max);e.style.maxWidth='none';return{e,f};});
function slam(hs,t,t0,t1,y,gap=.09,x=44){let yy=y;hs.forEach((h,i)=>{const q=seg(t,t0+i*gap,t0+i*gap+.26),z=seg(t,t1-.16,t1);set(h.e,{x:x+(1-out(q))*-30-inn(z)*60,y:yy,s:lerp(1.5,1,out(q)),r:(1-out(q))*-5,o:out(q*2)*(1-z)});yy+=h.f*1.08;});}
const K1=B.k.t0,K2=when('k',1),A0=B.a.t0,B0=B.b.t0,C0=B.c.t0,D0=B.d.t0,O0=B.o.t0,CC=Math.max(when('c',2)+.15,when('c',1)+1.35);
// k — the patient card that vanishes
const hk1=head(['ПАЦИЕНТ','ЛЕЧИЛСЯ','У ВАС.'],CR,104),hk2=head(['И ПРОПАЛ.'],INK,150,640);
const band=el('',`width:760px;height:210px;background:${YE}`);stage.insertBefore(band,hk2[0].e);
const hole=el('<div class="d" style="font-size:170px;line-height:330px;text-align:center;color:#17110f55">?</div>',`width:500px;height:330px;border:7px dashed ${INK}77;border-radius:26px`);
const cardHtml=`<div style="display:flex;gap:22px"><div style="width:120px;height:146px;background:#ead6ae;overflow:hidden;position:relative"><div style="position:absolute;left:36px;top:26px;width:48px;height:54px;border-radius:50%;background:${INK}"></div><div style="position:absolute;left:14px;top:88px;width:92px;height:90px;border-radius:46px 46px 0 0;background:${INK}"></div></div><div><div style="font:800 17px Inter;letter-spacing:.12em;color:#a5512a">КАРТОЧКА ПАЦИЕНТА</div><div class="d" style="font-size:44px;margin-top:12px">Алия С.</div><div class="h" style="font-size:32px;margin-top:10px">последний визит: август</div></div></div><div style="height:3px;background:#dcc494;margin:22px 0 16px"></div><div class="h" style="font-size:32px;line-height:1.15">осмотр, потом контроль<br>через полгода</div>`;
const cd=['0 0,54% 0,46% 22%,57% 40%,44% 63%,53% 82%,47% 100%,0 100%','54% 0,100% 0,100% 100%,47% 100%,53% 82%,44% 63%,57% 40%,46% 22%'].map(p=>el(cardHtml,`width:500px;height:330px;padding:28px 30px;clip-path:polygon(${p})`,stage,'a pap'));
const whole=el(cardHtml,`width:500px;height:330px;padding:28px 30px`,stage,'a pap');
// a — notes everywhere
const hq=head(['ГДЕ ОН','ЗАПИСАН?'],CR,108);
const words=['Алия?','перезвонить','18:00','август','не забыть!','кто записал?','контроль','осмотр','номер??','Тимур, пн','завтра','спросить у Сауле','10:30','потом','вернётся?'],cols=[CR,YE,'#ffd9c9','#ffe9a8','#f7b7a3'];
const notes=[...Array(34)].map((_,i)=>{const w=120+rnd(i)*80,e=el(words[i%words.length],`width:${w}px;height:${w*.86}px;background:${cols[i%5]};${words[i%words.length]==='перезвонить'?`font-size:${(w/6.4)|0}px`:''}`,stage,'a nt');const ang=rnd(i+50)*6.28;return{e,x:20+rnd(i+7)*600-30,y:400+rnd(i+20)*820-20,fx:360+Math.cos(ang)*900,fy:800+Math.sin(ang)*1100,r:rnd(i+3)*50-25,rx:rnd(i+4)*300-150,ry:rnd(i+5)*300-150,d:i*.045,w};});
const book=el(`<div style="position:absolute;left:0;top:18px;bottom:18px;width:44px;background:repeating-linear-gradient(${INK} 0 16px,transparent 16px 36px);border-radius:8px"></div><div style="margin-left:60px" class="h"><div style="font-size:42px;line-height:58px">пн: Тимур, Дана</div><div style="font-size:42px;line-height:58px;text-decoration:line-through;color:#8a7a66">вт: Ерлан 10:00</div><div style="font-size:42px;line-height:58px">Алия С. <span style="color:${RED}">авг? сент?</span></div><div style="font-size:42px;line-height:58px;color:#8a7a66">перезвонить…</div></div><svg style="position:absolute;left:60px;top:128px" width="380" height="90"><path id="ring" d="M20 48C40 4 330 -2 352 40S250 90 120 80S0 70 30 34" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/></svg>`,`width:480px;height:300px;padding:28px 26px 20px 10px;border-radius:14px;background-image:repeating-linear-gradient(transparent 0 56px,#d9b98a 56px 58px)`,stage,'a pap');const ring=book.querySelector('#ring');
const bub=(t,me)=>`<div style="align-self:${me?'flex-end':'flex-start'};background:${me?YE:'#fff'};padding:16px 22px;border-radius:26px;font:700 28px Inter;color:${INK};max-width:380px">${t}</div>`;
const chat=el(`<div style="display:flex;flex-direction:column;gap:14px">${bub('Запиши Алию на контроль')}${bub('На когда?',1)}${bub('Потом скажу')}</div>`,`width:480px;padding:28px;border-radius:34px;background:${INK};box-shadow:0 24px 50px rgba(50,0,0,.45)`);
const mind=el(`<svg width="430" height="430" viewBox="0 0 430 430"><path d="M120 410V330C60 290 40 230 50 170C62 90 130 30 220 34C320 38 372 110 366 188L392 244C398 258 388 264 372 266L366 320C362 344 340 348 300 344V410Z" fill="${INK}"/><path id="mess" d="M150 190C110 120 220 70 260 130S170 260 140 200S250 60 290 150S180 280 170 190S300 130 270 210S130 160 210 110S330 200 240 220" fill="none" stroke="${YE}" stroke-width="9" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/></svg>`,'width:430px;height:430px');const mess=mind.querySelector('#mess');
const tags=['в тетради','в чате','у кого-то в голове'].map(t=>el(t,'',stage,'a tag'));
// phone and its side labels
const P=phone({w:470,h:940,r:58,pad:13,tap:RED,css:`background:${INK};box-shadow:18px 18px 0 ${INK}22,0 40px 80px rgba(60,20,0,.35)`});
const hb=head(['ОДИН ПАЦИЕНТ —','ОДНА КАРТОЧКА'],INK,74),lb=[el('все визиты','',stage,'a tag'),el('задачи рядом','',stage,'a tag')];lb[0].style.background=RED;lb[1].style.background=RED;
// c — consent, months, list
const slip=el(`<div style="display:flex;gap:22px;align-items:flex-start"><svg width="92" height="92" viewBox="0 0 92 92" style="flex:none"><rect x="6" y="14" width="68" height="68" rx="12" fill="#fff" stroke="${INK}" stroke-width="7"/><path id="tick" d="M20 48L38 66L82 12" fill="none" stroke="${RED}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/></svg><div style="font:700 32px/1.25 Inter">Клиника может позвонить или написать мне, когда пора прийти снова</div></div>`,`width:600px;padding:36px 34px;border-radius:22px`,stage,'a pap'),tick=slip.querySelector('#tick');
const hc1=head(['СОГЛАСИЕ','ДАЁТ ПАЦИЕНТ'],INK,84),hc2=head(['ЧЕРЕЗ','ПОЛГОДА'],INK,112),hc3=head(['ПОРА','ПРИГЛАСИТЬ'],INK,100);
const MON=['АВГУСТ','СЕНТЯБРЬ','ОКТЯБРЬ','НОЯБРЬ','ДЕКАБРЬ','ЯНВАРЬ','ФЕВРАЛЬ'];
const cal=MON.map((m,i)=>el(`<div style="background:${RED};height:92px;border-radius:22px 22px 0 0;position:relative">${[90,330].map(x=>`<div style="position:absolute;left:${x}px;top:-22px;width:20px;height:58px;border-radius:10px;background:${INK}"></div>`).join('')}</div><div class="d" style="font-size:${m.length>7?56:62}px;text-align:center;margin-top:60px">${m}</div><div class="h" style="text-align:center;font-size:44px;margin-top:22px;color:#a5512a">${i===6?'2027':i>4?'2027':'2026'}</div>`,`width:440px;height:360px;border-radius:22px;transform-origin:50% 0`,stage,'a pap'));cal.reverse();cal.forEach(c=>stage.append(c));cal.reverse();
const rowUp=el(`<div style="display:flex;justify-content:space-between;align-items:center"><div class="d" style="font-size:46px">Алия С.</div><div style="background:${RED};color:#fff;border-radius:30px;padding:10px 18px;font:800 20px Inter">6 месяцев</div></div><div style="font:600 25px Inter;color:#6d5a48;margin-top:12px">Последний визит: 04.08.2026</div>`,`width:560px;padding:28px 30px;border-radius:26px;border:6px solid ${INK};background:#fff`,stage,'a pap');
// d — mark and Excel
const hd1=head(['НЕ ПРИШЁЛ?','ОДНА КНОПКА'],INK,88),hd2=head(['ОТЧЁТ','В EXCEL'],INK,104);
const stamp=el('НЕ ПРИШЁЛ',`border:9px solid ${RED};color:${RED};padding:12px 26px;font-size:62px;border-radius:16px;background:${CR}`,stage,'a d');
const RW=[['Пациент','Этап','Визит','Ответственный'],['Алия С.','Визит завершён','04.08.2026','Сауле'],['Тимур К.','Не пришёл','08.02.2027','Сауле'],['Дана М.','Связались','13.02.2027','Сауле'],['Арман Т.','Новое','12.02.2027','Сауле'],['Ерлан Ж.','Визит завершён','23.06.2026','Сауле'],['Мария П.','Визит завершён','08.06.2026','Сауле']];
const xl=el(`<div style="background:${INK};color:${CR};padding:14px 20px;font:800 22px Inter">Carevigate-CRM.xlsx</div><table class="xl" style="border-collapse:collapse;width:100%">${RW.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table>`,'width:640px;background:#fff;overflow:hidden;border-radius:18px',stage,'a pap'),tr=[...xl.querySelectorAll('tr')];
// o — end card
const tile=el(`<img src="work/logo.png" style="width:200px;display:block;margin:0 auto"><div class="d" style="font-size:64px;text-align:center;margin-top:18px">Carevigate</div>`,`width:560px;height:360px;padding:34px;border-radius:36px`,stage,'a pap');
const ho=head(['БЕСПЛАТНЫЙ','ПИЛОТ'],CR,96),ho2=el('для клиник','',stage,'a tag'),url=el('carevigate.com',`color:${INK};background:${YE};padding:14px 30px 20px;font-size:56px`,stage,'a d'),ig=el('@carevigate',`font:800 32px Inter;color:${CR}`);ho2.style.fontSize='44px';
const demo=el('демо-данные',`font:700 20px Inter;color:${INK};background:${CR}dd;padding:6px 14px;border-radius:20px`);
const cx=(e,w=720)=>(w-e.offsetWidth)/2;
const fly=(t,t0,dur=.5)=>back(seg(t,t0,t0+dur));
const T=(k,i)=>when(k,i);
const rise=(e,t,t0)=>{const q=io(seg(t,t0-.2,t0+.3));set(e,{y:lerp(1300,-20,q),o:q>0?1:0});};
function draw(t){
 rise(bgC,t,B0);rise(bgY,t,C0);rise(bgC2,t,D0);rise(bgR,t,O0);
 const kick=Math.exp(-Math.max(0,t-K2)*9)*(t>K2?1:0),jx=Math.sin(t*90)*14*kick,jy=Math.cos(t*77)*12*kick;stage.style.transform=t<A0+.1?`translate(${jx}px,${jy}px)`:'';
 slam(hk1,t,K1+.02,K2,138);{const q=seg(t,K2,K2+.16),z=seg(t,A0-.12,A0+.05);set(band,{x:-20,y:150,r:-4,sx:out(q),o:q>0?1-z:0});band.style.transformOrigin='0 50%';slam(hk2,t,K2,A0+.05,182,.09,36);}
 {const inQ=fly(t,K1+.12,.5),g=Math.max(0,t-K2),z=seg(t,A0,A0+.2);set(hole,{x:110,y:600,o:t>K2?seg(t,K2,K2+.1)*(1-z):0});
  cd.forEach((c,i)=>{const d=i?1:-1;set(c,{x:110+d*g*170,y:lerp(1400,600,inQ)+Math.sin(t*2)*4+g*g*1150-(g>0?g*180:0),r:lerp(12,-3,inQ)+d*g*70,ry:d*g*60,o:t>K2&&g<1.3?1:0});});set(whole,{x:110,y:lerp(1400,600,inQ)+Math.sin(t*2)*4,r:lerp(12,-3,inQ),o:t<=K2?1:0});}
 // chaos, then everything flies into the phone
 slam(hq,t,A0+.02,B0+.02,138);
 notes.forEach((n,i)=>{const q=out(seg(t,A0+n.d,A0+n.d+.55)),z=inn(seg(t,B0-.12+i*.007,B0+.3+i*.007));set(n.e,{x:lerp(lerp(n.fx,n.x,q),360-n.w/2,z),y:lerp(lerp(n.fy,n.y,q),700,z),r:n.r*q+z*200,rx:n.rx*(1-q),ry:n.ry*(1-q),s:lerp(1,.05,z),o:t>A0+n.d&&z<1?1:0});});
 const ob=(e,i,x,y,r)=>{const t0=T('a',i+1)-.1,t1=i<2?T('a',i+2)-.05:B0-.08,q=fly(t,t0,.42),z=i<2?seg(t,t1,t1+.3):inn(seg(t,t1,t1+.36)),last=i===2;set(e,{x:lerp(x,last?150:x,z),y:lerp(1400,y,q)+(last?z*60:z*70),r:lerp(r*5,r,q)+z*(last?90:r*1.5),s:lerp(1,last?.05:.72,z),o:t>t0?(last?1-seg(z,.9,1):1-(i?seg(t,t1,t1+.16):seg(t,t1+1.1,t1+1.2))):0});const g=tags[i],b=back(seg(t,t0+.12,t0+.4),2.4);set(g,{x:cx(g),y:y-54,r:-r,s:b,o:t>t0+.12?1-seg(t,t1-.02,t1+.1):0});};
 ob(book,0,120,560,-4);ob(chat,1,120,600,3);ob(mind,2,145,560,-2);ring.style.strokeDashoffset=1-io(seg(t,T('a',1)+.25,T('a',1)+.75));mess.style.strokeDashoffset=1-seg(t,T('a',3),B0);
 // phone
 const c=boxes.card;let v={a:'card',y:150,zoom:1},px=125,py=370,pr=0,ps=1,po=0;
 if(t>=B0+.12&&t<C0+.1){const q=fly(t,B0+.14,.5),z=seg(t,C0-.15,C0+.1);po=1;py=lerp(1400,356,q);pr=lerp(10,0,q);const s1=io(seg(t,T('b',1)-.45,T('b',1)+.1)),s2=io(seg(t,T('b',2)-.35,T('b',2)+.2));
  const dr=seg(t,B0+.6,T('b',1)-.2);v.zoom=1+.05*dr;v.y=lerp(lerp(150+130*dr,c.visits[1]-250,s1),c.task[1]-230,s2);const on=t>T('b',2)-.05,k=on?out(seg(t,T('b',2),T('b',2)+.3)):out(seg(t,T('b',1),T('b',1)+.3));v.box=on?c.task:[c.visits[0],c.visits[1]-60,346,360];v.boxK=k;v.boxCss=`border:6px solid ${RED};border-radius:26px`;py+=inn(z)*1000;}
 if(t>=CC-.35&&t<D0+.1){const q=fly(t,CC-.35,.5),z=seg(t,D0-.15,D0+.1);po=1;py=lerp(1400,390,q)+inn(z)*1000;pr=lerp(-10,0,q);v={a:'recall',y:lerp(330,130,io(seg(t,CC-.1,CC+.5))),zoom:1,box:boxes.recall.first,boxK:out(seg(t,T('c',3)-.1,T('c',3)+.2)),boxCss:`border:6px solid ${RED};border-radius:30px`};}
 if(t>=D0+.02&&t<O0+.1){const q=fly(t,D0+.02,.5),z=seg(t,O0-.15,O0+.1),m=T('d',1),e=T('d',2)-.12;po=1;py=lerp(1400,372,q);pr=lerp(8,0,q);const tp=seg(t,m-.02,m+.62);
  if(t<e){v={a:'miss',b:'miss2',m:seg(t,m+.3,m+.4),y:155,zoom:1.04,tapAt:[...mid('miss','mark'),tp],box:boxes.miss.mark,boxK:out(seg(t,D0+.4,D0+.7))*(1-seg(t,m+.2,m+.3)),boxCss:`border:6px solid ${RED};border-radius:22px`};}
  else{const g=T('d',2);v={a:'board',y:lerp(130,440,io(seg(t,e,e+.4))),zoom:1,box:boxes.board.excel,boxK:out(seg(t,e+.3,e+.55)),boxCss:`border:6px solid ${RED};border-radius:22px`,tapAt:[...mid('board','excel'),seg(t,g+.3,g+.85)]};py=lerp(py,300,0);}py+=inn(z)*1000;}
 P.show(v);set(P.e,{x:px,y:py,r:pr,s:ps,o:po});
 slam(hb,t,B0+.3,C0,140);lb.forEach((e,i)=>{const t0=T('b',i+1),b=back(seg(t,t0,t0+.3),2.6),t1=i?C0:T('b',2)-.05;set(e,{x:i?390:34,y:i?600:560,r:i?4:-5,s:b*1.05,o:t>t0?1-seg(t,t1-.12,t1):0});});
 // c
 slam(hc1,t,C0+.12,T('c',1)-.02,140);slam(hc2,t,T('c',1),CC-.2,140);slam(hc3,t,CC-.15,D0,140);
 {const q=fly(t,C0+.2,.45),z=seg(t,T('c',1)-.12,T('c',1)+.08);set(slip,{x:60,y:lerp(1400,560,q)-z*80,r:lerp(8,-2,q),s:1-.1*z,o:q>0?1-z:0});tick.style.strokeDashoffset=1-io(seg(t,C0+.75,C0+1.15));}
 {const t0=T('c',1)-.02,t1=CC-.3,q=fly(t,t0,.35),z=seg(t,t1,t1+.22),per=(t1-t0-.35)/6.4;cal.forEach((m,i)=>{const f=i<6?inn(seg(t,t0+.28+i*per,t0+.28+i*per+per*.95)):0;set(m,{x:140,y:lerp(1400,500,q)+inn(z)*900+i*3,rx:f*-105,z:-i,o:t<t0?0:f>=1?0:1});});}
 {const t0=T('c',3),q=fly(t,t0,.45),z=seg(t,D0-.12,D0+.1);set(rowUp,{x:80,y:lerp(700,690,q)+inn(z)*900,s:lerp(.72,1,q),r:lerp(0,-3,q),o:t>t0?1:0});}
 // d
 const e=T('d',2)-.12;slam(hd1,t,D0+.12,e,140);slam(hd2,t,e+.02,O0,140);
 {const t0=T('d',1)+.42,q=seg(t,t0,t0+.16);set(stamp,{x:cx(stamp),y:800,r:-9,s:lerp(2.6,1,inn(q)),o:q>0?out(q*3)*(1-seg(t,e-.05,e+.05)):0});}
 {const t0=T('d',2)+.62,q=fly(t,t0,.5),z=seg(t,O0-.12,O0+.1);set(xl,{x:40,y:lerp(800,560,q)+inn(z)*900,s:lerp(.2,1,q),r:lerp(-14,-2,q),o:t>t0?1:0});tr.forEach((r,i)=>r.style.opacity=i?seg(t,t0+.2+i*.07,t0+.3+i*.07):1);}
 // o
 {const q=fly(t,O0+.22,.55);set(tile,{x:80,y:lerp(1400,150,q),r:lerp(10,-2,q),o:t>O0+.2?1:0});const b=T('o',1);slam(ho,t,b-.05,TOTAL+9,548);const g=back(seg(t,b+.3,b+.6),2.4);set(ho2,{x:48,y:772,r:-2,s:g,o:t>b+.3?1:0});const u=T('o',2),w=back(seg(t,u-.05,u+.3),2);set(url,{x:44,y:872,s:w*(1+.015*Math.sin((t-u)*5)),r:-1.5,o:t>u-.05?1:0});set(ig,{x:50,y:988,o:seg(t,u+.4,u+.7)});}
 {const on=(t>B0+.5&&t<O0-.1)?1:0;set(demo,{x:700-demo.offsetWidth,y:104,o:on*.9});}
}
for(const[t,n]of[[K1+.02,'boom'],[K2,'tear'],[A0,'whoosh'],[T('a',1)-.1,'pop'],[T('a',2)-.1,'pop'],[T('a',3)-.1,'pop'],[B0-.1,'suck'],[B0+.35,'boom'],[T('b',1),'pop'],[T('b',2),'pop'],[C0,'whoosh'],[C0+.8,'tick'],...[0,1,2,3,4,5].map(i=>[T('c',1)+.26+i*(CC-.3-T('c',1)-.33)/6.4,'flip']),[CC-.3,'whoosh'],[T('c',3),'ding'],[D0,'whoosh'],[T('d',1)+.25,'tap'],[T('d',1)+.55,'stamp'],[T('d',2)+.5,'tap'],[T('d',2)+.65,'whoosh'],[O0,'whoosh'],[O0+.5,'boom'],[T('o',1),'pop'],[T('o',2),'ding']])cue(t,n);
export const ready=P.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))).then(()=>start(draw));
