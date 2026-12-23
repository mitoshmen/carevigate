// Timeline of the big trailer. window.renderAt(T) draws one finished frame; window.saveAt(T,i) also posts it to the render server.
import {THREE,LANG,W,H,renderer,canvas,clamp,seg,sm,cv,basic,plane,F6,fitFont} from './engine.js';
import {TX} from './text.js';
const Q=new URLSearchParams(location.search),ONLY=Q.get('only')?Q.get('only').split(','):null,DRAFT=+(Q.get('draft')||0);
const mods={};for(const n of ['cold','app','clinic','end'])try{Object.assign(mods,await import(`./sets_${n}.js`));}catch(e){if(!/Failed to fetch/.test(e.message))throw e;console.log('no module',n);}
// [set, start, length, options]: each language has its own opening, then one shared story
const COLD={
 ru:[['night',0,6],['signs',6,2],['call',8,2],['oldHall',10,2,{q:true}]],
 kk:[['oldHall',0,6],['signs',6,2],['floors',8,2],['oldHall',10,2,{q:true}]],
 en:[['call',0,6,{long:true}],['signs',6,2],['pins',8,2],['oldHall',10,2,{q:true}]]}[LANG];
const SHOTS=[...COLD,['slams',12,2],['maze',14,4],['turn',18,6],['logo',24,6],['ai',30,6.5],['sos',36.5,3.5],['book',40,10],['dive',50,2],['ext',52,4],['hall',56,5],['lift',61,3],['corr',64,6],
 ['meds',70,2],['papers',72,2],['diary',74,2],['pharm',76,2],['words',78,4],['wall',82,4],['desk',86,6],['count',92,4.3],['end',97,7]]
 .map(([n,s,d,o])=>({n,s,d,o,make:mods[n]}));
const shotAt=T=>SHOTS.find(x=>T>=x.s-1e-6&&T<x.s+x.d-1e-6);
async function get(x){if(!x.set)x.set=await x.make(x.o||{});return x.set;}
/* ---- overlay: fades, flashes, small label ---- */
const hud=new THREE.Scene(),hc=new THREE.OrthographicCamera(-W/2,W/2,H/2,-H/2,-10,10);
const black=plane(W,H,basic({color:0x000000,opacity:0,depthTest:false}));black.renderOrder=90;hud.add(black);const white=plane(W,H,basic({color:0xdfeaff,opacity:0,depthTest:false,blending:THREE.AdditiveBlending}));white.renderOrder=91;hud.add(white);
// a cut on a beat is a burst of light from the middle, not a grey veil; only the three white-outs fill the frame
const burst=plane(W*1.25,H*1.5,basic({color:0xcfe0ff,opacity:0,depthTest:false,blending:THREE.AdditiveBlending,map:cv(256,256,x=>{const g=x.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.42)');g.addColorStop(.7,'rgba(255,255,255,.10)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,256,256);})}));burst.renderOrder=91;hud.add(burst);
const demo=plane(300,30,basic({map:cv(300,30,x=>{x.font=`15px ${F6}`;x.letterSpacing='3px';x.fillStyle='rgba(255,255,255,.55)';x.fillText(TX.demo.toUpperCase(),8,21);},2),depthTest:false}),-W/2+186,-H/2+30,0);demo.renderOrder=80;hud.add(demo);
const FULL=[[24,1,8],[52,.9,11],[56,.75,9],[70,1,12]],FL=[[24,1,4],[72,.6,9],[74,.6,9],[76,.6,9],[78,.6,11],[82,.9,6],[92,.7,8],[94,.45,10],[95,.45,10],[97,.95,5]];
function overlay(T){let w=0,u=0;for(const [t,a,k] of FULL)if(T>=t)w=Math.max(w,a*Math.exp(-(T-t)*k));for(const [t,a,k] of FL)if(T>=t)u=Math.max(u,a*Math.exp(-(T-t)*k));burst.material.opacity=u;burst.visible=u>.003;w=Math.max(w,seg(T,69.45,70)**1.8*(T<70?1:0),seg(T,51.5,52)**4*(T<52?.9:0),seg(T,55.55,56)**2*(T<56?.75:0));white.material.opacity=w;white.visible=w>.003;
 let b=1-sm(seg(T,0,.8));b=Math.max(b,T<18?sm(seg(T,17.7,18)):0);if(T>=5.86&&T<6)b=1;b=Math.max(b,T>=96.05&&T<97?1:0,T>=103.2?sm(seg(T,103.2,103.95)):0);black.material.opacity=b;black.visible=b>.003;
 const d=(T>=30&&T<51.4)||(T>=70&&T<92)?1:0;demo.visible=d>0;}
/* ---- one frame ---- */
const out=document.getElementById('o'),ox=out.getContext('2d',{alpha:false,willReadFrequently:true});
window.renderAt=async T=>{const x=shotAt(T);overlay(T);if(!x||!x.make){ox.fillStyle='#000';ox.fillRect(0,0,W,H);return x?x.n+' missing':'black';}
 const s=await get(x),n=DRAFT?1:(typeof s.blur==='function'?s.blur(T-x.s):s.blur||1);for(let k=0;k<n;k++){const t=Math.min(x.d-1e-4,T-x.s+k/n*.5/24);if(s.prep)await s.prep(t);s.update(t,T,x.d);renderer.setRenderTarget(null);renderer.clear();renderer.render(s.scene,s.cam);renderer.clearDepth();renderer.render(hud,hc);ox.globalAlpha=1/(k+1);ox.drawImage(canvas,0,0);}ox.globalAlpha=1;return x.n;};
window.saveAt=async(T,i)=>{const n=await window.renderAt(T);const b=await new Promise(r=>out.toBlob(r,'image/jpeg',.965));await fetch('/save?i='+i,{method:'POST',body:b});return n;};
window.SHOTS=SHOTS.map(x=>[x.n,x.s,x.d,!!x.make]);
if(ONLY)for(const x of SHOTS)if(ONLY.includes(x.n))await get(x);
window.READY=true;
