/* Carevigate's lightweight WebGL floor viewer. No external library or service. */
(() => {
 'use strict';
 const V=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
 function multiply(a,b){const m=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)m[c*4+r]+=a[k*4+r]*b[c*4+k];return m;}
 function perspective(aspect){const f=1/Math.tan(Math.PI/8),near=1,far=600;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);}
 function camera(eye,target){const z=norm(V(eye,target)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
 function project(m,p){const a=[...p,1],o=[0,0,0,0];for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[r]+=m[k*4+r]*a[k];return o[3]>0?{x:o[0]/o[3],y:o[1]/o[3]}:null;}
 const shades={mint:[.76,.9,.84],blue:[.76,.85,.96],lavender:[.85,.8,.94],neutral:[.83,.86,.9]};
 function mount(host,{map,route,floor,current,angle=-35,zoom=1,onCamera=()=>{}}){
  const canvas=document.createElement('canvas');canvas.className='cv-webgl';canvas.setAttribute('aria-label','3D-модель этажа. Перетаскивайте для поворота; выбор кабинета доступен в форме.');canvas.tabIndex=0;
  const overlay=document.createElement('div');overlay.className='cv-3d-labels';host.replaceChildren(canvas,overlay);host.classList.add('cv-webgl-host');
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl){host.classList.remove('cv-webgl-host');return null;}
  let alive=true,yaw=angle*Math.PI/180,pitch=.78,scale=zoom,drag=null;
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('3D shader unavailable');return s;}
  let vertex,fragment,program;
  try{
   vertex=shader(gl.VERTEX_SHADER,'attribute vec3 aPos;attribute vec3 aColor;attribute vec3 aNormal;uniform mat4 uMatrix;varying vec3 vColor;void main(){float light=0.62+0.38*max(dot(normalize(aNormal),normalize(vec3(-0.4,1.0,0.6))),0.0);vColor=aColor*light;gl_Position=uMatrix*vec4(aPos,1.0);}');
   fragment=shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.0);}');
   program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('3D unavailable');
  }catch{gl.getExtension('WEBGL_lose_context')?.loseContext();host.classList.remove('cv-webgl-host');return null;}
  const data=[];
  function quad(points,color,normal){for(const i of [0,1,2,0,2,3])data.push(...points[i],...color,...normal);}
  function box(cx,cz,w,d,bottom,height,color,rotation=0){
   const p=(x,y,z)=>[cx+x*Math.cos(rotation)-z*Math.sin(rotation),y,cz+x*Math.sin(rotation)+z*Math.cos(rotation)];
   const x=w/2,z=d/2,y=bottom,t=bottom+height;
   quad([p(-x,t,-z),p(x,t,-z),p(x,t,z),p(-x,t,z)],color,[0,1,0]);
   for(const [a,b,n] of [[[-x,-z],[x,-z],[0,0,-1]],[[x,-z],[x,z],[1,0,0]],[[x,z],[-x,z],[0,0,1]],[[-x,z],[-x,-z],[-1,0,0]]])quad([p(a[0],y,a[1]),p(b[0],y,b[1]),p(b[0],t,b[1]),p(a[0],t,a[1])],color,n);
  }
  function line(a,b,width,color,height=.25){const dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz);if(len<.05)return;box((a.x+b.x)/2-50,(a.y+b.y)/2-50,len,width,.5,height,color,Math.atan2(dz,dx));}
  box(0,0,104,104,-2,2,[.83,.87,.93]);
  const nodes=new Map(map.nodes.map(n=>[n.id,n]));
  for(const e of map.edges){const a=nodes.get(e.from),b=nodes.get(e.to);if(a?.floor!==floor||b?.floor!==floor)continue;line(a,b,8,e.closed?[.85,.56,.57]:[.95,.96,.98]);}
  for(const area of (map.areas||[]).filter(a=>a.floor===floor)){
   const c=shades[area.tone]||shades.neutral,x=area.x-50,z=area.y-50,w=area.w,d=area.h;
   box(x+w/2,z+d/2,w,d,0,.3,c);
   const wallColor=[.93,.94,.97];
   box(x+w/2,z,w+1.2,1.2,.3,7,wallColor);box(x,z+d/2,1.2,d,.3,7,wallColor);box(x+w,z+d/2,1.2,d,.3,7,wallColor);
   const opening=area.door??(area.x+area.w/2),left=opening-area.x-4,right=area.x+area.w-opening-4;
   if(left>0)box(x+left/2,z+d,left,1.2,.3,7,wallColor);
   if(right>0)box(opening+4+right/2-50,z+d,right,1.2,.3,7,wallColor);
  }
  for(let i=1;i<route.nodes.length;i++){const a=route.nodes[i-1],b=route.nodes[i];if(a.floor===floor&&b.floor===floor)line(a,b,2,[.03,.43,1],.65);}
  const goal=route.nodes.at(-1);
  for(const n of map.nodes.filter(n=>n.floor===floor&&['lift','stairs','entrance'].includes(n.kind))){
   const color=n.kind==='lift'?[.58,.48,.85]:n.kind==='stairs'?[.56,.65,.76]:[.2,.68,.62];
   if(n.kind==='stairs'){for(let i=0;i<5;i++)box(n.x-50,n.y-53+i,5,1,.6,1+i*.65,color);}
   else box(n.x-50,n.y-50,5,5,.5,n.kind==='lift'?5:1.2,color);
  }
  if(goal.floor===floor){box(goal.x-50,goal.y-50,2.2,2.2,.7,10,[.6,.28,.85]);box(goal.x-50,goal.y-50,5,5,9.6,2,[.69,.39,.96]);}
  if(current.floor===floor)box(current.x-50,current.y-50,4,4,.8,2,[0,.53,.39]);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);gl.useProgram(program);
  for(const [name,size,offset]of [['aPos',3,0],['aColor',3,12],['aNormal',3,24]]){const l=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,36,offset);}
  const matrixLocation=gl.getUniformLocation(program,'uMatrix');gl.enable(gl.DEPTH_TEST);gl.clearColor(.91,.94,.98,1);
  const labels=[];
  for(const a of (map.areas||[]).filter(a=>a.floor===floor))labels.push({text:a.label,x:a.x+a.w/2,z:a.y+a.h/2,y:1,priority:2});
  for(const n of map.nodes.filter(n=>n.floor===floor&&n.kind!=='corridor'))labels.push({text:n.id===goal.id?'Кабинет назначения':n.kind==='lift'?'Лифт':n.kind==='stairs'?'Лестница':n.kind==='entrance'?'Вход':n.kind==='room'?(map.areas?'':n.label.split(' / ')[0]):'Стойка',x:n.x,z:n.y,y:n.id===goal.id?14:8,priority:n.id===goal.id?0:1});
  for(const l of labels.filter(l=>l.text)){l.element=document.createElement('span');l.element.textContent=l.text;l.element.className='cv-3d-label';overlay.append(l.element);}
  function draw(){
   if(!alive||!host.isConnected)return;
   const width=host.clientWidth||600,height=Math.max(320,Math.min(500,width*.77)),dpr=Math.min(devicePixelRatio||1,2);if(canvas.style.height!==height+'px')canvas.style.height=height+'px';const rw=Math.round(width*dpr),rh=Math.round(height*dpr);if(canvas.width!==rw)canvas.width=rw;if(canvas.height!==rh)canvas.height=rh;gl.viewport(0,0,canvas.width,canvas.height);
   const distance=185/scale,eye=[distance*Math.sin(yaw)*Math.cos(pitch),distance*Math.sin(pitch),distance*Math.cos(yaw)*Math.cos(pitch)],matrix=multiply(perspective(width/height),camera(eye,[0,0,0]));
   gl.uniformMatrix4fv(matrixLocation,false,matrix);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,data.length/9);
   const occupied=[];
   for(const l of labels.filter(l=>l.element).sort((a,b)=>a.priority-b.priority)){
    const p=project(matrix,[l.x-50,l.y,l.z-50]);if(!p){l.element.hidden=true;continue;}
    const x=(p.x+1)*width/2,y=(1-p.y)*height/2,half=Math.min(70,l.text.length*3.5+6),rect={x:x-half,y:y-9,w:half*2,h:20};
    const collision=occupied.some(r=>rect.x<r.x+r.w&&rect.x+rect.w>r.x&&rect.y<r.y+r.h&&rect.y+rect.h>r.y);
    l.element.hidden=collision||x<20||x>width-20||y<12||y>height-12;
    if(!l.element.hidden){l.element.style.left=x+'px';l.element.style.top=y+'px';occupied.push(rect);}
   }
   canvas.dataset.ready='true';onCamera(yaw*180/Math.PI,scale);
  }
  canvas.onpointerdown=e=>{if(drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;yaw+=(e.clientX-drag.x)*.009;pitch=Math.max(.4,Math.min(1.25,pitch+(e.clientY-drag.y)*.006));drag={id:e.pointerId,x:e.clientX,y:e.clientY};draw();};
  canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
  canvas.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')yaw-=.2;if(e.key==='ArrowRight')yaw+=.2;if(e.key==='ArrowUp')pitch=Math.min(1.25,pitch+.1);if(e.key==='ArrowDown')pitch=Math.max(.4,pitch-.1);if(e.key==='+')scale=Math.min(1.8,scale+.1);if(e.key==='-')scale=Math.max(.8,scale-.1);draw();};
  canvas.addEventListener('webglcontextlost',()=>{if(alive)host.dispatchEvent(new CustomEvent('carevigate-3d-unavailable',{bubbles:true}));});
  const resize=new ResizeObserver(draw);resize.observe(host);draw();
  return {dispose(){alive=false;resize.disconnect();gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.deleteShader(vertex);gl.deleteShader(fragment);gl.getExtension('WEBGL_lose_context')?.loseContext();host.classList.remove('cv-webgl-host');}};
 }
 window.CarevigateIndoor3D=Object.freeze({mount});
})();
