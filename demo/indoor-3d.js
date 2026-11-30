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
 const shades={mint:[.85,.91,.87],blue:[.82,.88,.94],lavender:[.89,.87,.94],neutral:[.87,.89,.91]};
 function mount(host,{map,route,floor,current,angle=-35,zoom=1,onCamera=()=>{}}){
  const canvas=document.createElement('canvas');canvas.className='cv-webgl';canvas.setAttribute('aria-label','3D-модель этажа. Перетаскивайте для поворота; выбор кабинета доступен в форме.');canvas.tabIndex=0;
  const overlay=document.createElement('div');overlay.className='cv-3d-labels';host.replaceChildren(canvas,overlay);host.classList.add('cv-webgl-host');
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl){host.classList.remove('cv-webgl-host');return null;}
  let alive=true,yaw=angle*Math.PI/180,pitch=.88,scale=zoom,drag=null;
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
  function line(a,b,width,color,height=.25,level=.5){const dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz);if(len<.05)return;box((a.x+b.x)/2-50,(a.y+b.y)/2-50,len,width,level,height,color,Math.atan2(dz,dx));}
  function cylinder(x,z,r,bottom,height,color,sides=14){
   for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2,p=[x+Math.cos(a)*r,bottom,z+Math.sin(a)*r],q=[x+Math.cos(b)*r,bottom,z+Math.sin(b)*r];quad([p,q,[q[0],bottom+height,q[2]],[p[0],bottom+height,p[2]]],color,[Math.cos((a+b)/2),0,Math.sin((a+b)/2)]);quad([[x,bottom+height,z],[p[0],bottom+height,p[2]],[q[0],bottom+height,q[2]],[x,bottom+height,z]],color,[0,1,0]);}
  }
  function chair(x,z,rotation=0){box(x,z,3.5,3.5,.3,1.5,[.47,.53,.58]);box(x,z,4,4,1.8,.9,[.2,.42,.5]);box(x,z+1.6,4,.7,2.4,3,[.25,.47,.54]);}
  function plant(x,z){cylinder(x,z,1.7,.3,2.6,[.78,.75,.68]);cylinder(x,z,1.3,2.9,3,[.29,.48,.37]);cylinder(x+.5,z-.4,1,4.4,2,[.37,.58,.42]);}
  function desk(x,z){box(x,z,8,4,.4,3.5,[.75,.66,.53]);box(x,z,8.6,4.6,3.9,.5,[.97,.97,.96]);box(x,z-.8,2.4,.4,4.4,1.8,[.18,.25,.31]);box(x,z,1.6,1,.6,.4,[.3,.35,.4]);}
  function furniture(a){const x=a.x+a.w/2-50,z=a.y+a.h/2-50,label=a.label.toLowerCase();
   if(/ожидан|waiting/.test(label)){for(let i=0;i<3;i++){chair(x-7+i*6,z-4);chair(x-7+i*6,z+5);}box(x+1,z,6,3,.4,2,[.72,.62,.48]);plant(a.x+a.w-53,a.y+3-50);}
   else if(/регист|recept/.test(label)){desk(x,z);chair(x,z-5);plant(a.x+3-50,a.y+3-50);}
   else if(!/служеб|staff/.test(label)){desk(x-5,z-6);chair(x-5,z-10);box(x+6,z+2,5,10,.3,2.8,[.8,.84,.87]);box(x+6,z+2,5.3,10.3,3.1,.8,[.93,.96,.98]);box(x+6,z-1.5,4,2,3.9,.7,[.51,.74,.82]);box(a.x+3-50,a.y+4-50,4,6,.3,7,[.91,.93,.94]);box(a.x+3-50,a.y+1-50,4.1,.3,2.2,.2,[.5,.57,.62]);}
  }
  box(0,0,104,104,-2,2,[.76,.8,.83]);box(0,0,101,101,0,.15,[.94,.95,.94]);
  if(!map.zones){for(let n=-50;n<=50;n+=10){box(n,0,.10,100,.16,.02,[.84,.86,.85]);box(0,n,100,.1,.16,.02,[.84,.86,.85]);}
   box(0,-50,101,1,.2,7,[.94,.94,.91]);box(-50,0,1,100,.2,7,[.94,.94,.91]);box(50,0,1,100,.2,7,[.94,.94,.91]);box(-28,50,44,1,.2,4,[.94,.94,.91]);box(28,50,44,1,.2,4,[.94,.94,.91]);
  }
  const nodes=new Map(map.nodes.map(n=>[n.id,n]));
  for(const e of map.edges){const a=nodes.get(e.from),b=nodes.get(e.to);if(a?.floor!==floor||b?.floor!==floor)continue;line(a,b,8,e.closed?[.85,.56,.57]:[.92,.93,.91]);}
  for(const area of (map.areas||[]).filter(a=>a.floor===floor)){
   const c=shades[area.tone]||shades.neutral,x=area.x-50,z=area.y-50,w=area.w,d=area.h;
   box(x+w/2,z+d/2,w,d,0,.3,c);
   const wallColor=[.94,.94,.91];
   box(x+w/2,z,w+1.2,1.2,.3,9,wallColor);box(x,z+d/2,1.2,d,.3,9,wallColor);box(x+w,z+d/2,1.2,d,.3,9,wallColor);
   const opening=area.door??(area.x+area.w/2),left=opening-area.x-4,right=area.x+area.w-opening-4;
   if(left>0)box(x+left/2,z+d,left,1.2,.3,9,wallColor);
   if(right>0)box(opening+4+right/2-50,z+d,right,1.2,.3,9,wallColor);
   box(opening-50,z+d-1.8,6,.35,.4,6.5,[.69,.58,.43],-.45);
   box(x+w/2,z+.7,w-2,.2,.3,.7,[.55,.59,.6]);
   box(x+w/2,z-.1,Math.min(12,w-5),.5,3.4,3,[.65,.81,.87]);
   furniture(area);

  }
  for(const zone of (map.zones||[]).filter(z=>z.floor===floor)){
   const pts=zone.points.map(p=>[p[0]-50,p[1]-50]),color=shades[zone.tone]||shades.blue;let idx=pts.map((_,i)=>i),guard=0;
   const cross2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const area=pts.reduce((v,p,i)=>v+p[0]*pts[(i+1)%pts.length][1]-p[1]*pts[(i+1)%pts.length][0],0);if(area<0)idx.reverse();
   while(idx.length>2&&guard++<1000){let found=false;for(let j=0;j<idx.length;j++){const ia=idx[(j+idx.length-1)%idx.length],ib=idx[j],ic=idx[(j+1)%idx.length],a=pts[ia],b=pts[ib],c=pts[ic];if(cross2(a,b,c)<=0)continue;if(idx.some(k=>k!==ia&&k!==ib&&k!==ic&&cross2(a,b,pts[k])>=0&&cross2(b,c,pts[k])>=0&&cross2(c,a,pts[k])>=0))continue;quad([[a[0],3,a[1]],[b[0],3,b[1]],[c[0],3,c[1]],[a[0],3,a[1]]],color,[0,1,0]);idx.splice(j,1);found=true;break;}if(!found)break;}
   for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],dx=b[0]-a[0],dz=b[1]-a[1];quad([[a[0],.2,a[1]],[b[0],.2,b[1]],[b[0],3,b[1]],[a[0],3,a[1]]],color,norm([-dz,0,dx]));}
  }
  for(let i=1;i<route.nodes.length;i++){const a=route.nodes[i-1],b=route.nodes[i];if(a.floor===floor&&b.floor===floor)line(a,b,2,[.03,.43,1],.65,map.zones?3.3:.5);}
  const goal=route.nodes.at(-1);
  for(const n of map.nodes.filter(n=>n.floor===floor&&['lift','stairs','entrance'].includes(n.kind))){
   const color=n.kind==='lift'?[.58,.48,.85]:n.kind==='stairs'?[.56,.65,.76]:[.2,.68,.62];
   if(n.kind==='stairs'){for(let i=0;i<5;i++)box(n.x-50,n.y-53+i,5,1,.6,1+i*.65,color);}
   else box(n.x-50,n.y-50,5,5,.5,n.kind==='lift'?5:1.2,color);
  }
  if(goal.floor===floor){box(goal.x-50,goal.y-50,2.2,2.2,.7,10,[.6,.28,.85]);box(goal.x-50,goal.y-50,5,5,9.6,2,[.69,.39,.96]);}
  if(current.floor===floor){cylinder(current.x-50,current.y-50,2.7,.9,.3,[.16,.58,.46]);cylinder(current.x-50,current.y-50,1,1.2,3,[.13,.37,.59]);cylinder(current.x-50,current.y-50,.9,4.3,1.5,[.86,.72,.59]);}
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);gl.useProgram(program);
  for(const [name,size,offset]of [['aPos',3,0],['aColor',3,12],['aNormal',3,24]]){const l=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,36,offset);}
  const matrixLocation=gl.getUniformLocation(program,'uMatrix');gl.enable(gl.DEPTH_TEST);gl.clearColor(.91,.94,.98,1);
  const labels=[];
  for(const a of (map.zones||[]).filter(a=>a.floor===floor))labels.push({text:a.label,x:a.points.reduce((s,p)=>s+p[0],0)/a.points.length,z:a.points.reduce((s,p)=>s+p[1],0)/a.points.length,y:4,priority:2});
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
