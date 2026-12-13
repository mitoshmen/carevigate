import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const Q=new URLSearchParams(location.search);const LANG=Q.get('lang')||'ru';
const W=720,H=1280;
const $=id=>document.getElementById(id);
/* ---------- text ---------- */
const LAB={
 ru:{head:{h:['Carevigate','Запись к врачу —\nза 1 минуту'],f:['Для пациента','Всё для визита —\nв одном месте'],d:['Заходим','Внутрь телефона'],r:['Путь до кабинета','Маршрут в 3D\nот входа до двери'],a:['Для клиники','Клиника видит\nвсё в одном месте'],o:['','']},
  ask:'Где ближайший стоматолог?',reply:'Рядом 2 клиники · 350 м',clinic:'Demo Dental',notifT:'Запись подтверждена',notifS:'Demo Dental · завтра, 10:30',remT:'Напоминание',remS:'Через час приём. Выходите в 09:20',
  slotT:'Свободное время',reqT:'Заявки',reqB:'Подтвердить',okT:'Подтверждено',okS:'Пациенту ушло уведомление',schT:'Расписание врачей',route:['Вход','Ресепшн','Лифт','Кабинет 201'],demo:'демо-данные',names:['Айгерим С.','Нурлан К.','Мария П.'],
  cta:['Открывается в браузере, без установки','Клиникам — бесплатный пилот']},
 kk:{head:{h:['Carevigate','Дәрігерге жазылу —\n1 минутта'],f:['Пациентке','Қабылдауға керектің\nбәрі — бір жерде'],d:['Кіреміз','Телефонның ішіне'],r:['Кабинетке дейінгі жол','Кіреберістен есікке\nдейін — 3D'],a:['Клиникаға','Клиника бәрін\nбір жерде көреді'],o:['','']},
  ask:'Жақын жердегі тіс дәрігері қайда?',reply:'Жақын 2 клиника · 350 м',clinic:'Demo Dental',notifT:'Жазылу расталды',notifS:'Demo Dental · ертең, 10:30',remT:'Еске салу',remS:'Бір сағаттан кейін қабылдау. 09:20-да шығыңыз',
  slotT:'Бос уақыт',reqT:'Өтінімдер',reqB:'Растау',okT:'Расталды',okS:'Пациентке хабарлама кетті',schT:'Дәрігерлер кестесі',route:['Кіреберіс','Ресепшн','Лифт','201-кабинет'],demo:'демо-деректер',names:['Айгерим С.','Нұрлан К.','Мария П.'],
  cta:['Браузерде ашылады, орнатудың қажеті жоқ','Клиникаларға — тегін пилот']},
 en:{head:{h:['Carevigate','Book a doctor\nin 1 minute'],f:['For patients','Everything for your visit,\nin one place'],d:['Going in','Inside the phone'],r:['Your way to the room','A 3D route from\nthe door to the room'],a:['For clinics','The clinic sees\nit all in one place'],o:['','']},
  ask:'Where is the nearest dentist?',reply:'2 clinics nearby · 350 m',clinic:'Demo Dental',notifT:'Appointment confirmed',notifS:'Demo Dental · tomorrow, 10:30',remT:'Reminder',remS:'Your visit is in an hour. Leave at 09:20',
  slotT:'Free times',reqT:'Requests',reqB:'Confirm',okT:'Confirmed',okS:'The patient was notified',schT:'Doctors’ schedule',route:['Entrance','Reception','Lift','Room 201'],demo:'demo data',names:['Aigerim S.','Nurlan K.','Maria P.'],
  cta:['Opens in the browser, nothing to install','A free pilot for clinics']},
}[LANG];
const TXT=await (await fetch(`text-${LANG}.json`)).json();
const VOICE=await (await fetch(`voice-${LANG}.json`)).json();

/* ---------- timeline ---------- */
const ORDER=['h','f','d','r','a','o'];
const MIN={h:4.4,f:7.4,d:3.4,r:9.6,a:7.2,o:6.2};
const beats={};let acc=0;
for(const b of ORDER){const dur=Math.max(VOICE[b]+0.9,MIN[b]);beats[b]={s:acc,d:dur,v:VOICE[b]};acc+=dur;}
const TOTAL=acc;window.TOTAL=TOTAL;window.BEATS=beats;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const sm=x=>{x=clamp(x);return x*x*(3-2*x);};
const sm2=x=>{x=clamp(x);return x*x*x*(x*(6*x-15)+10);};
const inCub=x=>{x=clamp(x);return x*x*x;};
const outCub=x=>{x=clamp(x);return 1-Math.pow(1-x,3);};
const mix=(a,b,t)=>a+(b-a)*t;
const seg=(t,a,b)=>clamp((t-a)/(b-a));

/* ---------- renderer ---------- */
const canvas=$('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,logarithmicDepthBuffer:true});
renderer.setPixelRatio(1.5);renderer.setSize(W,H,false);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene();
const pm=new THREE.PMREMGenerator(renderer);
scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;scene.environmentIntensity=0.85;
const camera=new THREE.PerspectiveCamera(28,W/H,0.05,500);
const BG_DARK=new THREE.Color(0x07142e),BG_LIGHT=new THREE.Color(0xc6daf7);
scene.background=BG_DARK.clone();

/* ---------- canvas helpers ---------- */
function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
function wrapTxt(c,text,x,y,maxW,lh){const words=text.split(' ');let line='';let yy=y;for(const w of words){const t=line?line+' '+w:w;if(c.measureText(t).width>maxW&&line){c.fillText(line,x,yy);line=w;yy+=lh;}else line=t;}c.fillText(line,x,yy);return yy;}
function mkCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return [c,c.getContext('2d')];}
function tex(c){const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
const loader=new THREE.TextureLoader();
const loadTex=u=>new Promise(r=>loader.load(u,t=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;r(t);}));
const SHOT={};for(const n of ['home','ai','clinics','route'])SHOT[n]=await loadTex(`shots/${LANG}/${n}.png`);
const LOGO=await loadTex('assets/logo.png');
await document.fonts.load('700 30px Unbounded');await document.fonts.load('600 30px Inter');await document.fonts.load('700 30px Inter');

/* ---------- phone ---------- */
function rrShape(w,h,r){const s=new THREE.Shape();const x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s;}
function rrGeom(w,h,r){const g=new THREE.ShapeGeometry(rrShape(w,h,r),20);const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+w/2)/w,(p.getY(i)+h/2)/h);return g;}
const phoneRoot=new THREE.Group();scene.add(phoneRoot);
const phone=new THREE.Group();phoneRoot.add(phone);
const phoneMats=[];
const reg=m=>{phoneMats.push(m);return m;};
const bodyGeo=new THREE.ExtrudeGeometry(rrShape(7.0,15.2,1.2),{depth:.5,bevelEnabled:true,bevelThickness:.16,bevelSize:.16,bevelSegments:8,curveSegments:36});bodyGeo.translate(0,0,-.25);
const frameMat=reg(new THREE.MeshStandardMaterial({color:0x2f4a8c,metalness:.95,roughness:.28}));
phone.add(new THREE.Mesh(bodyGeo,frameMat));
const bezel=new THREE.Mesh(rrGeom(6.96,15.16,1.02),reg(new THREE.MeshBasicMaterial({color:0x02050d})));bezel.position.z=.415;phone.add(bezel);
function screenMat(map,op=1){const m=reg(new THREE.MeshBasicMaterial({map,toneMapped:false,transparent:true,opacity:op}));return m;}
const SW=6.7,SH=14.85;
const scrA=new THREE.Mesh(rrGeom(SW,SH,.95),screenMat(SHOT.home));scrA.position.z=.425;phone.add(scrA);
const scrB=new THREE.Mesh(rrGeom(SW,SH,.95),screenMat(SHOT.ai,0));scrB.position.z=.435;phone.add(scrB);
const island=new THREE.Mesh(new THREE.ShapeGeometry(rrShape(1.7,.5,.25),12),reg(new THREE.MeshBasicMaterial({color:0x000000})));island.position.set(0,6.78,.46);phone.add(island);
// glare
const [gc,gx]=mkCanvas(256,256);{const g=gx.createLinearGradient(0,0,256,256);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.42,'rgba(255,255,255,0)');g.addColorStop(.5,'rgba(255,255,255,.55)');g.addColorStop(.58,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(255,255,255,0)');gx.fillStyle=g;gx.fillRect(0,0,256,256);}
const glareTex=tex(gc);glareTex.wrapS=glareTex.wrapT=THREE.RepeatWrapping;glareTex.repeat.set(1,1);
const glare=new THREE.Mesh(rrGeom(SW,SH,.95),reg(new THREE.MeshBasicMaterial({map:glareTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.22})));glare.position.z=.5;phone.add(glare);
// back
const [bc,bkx]=mkCanvas(512,1024);{const g=bkx.createLinearGradient(0,0,512,1024);g.addColorStop(0,'#1c3f9e');g.addColorStop(.55,'#2c2f9a');g.addColorStop(1,'#0e1f5e');bkx.fillStyle=g;bkx.fillRect(0,0,512,1024);
 const rg=bkx.createRadialGradient(150,200,10,150,200,520);rg.addColorStop(0,'rgba(120,190,255,.55)');rg.addColorStop(1,'rgba(120,190,255,0)');bkx.fillStyle=rg;bkx.fillRect(0,0,512,1024);}
const backTex=tex(bc);
const back=new THREE.Mesh(rrGeom(6.9,15.1,1.15),reg(new THREE.MeshPhysicalMaterial({map:backTex,roughness:.22,metalness:.1,clearcoat:1,clearcoatRoughness:.12})));back.rotation.y=Math.PI;back.position.z=-.415;phone.add(back);
const logoMesh=new THREE.Mesh(new THREE.PlaneGeometry(3.3,3.3*LOGO.image.height/LOGO.image.width),reg(new THREE.MeshBasicMaterial({map:LOGO,transparent:true,toneMapped:false})));logoMesh.rotation.y=Math.PI;logoMesh.position.set(0,-1.2,-.42);phone.add(logoMesh);
// camera bump
const bump=new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(3.1,3.1,.85),{depth:.12,bevelEnabled:true,bevelThickness:.05,bevelSize:.05,bevelSegments:4,curveSegments:20}),reg(new THREE.MeshPhysicalMaterial({color:0x182a63,metalness:.6,roughness:.25,clearcoat:1})));bump.rotation.y=Math.PI;bump.position.set(1.85,5.5,-.55);phone.add(bump);
for(const [lx,ly] of [[.72,.72],[-.72,.72],[0,-.72]]){const ring=new THREE.Mesh(new THREE.CylinderGeometry(.62,.62,.14,40).rotateX(Math.PI/2),reg(new THREE.MeshStandardMaterial({color:0x8fa3d4,metalness:1,roughness:.2})));const lens=new THREE.Mesh(new THREE.CylinderGeometry(.46,.46,.16,40).rotateX(Math.PI/2),reg(new THREE.MeshPhysicalMaterial({color:0x04060c,metalness:.2,roughness:.05,clearcoat:1,reflectivity:1})));const glint=new THREE.Mesh(new THREE.CircleGeometry(.16,24),reg(new THREE.MeshBasicMaterial({color:0x5b8dff,transparent:true,opacity:.55})));
 for(const m of [ring,lens,glint]){m.position.set(1.85-lx,5.5+ly,-.7);phone.add(m);}lens.position.z=-.72;glint.rotation.y=Math.PI;glint.position.z=-.805;glint.position.x=1.85-lx+.12;glint.position.y=5.5+ly+.12;}
for(const [x,y,h] of [[-3.66,3.6,1.0],[-3.66,2.2,1.0],[3.66,3.0,1.6]]){const b=new THREE.Mesh(new THREE.BoxGeometry(.14,h,.22),frameMat);b.position.set(x,y,0);phone.add(b);}

/* ---------- glow, particles ---------- */
const [rc,rx]=mkCanvas(256,256);{const g=rx.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba(90,150,255,.9)');g.addColorStop(.4,'rgba(70,110,255,.35)');g.addColorStop(1,'rgba(40,70,255,0)');rx.fillStyle=g;rx.fillRect(0,0,256,256);}
const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:tex(rc),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.75}));glow.scale.set(34,34,1);glow.position.set(0,0,-6);scene.add(glow);
const glow2=new THREE.Sprite(new THREE.SpriteMaterial({map:tex(rc),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.4,color:0xa070ff}));glow2.scale.set(26,26,1);glow2.position.set(5,-8,-4);scene.add(glow2);
const PN=260;const ppos=new Float32Array(PN*3),pseed=[];
for(let i=0;i<PN;i++){const x=(Math.random()-.5)*34,y=(Math.random()-.5)*50,z=-10+Math.random()*24;ppos.set([x,y,z],i*3);pseed.push(Math.random()*6.28);}
const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(ppos.slice(),3));
const [dc,dx]=mkCanvas(64,64);{const g=dx.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(1,'rgba(255,255,255,0)');dx.fillStyle=g;dx.fillRect(0,0,64,64);}
const pts=new THREE.Points(pg,new THREE.PointsMaterial({size:.34,map:tex(dc),transparent:true,opacity:.7,depthWrite:false,blending:THREE.AdditiveBlending,color:0xbcd6ff,sizeAttenuation:true}));scene.add(pts);
const rimL=new THREE.PointLight(0x5aa0ff,900,80);rimL.position.set(-14,8,10);scene.add(rimL);
const rimR=new THREE.PointLight(0xb070ff,700,80);rimR.position.set(14,-6,10);scene.add(rimR);
const keyL=new THREE.DirectionalLight(0xffffff,1.1);keyL.position.set(8,14,20);scene.add(keyL);

/* ---------- floating cards ---------- */
function card(w,h,draw,k=240){const [c,x]=mkCanvas(Math.round(w*k),Math.round(h*k));x.scale(k,k);draw(x,w,h);const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:tex(c),transparent:true,toneMapped:false,opacity:0,depthWrite:false}));m.userData={w,h};m.renderOrder=5;return m;}
function panel(x,w,h,fill='rgba(255,255,255,.96)',r=.28){x.shadowColor='rgba(8,20,60,.45)';x.shadowBlur=.55;x.shadowOffsetY=.18;rr(x,.18,.1,w-.36,h-.36,r);x.fillStyle=fill;x.fill();x.shadowColor='transparent';}
const F='Inter,sans-serif';
const cards={};
cards.ai=card(4.6,2.6,(x,w,h)=>{panel(x,w,h);x.fillStyle='#0f2a6b';x.font=`700 .26px ${F}`;x.fillText('AI',.55,.72);x.fillStyle='#e8f0ff';rr(x,.55,.95,w-1.5,.62,.3);x.fill();x.fillStyle='#17306b';x.font=`600 .27px ${F}`;x.fillText(LAB.ask,.78,1.37);
 x.fillStyle='#2563eb';rr(x,.55,1.68,w-1.3,.62,.3);x.fill();x.fillStyle='#fff';x.font=`600 .27px ${F}`;x.fillText(LAB.reply,.78,2.1);});
cards.slots=card(4.4,2.2,(x,w,h)=>{panel(x,w,h);x.fillStyle='#51607e';x.font=`600 .24px ${F}`;x.fillText(LAB.slotT,.55,.7);
 [['09:30',0],['10:30',1],['11:30',0]].forEach(([t,on],i)=>{const px=.55+i*1.28;rr(x,px,.98,1.12,.62,.31);x.fillStyle=on?'#2563eb':'#eaf0fb';x.fill();x.fillStyle=on?'#fff':'#26407a';x.font=`700 .28px ${F}`;x.fillText(t,px+.18,1.4);});
 x.fillStyle='#1b9a5e';x.font=`700 .24px ${F}`;x.fillText('✓ '+LAB.notifT,.55,1.9);});
cards.notif=card(5.0,1.7,(x,w,h)=>{panel(x,w,h,'rgba(250,251,255,.97)');rr(x,.5,.45,.78,.78,.2);x.fillStyle='#0b1f4d';x.fill();x.drawImage(LOGO.image,.58,.5,.62,.62*LOGO.image.height/LOGO.image.width);
 x.fillStyle='#0f1c3d';x.font=`700 .27px ${F}`;x.fillText(LAB.notifT,1.5,.72);x.fillStyle='#4b5a7a';x.font=`500 .22px ${F}`;x.fillText(LAB.notifS,1.5,1.07);});
cards.rem=card(4.9,1.9,(x,w,h)=>{panel(x,w,h);x.fillStyle='#e8f0ff';x.beginPath();x.arc(.95,.95,.38,0,7);x.fill();x.fillStyle='#2563eb';x.font=`700 .42px ${F}`;x.fillText('🔔',.74,1.1);x.fillStyle='#0f1c3d';x.font=`700 .27px ${F}`;x.fillText(LAB.remT,1.55,.78);x.fillStyle='#4b5a7a';x.font=`500 .2px ${F}`;wrapTxt(x,LAB.remS,1.55,1.12,w-2.2,.27);});
cards.req=card(4.9,3.0,(x,w,h)=>{panel(x,w,h);x.fillStyle='#0f1c3d';x.font=`700 .3px ${F}`;x.fillText(LAB.reqT,.55,.78);
 LAB.names.forEach((n,i)=>{const y=1.0+i*.62;x.fillStyle='#4b5a7a';x.font=`600 .23px ${F}`;x.fillText(n,.55,y+.42);rr(x,w-2.2,y+.08,1.7,.46,.23);x.fillStyle=i==0?'#2563eb':'#eaf0fb';x.fill();x.fillStyle=i==0?'#fff':'#26407a';x.font=`700 .19px ${F}`;x.fillText(LAB.reqB,w-2.2+.2,y+.4);});});
cards.ok=card(4.6,1.7,(x,w,h)=>{panel(x,w,h);x.fillStyle='#d9f5e7';x.beginPath();x.arc(.95,.82,.38,0,7);x.fill();x.fillStyle='#16a05a';x.font=`700 .5px ${F}`;x.fillText('✓',.74,.99);x.fillStyle='#0f1c3d';x.font=`700 .27px ${F}`;x.fillText(LAB.okT,1.5,.72);x.fillStyle='#4b5a7a';x.font=`500 .2px ${F}`;x.fillText(LAB.okS,1.5,1.05);});
cards.sch=card(4.8,2.5,(x,w,h)=>{panel(x,w,h);x.fillStyle='#0f1c3d';x.font=`700 .28px ${F}`;x.fillText(LAB.schT,.55,.74);
 const cols=['#cfe0ff','#d9f5e7','#ece4ff'];for(let r=0;r<3;r++)for(let c=0;c<5;c++){const on=(r*3+c*2)%4<2;rr(x,.55+c*.76,1.0+r*.42,.66,.32,.1);x.fillStyle=on?cols[r]:'#f1f4fa';x.fill();}});
for(const k in cards){cards[k].visible=true;scene.add(cards[k]);}

/* ---------- clinic world ---------- */
const clinic=new THREE.Group();clinic.visible=false;scene.add(clinic);
const CL_POS=new THREE.Vector3(0,-3,-36),CL_SC=.72;
clinic.position.copy(CL_POS);clinic.scale.setScalar(CL_SC);clinic.rotation.y=Math.PI/2;
const cm={wall:new THREE.MeshStandardMaterial({color:0xf3f6fc,roughness:.9}),trim:new THREE.MeshStandardMaterial({color:0xc9d8f2,roughness:.7}),
 slab:new THREE.MeshStandardMaterial({color:0xaec2e6,roughness:.6}),glassSlab:new THREE.MeshStandardMaterial({color:0x8fb4f5,roughness:.2,metalness:.1,transparent:true,opacity:.34,depthWrite:false}),
 mint:new THREE.MeshStandardMaterial({color:0xa9e0c5,roughness:.7}),blue:new THREE.MeshStandardMaterial({color:0xb3cdf5,roughness:.7}),lav:new THREE.MeshStandardMaterial({color:0xcdbff2,roughness:.7}),
 desk:new THREE.MeshStandardMaterial({color:0x8aa5d6,roughness:.5}),wood:new THREE.MeshStandardMaterial({color:0xc9a574,roughness:.6}),chair:new THREE.MeshStandardMaterial({color:0x2f7fb0,roughness:.6}),
 glass:new THREE.MeshStandardMaterial({color:0xbfe3ff,roughness:.05,metalness:.2,transparent:true,opacity:.4,depthWrite:false}),plant:new THREE.MeshStandardMaterial({color:0x4a9e6d,roughness:.8}),
 target:new THREE.MeshStandardMaterial({color:0xbff3ff,emissive:0x35c5ff,emissiveIntensity:.5,roughness:.5})};
function bx(x,y,z,w,h,d,m,cast=true,recv=true){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y+h/2,z);o.castShadow=cast;o.receiveShadow=recv;clinic.add(o);return o;}
const FL=[0,6.5],HX=21,HZ=15,WH=3.2,WT=.42;
function wallsX(y,z,x0,x1,gaps=[]){let a=x0;for(const [g0,g1] of [...gaps,[x1,x1]]){if(g0>a)bx((a+g0)/2,y,z,g0-a,WH,WT,cm.wall);a=g1;}}
function wallsZ(y,x,z0,z1,gaps=[]){let a=z0;for(const [g0,g1] of [...gaps,[z1,z1]]){if(g0>a)bx(x,y,(a+g0)/2,WT,WH,g0-a,cm.wall);a=g1;}}
function building(y,glass){
 bx(0,y-.5,0,HX*2,.5,HZ*2,glass?cm.glassSlab:cm.slab,false,true);
 // outer walls
 wallsX(y,-HZ,-HX,HX);wallsZ(y,-HX,-HZ,HZ);wallsZ(y,HX,-HZ,HZ);
 wallsX(y,HZ,-HX,HX,y===0?[[-3,3]]:[]);
 // corridor walls (z=±2) with door gaps to the north rooms
 wallsX(y,-2.2,-HX,HX,[[-13.2,-10.8],[-1.2,1.2],[10.8,13.2]]);
 // room dividers
 wallsZ(y,-7,-HZ,-2.2);wallsZ(y,7,-HZ,-2.2);
 bx(-14,y+.02,-8.6,13.4,.04,13,y===0?cm.blue:cm.mint,false,true);bx(0,y+.02,-8.6,13.2,.04,13,y===0?cm.lav:cm.blue,false,true);bx(14,y+.02,-8.6,13.4,.04,13,y===0?cm.mint:cm.lav,false,true);
 // south side partition
 wallsX(y,2.2,-HX,HX,y===0?[[-13,-4],[-3,3],[4,9]]:[[-13.2,-10.8],[10.8,13.2]]);
 if(y>0){wallsZ(y,-7,2.2,HZ);wallsZ(y,7,2.2,HZ);}
 bx(-14,y+.02,8.6,13.4,.04,11,y===0?cm.mint:cm.blue,false,true);
}
building(FL[0],false);building(FL[1],true);
// ground plane under building
const gnd=new THREE.Mesh(new THREE.CylinderGeometry(34,34,.4,64),new THREE.MeshStandardMaterial({color:0x93abd6,roughness:.95}));gnd.position.y=-.9;gnd.receiveShadow=true;clinic.add(gnd);
// furniture floor 1: reception desk, waiting chairs, plants
bx(7,0,9,6,1.2,1.8,cm.desk);bx(7,1.2,9,6.2,.25,2,cm.wood);bx(7,1.45,8.4,1.8,1.1,.25,cm.glass);
for(let i=0;i<3;i++){bx(-14+i*3.4,0,9.5,2.2,.7,1.4,cm.chair);bx(-14+i*3.4,.7,10.1,2.2,1.1,.3,cm.chair);}
bx(-10,0,5,1.2,.9,1.2,cm.wood);for(const [x,z] of [[-18,12],[18,12],[18,-0.1]]){bx(x,0,z,1.2,.8,1.2,cm.wood);const s=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),cm.plant);s.position.set(x,2,z);s.scale.set(.9,1.1,.9);s.castShadow=true;clinic.add(s);}
// lift shaft (spans both floors)
const lift=new THREE.Mesh(new THREE.BoxGeometry(4.2,FL[1]+WH+.2,4.2),cm.glass);lift.position.set(16,(FL[1]+WH)/2,0);clinic.add(lift);
for(const [dx,dz] of [[-2.1,-2.1],[2.1,-2.1],[-2.1,2.1],[2.1,2.1]])bx(16+dx,0,dz,.3,FL[1]+WH,.3,cm.trim);
// stairs
for(let i=0;i<8;i++)bx(-18+i*0.0,i*.8,-0.0+0,0,0,0,cm.wall);
// floor-2 furniture + target room
for(let i=0;i<2;i++){bx(-14+i*13,FL[1],-9,5,1,2,cm.desk);}
const targetFloor=bx(-14,FL[1]+.03,-8.6,13.2,.05,12.6,cm.target,false,true);
for(const x of [-14,0,14])if(x!==-14){bx(x,FL[1],-9.5,2.6,1.6,1.4,cm.chair);}
bx(-14,FL[1],-11,3.4,1.1,1.8,cm.desk);bx(-17.5,FL[1],-6,1.4,.8,1.4,cm.wood);
// beacon
const [bcn,bcx]=mkCanvas(64,256);{const g=bcx.createLinearGradient(0,256,0,0);g.addColorStop(0,'rgba(80,220,255,.95)');g.addColorStop(1,'rgba(80,220,255,0)');bcx.fillStyle=g;bcx.fillRect(0,0,64,256);}
const beacon=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.4,9,32,1,true),new THREE.MeshBasicMaterial({map:tex(bcn),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,opacity:0}));beacon.position.set(-12,FL[1]+4.5,-6);clinic.add(beacon);
const disc=new THREE.Mesh(new THREE.RingGeometry(.2,2.4,48),new THREE.MeshBasicMaterial({color:0x35c5ff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));disc.rotation.x=-Math.PI/2;disc.position.set(-12,FL[1]+.12,-6);clinic.add(disc);
// lights for clinic
const sun=new THREE.DirectionalLight(0xfff0dc,2.2);sun.position.set(-26,46,30);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);const sc=sun.shadow.camera;sc.left=-34;sc.right=34;sc.top=34;sc.bottom=-34;sc.near=5;sc.far=140;sun.shadow.bias=-.0006;sun.shadow.radius=3;
sun.target.position.set(0,0,0);clinic.add(sun);clinic.add(sun.target);
const hemi=new THREE.HemisphereLight(0xdcecff,0x8a9cc0,.5);clinic.add(hemi);

/* route */
const WP=[[0,14.8],[0,0],[16,0]];
const P1=[new THREE.Vector3(0,.16,16.5),new THREE.Vector3(0,.16,0),new THREE.Vector3(16,.16,0),new THREE.Vector3(16,FL[1]+.16,0),new THREE.Vector3(-12,FL[1]+.16,0),new THREE.Vector3(-12,FL[1]+.16,-6)];
function rounded(poly,r=2.2,n=7){const out=[poly[0].clone()];for(let i=1;i<poly.length-1;i++){const a=poly[i-1],b=poly[i],c=poly[i+1];const d1=b.clone().sub(a),d2=c.clone().sub(b);const rr_=Math.min(r,d1.length()/2.1,d2.length()/2.1);if(Math.abs(d1.clone().normalize().dot(d2.clone().normalize()))>.999||d1.y!==0||d2.y!==0){out.push(b.clone());continue;}const p0=b.clone().sub(d1.clone().normalize().multiplyScalar(rr_)),p1=b.clone().add(d2.clone().normalize().multiplyScalar(rr_));for(let k=0;k<=n;k++){const t=k/n;out.push(p0.clone().multiplyScalar((1-t)*(1-t)).add(b.clone().multiplyScalar(2*t*(1-t))).add(p1.clone().multiplyScalar(t*t)));}}out.push(poly.at(-1).clone());return out;}
const poly=rounded(P1);
// dense sampling by arclength
const samples=[];{let L=0;samples.push({p:poly[0].clone(),s:0});for(let i=1;i<poly.length;i++){const d=poly[i].distanceTo(poly[i-1]);const n=Math.max(1,Math.ceil(d/.35));for(let k=1;k<=n;k++){L+=d/n;samples.push({p:poly[i-1].clone().lerp(poly[i],k/n),s:L});}}}
const LEN=samples.at(-1).s;
function pathAt(s){s=clamp(s,0,LEN);let lo=0,hi=samples.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(samples[m].s<s)lo=m;else hi=m;}const a=samples[lo],b=samples[hi];const t=(s-a.s)/((b.s-a.s)||1);return a.p.clone().lerp(b.p,t);}
const curve=new THREE.CatmullRomCurve3(samples.filter((_,i)=>i%3===0||i===samples.length-1).map(s=>s.p),false,'centripetal');
const TUB=500;
const tubeGeo=new THREE.TubeGeometry(curve,TUB,.2,10,false);
const tubeGlow=new THREE.TubeGeometry(curve,TUB,.55,10,false);
const [dtc,dtx]=mkCanvas(128,16);{dtx.clearRect(0,0,128,16);const g=dtx.createLinearGradient(0,0,128,0);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.55,'rgba(255,255,255,1)');g.addColorStop(1,'rgba(255,255,255,1)');dtx.fillStyle=g;dtx.fillRect(0,0,76,16);}
const dashTex=tex(dtc);dashTex.colorSpace=THREE.NoColorSpace;dashTex.wrapS=THREE.RepeatWrapping;dashTex.repeat.set(Math.round(LEN/2.4),1);
const tubeBase=new THREE.Mesh(tubeGeo,new THREE.MeshBasicMaterial({color:0x1d6fff,toneMapped:false}));
const tubeDash=new THREE.Mesh(new THREE.TubeGeometry(curve,TUB,.215,10,false),new THREE.MeshBasicMaterial({color:0xaef0ff,alphaMap:dashTex,transparent:true,toneMapped:false,depthWrite:false}));
const tubeGl=new THREE.Mesh(tubeGlow,new THREE.MeshBasicMaterial({color:0x35b0ff,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
for(const t of [tubeBase,tubeDash,tubeGl]){t.renderOrder=3;clinic.add(t);}
const idxPer=10*6;
function setProgress(p){const n=Math.floor(clamp(p)*TUB);for(const t of [tubeBase,tubeDash,tubeGl])t.geometry.setDrawRange(0,n*idxPer);}
// marker
const marker=new THREE.Group();clinic.add(marker);
const mDot=new THREE.Mesh(new THREE.SphereGeometry(.62,24,16),new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}));marker.add(mDot);
const mIn=new THREE.Mesh(new THREE.SphereGeometry(.42,24,16),new THREE.MeshBasicMaterial({color:0x2563eb,toneMapped:false}));mIn.scale.setScalar(1.02);mIn.position.z=.0;marker.add(mIn);
const mHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:tex(rc),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.9}));mHalo.scale.set(5.5,5.5,1);marker.add(mHalo);
const mRing=new THREE.Mesh(new THREE.RingGeometry(.9,1.05,40),new THREE.MeshBasicMaterial({color:0x7fd8ff,transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));mRing.rotation.x=-Math.PI/2;mRing.position.y=-.55;marker.add(mRing);
// labels
function label(text,accent=false){const [c,x]=mkCanvas(512,128);x.font='700 46px Inter,sans-serif';const tw=x.measureText(text).width;const w=tw+84;rr(x,256-w/2,18,w,92,46);x.fillStyle=accent?'#2563eb':'rgba(255,255,255,.96)';x.shadowColor='rgba(10,30,80,.35)';x.shadowBlur=14;x.shadowOffsetY=4;x.fill();x.shadowColor='transparent';x.fillStyle=accent?'#fff':'#12306d';x.textAlign='center';x.fillText(text,256,80);
 const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex(c),transparent:true,depthTest:false,opacity:0}));s.scale.set(6.6,1.65,1);s.renderOrder=20;clinic.add(s);return s;}
const labels=[label(LAB.route[0]),label(LAB.route[1]),label(LAB.route[2]),label(LAB.route[3],true)];
const labelAt=[pathAt(0).add(new THREE.Vector3(0,3.2,-1.5)),new THREE.Vector3(7,3.8,9),pathAt(LEN*.62).add(new THREE.Vector3(0,3.4,0)).setY(FL[0]+4.6),new THREE.Vector3(-12,FL[1]+5.2,-6)];
labelAt[2]=new THREE.Vector3(16,FL[1]+5.6,4.2);
labels.forEach((l,i)=>l.position.copy(labelAt[i]));
// arclength fractions where the marker passes each label
const sAt=[0,.14,.46,1];

/* camera path for route beat: simulated once, smoothed */
const horizDir=s=>{const a=pathAt(s),b=pathAt(Math.min(LEN,s+3.2));const d=new THREE.Vector3(b.x-a.x,0,b.z-a.z);return d.length()<1e-3?null:d.normalize();};
const CAMN=700;const camPos=[],camLook=[];
{let dirv=new THREE.Vector3(0,0,-1);let cp=null,cl=null;
 for(let i=0;i<=CAMN;i++){const u=i/CAMN;const s=LEN*routeS(u);const m=pathAt(s);const hd=horizDir(s);if(hd)dirv.lerp(hd,.06).normalize();
  const chasePos=m.clone().sub(dirv.clone().multiplyScalar(10)).add(new THREE.Vector3(0,8,0));const chaseLook=m.clone().add(dirv.clone().multiplyScalar(5)).add(new THREE.Vector3(0,.4,0));
  const a=-Math.PI/2-.35+u*Math.PI*.8;const orbPos=new THREE.Vector3(Math.sin(a)*mix(58,40,u),mix(52,34,u),Math.cos(a)*mix(58,40,u));const orbLook=new THREE.Vector3(0,2,0);
  const w=sm2(seg(u,.2,.4))*(1-sm2(seg(u,.9,1)));
  const pos=orbPos.clone().lerp(chasePos,w),look=orbLook.clone().lerp(chaseLook,w);
  if(cp){pos.lerp(cp,.55);look.lerp(cl,.5);}cp=pos.clone();cl=look.clone();camPos.push(pos);camLook.push(look);}}
function routeS(u){return sm2(seg(u,.06,.95));}
function sampleArr(arr,u){const f=clamp(u)*CAMN;const i=Math.min(CAMN-1,Math.floor(f));return arr[i].clone().lerp(arr[i+1],f-i);}

/* ---------- subtitles ---------- */
function sentences(t){return t.match(/[^.!?]+[.!?]?/g).map(s=>s.trim()).filter(Boolean);}
const SUB={};for(const b of ORDER){const ss=sentences(TXT[b].replace(/́/g,'').replace('точка ком','.com').replace('dot com','.com'));const tot=ss.reduce((a,s)=>a+s.length,0);let a=0;SUB[b]=ss.map(s=>{const x={s:a/tot,e:(a+s.length)/tot,t:s};a+=s.length;return x;});}
const capEl=$('cap'),headEl=$('head'),flashEl=$('flash'),ctaEl=$('cta');
$('ctaA').textContent=LAB.cta[0];$('ctaB').textContent=LAB.cta[1];
const DEMO=document.createElement('div');DEMO.id='demo';DEMO.textContent=LAB.demo;$('stage').appendChild(DEMO);

/* ---------- main timeline ---------- */
const place=(m,x,y,z,ry=0,s=1,op=1)=>{m.position.set(x,y,z);m.rotation.set(0,ry,0);m.scale.setScalar(s);m.material.opacity=op;m.visible=op>.002;};
function showCard(k,t0,t1,x,y,z,ry,bob,t,hold=1){const m=cards[k];const a=sm(seg(t,t0,t0+.5)),b=1-sm(seg(t,t1-.4,t1));const op=a*b*hold;const pop=mix(.6,1,outCub(seg(t,t0,t0+.6)));place(m,x,y+Math.sin(t*1.7+bob)*.18,z,ry,pop,op);}
function setScreen(a,b,mixv){scrA.material.map=SHOT[a];scrB.material.map=SHOT[b];scrB.material.opacity=mixv*scrA.material.opacity;}
function phoneOpacity(o){for(const m of phoneMats){m.transparent=true;}scrA.material.opacity=o;frameMat.opacity=o;bezel.material.opacity=o;island.material.opacity=o;glare.material.opacity=.22*o;back.material.opacity=o;logoMesh.material.opacity=o;bump.material.opacity=o;phone.visible=o>.003;}

const state={};
window.renderAt=function(T){
 T=clamp(T,0,TOTAL-1e-4);
 let b='h';for(const k of ORDER)if(T>=beats[k].s)b=k;const B=beats[b];const t=T-B.s;const u=t/B.d;
 // defaults
 let inside=0,flash=0,camFov=28,fovK=0;
 phoneRoot.position.set(0,0,0);phoneRoot.rotation.set(0,0,0);phoneRoot.scale.setScalar(1);
 let yaw=0,pitch=0,roll=0,cam=new THREE.Vector3(0,0,47),look=new THREE.Vector3(0,0,0);let po=1;
 setScreen('home','ai',0);
 for(const k in cards)cards[k].visible=false;
 let head=LAB.head[b];
 const bob=Math.sin(T*1.6)*.16;
 if(b==='h'){
  const r=sm2(seg(t,0,3.4));yaw=mix(Math.PI*1.12,-.28,r);pitch=mix(.25,.04,r);const s=mix(.55,1,sm2(seg(t,0,2.6)));phoneRoot.scale.setScalar(s);phoneRoot.position.y=bob+mix(-3,0,sm2(seg(t,0,2.8)));
  cam.set(0,0,mix(60,52,sm2(seg(t,0,B.d))));po=1;
 }else if(b==='f'){
  yaw=-.28+Math.sin(u*Math.PI*1.2)*.5+u*.25;pitch=.05+Math.sin(u*5)*.03;phoneRoot.position.y=bob;
  cam.set(Math.sin(u*2.2)*1.2,Math.sin(u*3)*.4,mix(52,48.5,u));
  setScreen(u<.5?'home':'ai',u<.5?'ai':'clinics',u<.5?sm(seg(u,.28,.4)):sm(seg(u,.62,.74)));
  showCard('ai',.9,B.d*.5,-3.1,5.6,3.2,.28,0,t);showCard('slots',B.d*.36,B.d*.78,3.0,-1.2,3.6,-.3,1,t);showCard('notif',B.d*.55,B.d-.3,-2.9,-5.4,4.2,.22,2,t);showCard('rem',B.d*.72,B.d+.4,3.0,6.2,3.0,-.25,3,t);
 }else if(b==='d'){
  const e=u;const z=mix(52,.42,inCub(seg(e,0,.74)));yaw=mix(-.12,0,sm2(seg(e,0,.5)));pitch=0;phoneRoot.position.y=0;
  setScreen('route','route',0);
  cam.set(0,0,z);fovK=sm2(seg(e,.35,.78));camFov=mix(28,66,fovK);
  roll=0;
  flash=sm(seg(e,.62,.8))*(1-sm(seg(e,.84,1)));
  if(e>=.78){inside=1;cam.set(0,mix(0,9,sm2(seg(e,.78,1))),mix(.42,-2,sm2(seg(e,.78,1))));look.set(0,mix(0,-3,sm2(seg(e,.78,1))),mix(-20,-36,sm2(seg(e,.78,1))));camFov=mix(66,58,sm2(seg(e,.78,1)));po=0;}
  else{look.set(0,0,0);po=1;}
  if(e<.78&&e>.66)po=1-sm(seg(e,.7,.78))*0;
  if(e<.45){showCard('rem',-9,0,0,0,0,0,0,t);}
 }else if(b==='r'){
  inside=1;po=0;camFov=52;const rs=routeS(u);const sP=LEN*rs;
  cam.copy(clinic.localToWorld(sampleArr(camPos,u)));look.copy(clinic.localToWorld(sampleArr(camLook,u)));{const k=sm2(seg(u,0,.16));cam.lerpVectors(new THREE.Vector3(0,9,-2),cam,k);look.lerpVectors(new THREE.Vector3(0,-3,-36),look,k);}
  camFov=mix(58,60,sm2(seg(u,.2,.4)))-mix(0,6,sm2(seg(u,.9,1)));
  setProgress(rs);const mp=pathAt(sP);marker.position.copy(mp).add(new THREE.Vector3(0,.8,0));
  for(const k in cards)cards[k].visible=false;
 }else if(b==='a'){
  const ex=.4;
  if(u<ex){inside=1;po=0;const w=sm2(seg(u,0,.7));const c0=clinic.localToWorld(sampleArr(camPos,1)),l0=clinic.localToWorld(sampleArr(camLook,1));const c1=new THREE.Vector3(0,9,-2),l1=new THREE.Vector3(0,-3,-36);cam.copy(c0).lerp(c1,w);look.copy(l0).lerp(l1,w);camFov=mix(54,58,w);
   flash=sm(seg(u,.28,.4));}
  else{inside=0;const e=seg(u,ex,1);const k=sm2(seg(e,0,.55));cam.set(0,mix(4.6,0,sm2(seg(e,0,.2)))*0,mix(.42,50,k));cam.y=mix(1.2,0,k);look.set(0,0,0);camFov=mix(66,28,sm2(seg(e,0,.5)));po=sm(seg(e,0,.12));flash=1-sm(seg(e,0,.22));
   yaw=mix(.0,-.22,sm2(seg(e,.3,1)))+Math.sin(e*3)*.08;phoneRoot.position.y=bob;setScreen('route','clinics',sm(seg(e,.3,.45)));
   const tt=(u-ex)*B.d;
   showCard('req',.35*B.d+.1,B.d+1,-3.0,5.4,3.4,.3,0,t-0*tt);showCard('ok',.62*B.d,B.d+1,3.0,.4,3.8,-.3,1,t);showCard('sch',.78*B.d,B.d+1,-2.8,-5.5,3.9,.26,2,t);
  }
 }else{ // outro
  const e=u;inside=0;yaw=mix(-.22,Math.PI*1.4,sm2(seg(e,0,.5)));phoneRoot.position.set(mix(0,0,e),mix(bob,3,sm2(seg(e,0,.5))),mix(0,-14,sm2(seg(e,0,.5))));phoneRoot.scale.setScalar(mix(1,.35,sm2(seg(e,0,.5))));po=1-sm(seg(e,.05,.3));
  cam.set(0,0,mix(50,54,e));camFov=28;
 }
 // apply
 phoneRoot.rotation.set(pitch,yaw,roll);
 phone.rotation.set(0,0,0);
 phoneOpacity(po);
 scrB.material.opacity=Math.min(scrB.material.opacity,po);
 glareTex.offset.x=Math.sin(yaw*1.6)*.9;
 clinic.visible=inside>0;
 const inl=inside>0;
 scene.background.copy(inl?BG_LIGHT:BG_DARK);
 glow.visible=!inl;glow2.visible=!inl;pts.visible=!inl;rimL.visible=!inl;rimR.visible=!inl;keyL.visible=!inl;
 scene.environmentIntensity=inl?.25:.85;renderer.toneMappingExposure=inl?.95:1.0;$('vig').style.opacity=inl?.5:1;
 camera.fov=camFov;camera.updateProjectionMatrix();camera.position.copy(cam);camera.lookAt(look);
 camera.rotateZ(roll);
 // particles drift
 const pa=pg.attributes.position;for(let i=0;i<PN;i++){pa.setY(i,ppos[i*3+1]+Math.sin(T*.6+pseed[i])*.8+((T*.6)%1)*0);pa.setX(i,ppos[i*3]+Math.cos(T*.4+pseed[i])*.6);}pa.needsUpdate=true;
 // clinic dynamic
 if(inl){
  const rsNow=(b==='r')?routeS(u):(b==='a'?1:0);
  if(b==='d'||b==='a')setProgress(b==='a'?1:0);
  mHalo.material.opacity=.7+.2*Math.sin(T*5);mRing.scale.setScalar(1+((T*1.2)%1)*1.4);mRing.material.opacity=.7*(1-((T*1.2)%1));
  marker.visible=(b==='r')||(b==='a');
  if(b==='a')marker.position.copy(pathAt(LEN)).add(new THREE.Vector3(0,.8,0));
  dashTex.offset.x=-(T*1.1)%1;
  const arr=(b==='a')?1:rsNow;
  [0,1,2,3].forEach(i=>{const th=[.0,.16,.5,.9][i];const o=sm(seg(arr,th,th+.07))*(b==='a'?1:1);labels[i].material.opacity=o;});
  const done=sm(seg(arr,.9,1));beacon.material.opacity=.1+done*.38;disc.material.opacity=.15+done*.7;disc.scale.setScalar(1+.15*Math.sin(T*4));
 }
 // flash & vignette
 flashEl.style.opacity=flash;
 // dom: header
 const dark=!inl;headEl.style.display=(b==='o'||b==='d'||(b==='h'&&t<.5))?'none':'block';
 if(b==='h')headEl.style.display=sm(seg(t,.9,1.6))>.05?'block':'none';
 headEl.style.opacity=b==='h'?sm(seg(t,.9,1.6)):(b==='d'?0:(b==='a'?sm(seg(u,.62,.74)):1));
 headEl.innerHTML=head[0]?`<small>${head[0]}</small>${head[1].replace(/\n/g,'<br>')}`:'';
 headEl.style.color=inl?'#0f2a6b':'#fff';headEl.querySelectorAll('small').forEach(x=>x.style.color=inl?'#2563eb':'#7dbbff');headEl.style.textShadow=inl?'none':'0 2px 24px rgba(0,0,0,.25)';
 $('brand').style.color=inl?'rgba(15,42,107,.6)':'rgba(255,255,255,.7)';
 DEMO.style.color=inl?'rgba(15,42,107,.45)':'rgba(255,255,255,.55)';
 // subtitle
 const vt=(t-.35)/Math.max(B.v,.1);let line='';if(vt>=0&&vt<=1.04)for(const s of SUB[b])if(vt>=s.s-.001&&vt<=s.e+.04)line=s.t;
 capEl.textContent=line;capEl.style.opacity=line?1:0;
 capEl.style.background=inl?'rgba(255,255,255,.82)':'rgba(10,24,56,.62)';capEl.style.color=inl?'#0f2a6b':'#fff';
 // cta
 const ctaO=b==='o'?sm(seg(t,1.6,2.6)):0;ctaEl.style.opacity=ctaO;ctaEl.style.pointerEvents='none';
 if(b==='o'){capEl.style.opacity=0;}
 renderer.render(scene,camera);
};
window.READY=true;
