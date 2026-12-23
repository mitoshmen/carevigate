// Shared by the three reels: timing taken from the voice, easing, a phone that shows real screens. The look of each reel lives in its own scene file.
export const L=new URLSearchParams(location.search).get('lang'),stage=document.getElementById('stage');
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,k)=>a+(b-a)*k,seg=(t,a,b)=>clamp((t-a)/(b-a));
export const out=x=>1-Math.pow(1-clamp(x),3),io=x=>{x=clamp(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2},inn=x=>Math.pow(clamp(x),3);
export const back=(x,s=1.7)=>{x=clamp(x)-1;return x*x*((s+1)*x+s)+1};
export const rnd=i=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)};
export const json=async u=>(await fetch(u)).json();
export const time=await json(`work/vo/${L}/time.json`),boxes=await json(`work/ui/${L}/boxes.json`);
export const B=time.beats,TOTAL=time.total;           // B.k = {t0, v0, v1, t1}: beat start, voice start, voice end, beat end
export function el(html='',css='',parent=stage,cls='a'){const e=document.createElement('div');e.className=cls;e.style.cssText=css;e.innerHTML=html;parent.append(e);return e;}
export function set(e,{x=0,y=0,z=0,s=1,sx,sy,r=0,rx=0,ry=0,o=1}={}){if(o<=.003){e.style.visibility='hidden';return;}e.style.visibility='inherit';e.style.opacity=o;e.style.transform=`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotate(${r.toFixed(3)}deg) scale(${((sx??1)*s).toFixed(4)},${((sy??1)*s).toFixed(4)})`;}
export async function fonts(list){for(const[f,u,w,r]of list){const x=new FontFace(f,`url(work/fonts/${u})`,{weight:w,...(r?{unicodeRange:r}:{})});await x.load();document.fonts.add(x);}}
export const CY='U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',CX='U+0460-048F,U+0492-04AF,U+04B2-052F',LA='U+0000-00FF,U+2010-2044,U+20AC,U+2122,U+2190-2199';
// When each phrase of a line is said: silences found in the recording first, letters second.
export const when=(k,i)=>time.phrases[k][i];
export const fit=(e,w,max)=>{let f=max;e.style.fontSize=f+'px';while(e.scrollWidth>w&&f>12){f-=1;e.style.fontSize=f+'px';}return f;};
export function phone({w,h,r=46,pad=10,css='',tap='#111'}){
 const e=el('',`width:${w}px;height:${h}px;border-radius:${r}px;${css}`,stage,'ph'),scr=el('',`left:${pad}px;top:${pad}px;width:${w-2*pad}px;height:${h-2*pad}px;border-radius:${r-pad}px`,e,'scr'),lay=el('','',scr,'lay'),im={};
 for(const k of Object.keys(boxes)){const i=new Image();i.src=`work/ui/${L}/${k}.jpg`;i.style.opacity=0;lay.append(i);im[k]=i;}
 const bx=el('','',lay,'bx'),dot=el('',`background:${tap}55;border:4px solid ${tap}`,lay,'tap'),k0=(w-2*pad)/390;
 return{e,ready:Promise.all(Object.values(im).map(i=>i.decode())),
  // a -> b crossfade by m; y = page offset at the top of the screen, zoom around cx; box = outline around a mark; tapAt = [x,y,phase]
  show({a,b,m=0,y=0,zoom=1,cx=195,box,boxCss='',boxK=0,tapAt}){for(const k in im)im[k].style.opacity=k===a?1:k===b?m:0;if(b)im[b].style.zIndex=1;if(im[a])im[a].style.zIndex=0;
   const k=k0*zoom,x=clamp(-cx*k+(w-2*pad)/2,(w-2*pad)-390*k,0);lay.style.transform=`translate(${x}px,${-y*k}px) scale(${k})`;
   if(box&&boxK>0){const p=6+(1-boxK)*22;bx.style.cssText=`left:${box[0]-p}px;top:${box[1]-p}px;width:${box[2]+2*p}px;height:${box[3]+2*p}px;opacity:${boxK};z-index:3;${boxCss}`;}else bx.style.opacity=0;
   if(tapAt&&tapAt[2]>0&&tapAt[2]<1){const q=tapAt[2],s=q<.45?lerp(1.7,.8,out(q/.45)):lerp(.8,2,out((q-.45)/.55)),o=q<.45?out(q/.3):1-out((q-.45)/.55);dot.style.cssText=`left:${tapAt[0]}px;top:${tapAt[1]}px;opacity:${o};transform:scale(${s});z-index:4;background:${tap}55;border:4px solid ${tap}`;}else dot.style.opacity=0;}};}
export const mid=(n,k)=>{const b=boxes[n][k];return[b[0]+b[2]/2,b[1]+b[3]/2];};
export const cues=[];export const cue=(t,name)=>cues.push([+t.toFixed(3),name]);
export function start(draw){window.TOTAL=TOTAL;window.CUES=cues;window.renderAt=draw;draw(0);}
