/* Carevigate's WebGL floor viewer: soft sun shadows, tiled floors, animated route and a walk-through preview.
   No external library or service. */
(() => {
 'use strict';
 const V=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
 const lerp=(a,b,t)=>a+(b-a)*t;
 const angleLerp=(a,b,t)=>{let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return a+d*t;};
 function multiply(a,b){const m=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)m[c*4+r]+=a[k*4+r]*b[c*4+k];return m;}
 function perspective(aspect){const f=1/Math.tan(Math.PI/8),near=1,far=700;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);}
 function ortho(s,near,far){return new Float32Array([1/s,0,0,0,0,1/s,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1]);}
 function camera(eye,target){const z=norm(V(eye,target)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
 function project(m,p){const a=[...p,1],o=[0,0,0,0];for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[r]+=m[k*4+r]*a[k];return o[3]>0?{x:o[0]/o[3],y:o[1]/o[3]}:null;}
 const shades={mint:[.84,.91,.87],blue:[.82,.88,.95],lavender:[.89,.87,.95],neutral:[.88,.89,.9]};
 // Materials: 0 matte, 1 floor tiles, 2 wood, 3 emissive (route, markers), 4 glass.
 const MAT={matte:0,tile:1,wood:2,glow:3,glass:4};
 const SUN=norm([-.62,1,.5]);
 const STRIDE=10;
 const HIGH='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
 const MAIN_VS='attribute vec3 aPos;attribute vec3 aColor;attribute vec3 aNormal;attribute float aMat;uniform mat4 uMatrix;uniform mat4 uLight;varying vec3 vColor;varying vec3 vNormal;varying vec3 vWorld;varying vec4 vShadow;varying float vMat;void main(){vColor=aColor;vNormal=aNormal;vWorld=aPos;vMat=aMat;vShadow=uLight*vec4(aPos,1.0);gl_Position=uMatrix*vec4(aPos,1.0);}';
 const MAIN_FS=HIGH+'uniform sampler2D uShadowMap;uniform vec3 uEye;uniform vec3 uSun;uniform vec3 uFog;uniform float uShadowOn;uniform float uTexel;varying vec3 vColor;varying vec3 vNormal;varying vec3 vWorld;varying vec4 vShadow;varying float vMat;'+
  'float unpack(vec4 c){return dot(c,vec4(1.0/16777216.0,1.0/65536.0,1.0/256.0,1.0));}'+
  'float shadow(float bias){vec3 p=vShadow.xyz/vShadow.w*0.5+0.5;if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0)return 1.0;float s=0.0;for(int x=-1;x<=1;x++){for(int y=-1;y<=1;y++){s+=p.z-bias>unpack(texture2D(uShadowMap,p.xy+vec2(float(x),float(y))*uTexel))?0.0:1.0;}}return s/9.0;}'+
  'float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}'+
  'void main(){vec3 n=normalize(vNormal);vec3 base=vColor;float d=length(uEye-vWorld);'+
  'if(vMat>2.5&&vMat<3.5){gl_FragColor=vec4(mix(base,uFog,smoothstep(260.0,520.0,d)*0.5),1.0);return;}'+
  'if(vMat>0.5&&vMat<1.5){vec2 cell=vWorld.xz/5.0;vec2 g=abs(fract(cell)-0.5);float grout=smoothstep(0.465,0.495,max(g.x,g.y));base*=(0.975+0.05*hash(floor(cell)))*(1.0-0.085*grout);}'+
  'if(vMat>1.5&&vMat<2.5){float grain=sin((vWorld.x+vWorld.z)*2.6+sin(vWorld.y*1.7)*1.5)*0.5+0.5;base*=0.9+0.12*grain;}'+
  'vec3 v=normalize(uEye-vWorld);if(dot(n,v)<0.0)n=-n;'+
  'float ndl=max(dot(n,uSun),0.0);float sh=uShadowOn>0.5?shadow(0.004+0.012*(1.0-ndl)):1.0;'+
  'float diff=max(dot(n,uSun),0.0)*sh;'+
  'vec3 sky=vec3(0.98,1.0,1.05),ground=vec3(0.62,0.6,0.58);vec3 hemi=mix(ground,sky,n.y*0.5+0.5);'+
  'float ao=n.y>0.5?1.0:0.7+0.3*smoothstep(0.0,5.0,vWorld.y);'+
  'vec3 h=normalize(uSun+v);float gloss=vMat>3.5?80.0:(vMat>0.5&&vMat<1.5?40.0:18.0);float specK=vMat>3.5?0.55:(vMat>0.5&&vMat<1.5?0.1:0.05);float spec=pow(max(dot(n,h),0.0),gloss)*specK*sh;'+
  'float rim=pow(1.0-max(dot(n,v),0.0),3.0)*0.06;'+
  'vec3 col=base*(hemi*0.64*ao+diff*vec3(1.0,0.96,0.88)*0.44)+spec+rim;'+
  'col=mix(col,uFog,smoothstep(220.0,480.0,d)*0.55);gl_FragColor=vec4(col,1.0);}';
 const SHADOW_VS='attribute vec3 aPos;uniform mat4 uLight;void main(){gl_Position=uLight*vec4(aPos,1.0);}';
 const SHADOW_FS=HIGH+'vec4 pack(float d){vec4 r=fract(d*vec4(16777216.0,65536.0,256.0,1.0));r-=r.xxyz*vec4(0.0,1.0/256.0,1.0/256.0,1.0/256.0);return r;}void main(){gl_FragColor=pack(gl_FragCoord.z);}';
 const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

 function mount(host,{map,route,floor,current,angle=-35,zoom=1,onCamera=()=>{},walk=false,onWalkFloor=null,onWalkEnd=null}){
  const canvas=document.createElement('canvas');canvas.className='cv-webgl';canvas.setAttribute('aria-label','3D-модель этажа. Перетаскивайте для поворота; выбор кабинета доступен в форме.');canvas.tabIndex=0;
  const overlay=document.createElement('div');overlay.className='cv-3d-labels';host.replaceChildren(canvas,overlay);host.classList.add('cv-webgl-host');
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl){host.classList.remove('cv-webgl-host');return null;}
  let alive=true,yaw=angle*Math.PI/180,pitch=.86,scale=zoom,drag=null;
  const shaders=[];
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('3D shader unavailable');shaders.push(s);return s;}
  function programOf(vs,fs){const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('3D unavailable');return p;}
  let program,shadowProgram=null;
  try{program=programOf(MAIN_VS,MAIN_FS);}catch{gl.getExtension('WEBGL_lose_context')?.loseContext();host.classList.remove('cv-webgl-host');return null;}
  try{shadowProgram=programOf(SHADOW_VS,SHADOW_FS);}catch{shadowProgram=null;}

  /* ---------- geometry ---------- */
  let data=[];
  function quad(points,color,normal,mat=0){for(const i of [0,1,2,0,2,3])data.push(...points[i],...color,...normal,mat);}
  function box(cx,cz,w,d,bottom,height,color,rotation=0,mat=0){
   const p=(x,y,z)=>[cx+x*Math.cos(rotation)-z*Math.sin(rotation),y,cz+x*Math.sin(rotation)+z*Math.cos(rotation)];
   const r=(n)=>[n[0]*Math.cos(rotation)-n[2]*Math.sin(rotation),n[1],n[0]*Math.sin(rotation)+n[2]*Math.cos(rotation)];
   const x=w/2,z=d/2,y=bottom,t=bottom+height;
   quad([p(-x,t,-z),p(-x,t,z),p(x,t,z),p(x,t,-z)],color,[0,1,0],mat);
   for(const [a,b,n] of [[[-x,-z],[x,-z],[0,0,-1]],[[x,-z],[x,z],[1,0,0]],[[x,z],[-x,z],[0,0,1]],[[-x,z],[-x,-z],[-1,0,0]]])quad([p(a[0],y,a[1]),p(b[0],y,b[1]),p(b[0],t,b[1]),p(a[0],t,a[1])],color,r(n),mat);
  }
  function line(a,b,width,color,height=.25,level=.5,mat=0){const dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz);if(len<.05)return;box((a.x+b.x)/2-50,(a.y+b.y)/2-50,len,width,level,height,color,Math.atan2(dz,dx),mat);}
  function cylinder(x,z,r,bottom,height,color,sides=16,mat=0){
   for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2,p=[x+Math.cos(a)*r,bottom,z+Math.sin(a)*r],q=[x+Math.cos(b)*r,bottom,z+Math.sin(b)*r];quad([p,[p[0],bottom+height,p[2]],[q[0],bottom+height,q[2]],q],color,[Math.cos((a+b)/2),0,Math.sin((a+b)/2)],mat);quad([[x,bottom+height,z],[q[0],bottom+height,q[2]],[p[0],bottom+height,p[2]],[x,bottom+height,z]],color,[0,1,0],mat);}
  }
  function sphere(x,y,z,r,color,mat=0,rings=6,sides=12){
   for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const pt=(a,b)=>{const t=a/rings*Math.PI,f=b/sides*Math.PI*2;return [Math.sin(t)*Math.cos(f),Math.cos(t),Math.sin(t)*Math.sin(f)];};
    const c=[pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)],n=norm(c.reduce((s,v)=>[s[0]+v[0],s[1]+v[1],s[2]+v[2]],[0,0,0]));
    quad(c.map(v=>[x+v[0]*r,y+v[1]*r,z+v[2]*r]),color,n,mat);
   }
  }
  function chair(x,z,rot=0){box(x,z,.5,.5,.3,1.4,[.42,.45,.5],rot);box(x,z,4,4,1.7,1,[.18,.42,.52],rot);const bx=x-Math.sin(rot)*1.7,bz=z+Math.cos(rot)*1.7;box(bx,bz,4,.8,2.4,3.2,[.22,.47,.56],rot);}
  function plant(x,z){cylinder(x,z,1.6,.3,2.6,[.82,.78,.7],14,MAT.matte);sphere(x,4.7,z,2.2,[.27,.5,.36]);sphere(x+.9,5.9,z-.5,1.5,[.34,.58,.41]);sphere(x-.8,6.2,z+.6,1.3,[.31,.55,.39]);}
  function desk(x,z){box(x,z,8.4,4.2,.3,3.6,[.74,.62,.47],0,MAT.wood);box(x,z,8.8,4.6,3.9,.45,[.97,.97,.96]);box(x,z-.9,2.6,.25,4.4,1.9,[.14,.2,.27]);box(x,z-.75,2.3,.1,4.6,1.6,[.36,.62,.8],0,MAT.glass);box(x,z+.6,1.8,.9,4.38,.12,[.3,.34,.38]);}
  function bed(x,z){box(x,z,5,10,.3,2.6,[.82,.85,.88]);box(x,z,5.2,10.2,2.9,.7,[.95,.97,.99]);box(x,z-4,4.2,1.8,3.6,.6,[.88,.93,.97]);}
  function dentalChair(x,z){cylinder(x,z,1.4,.3,1.8,[.85,.87,.9]);box(x,z,3.6,7,2.1,1,[.26,.58,.7]);box(x,z-3.3,3.4,1.2,3.1,2.6,[.26,.58,.7],0);cylinder(x+3,z-2.5,.25,.3,7,[.8,.82,.85]);box(x+2.2,z-2.5,2.6,1.6,7,.4,[.95,.96,.97]);sphere(x+1.4,7.6,z-1.4,.9,[1,.97,.86],MAT.glow);}
  function furniture(a){const x=a.x+a.w/2-50,z=a.y+a.h/2-50,label=a.label.toLowerCase();
   if(/ожидан|waiting|күту/.test(label)){for(let i=0;i<3;i++){chair(x-7+i*6,z-4,0);chair(x-7+i*6,z+6,Math.PI);}box(x+1,z+1,7,3,.3,1.9,[.72,.6,.45],0,MAT.wood);plant(a.x+a.w-54,a.y+4-50);}
   else if(/регист|recept|тіркеу/.test(label)){desk(x,z);chair(x,z-5,0);plant(a.x+4-50,a.y+4-50);}
   else if(/служеб|staff/.test(label)){box(a.x+a.w-8-50,z,4,12,.3,8,[.78,.8,.82]);box(x-4,z,7,4,.3,3.5,[.74,.62,.47],0,MAT.wood);}
   else if(/^\d+$/.test(a.label)||/консульт|кабинет|consult/.test(label)){dentalChair(x+4,z+2);desk(x-6,z-7);chair(x-6,z-11,0);box(a.x+3-50,a.y+5-50,3.6,7,.3,7.5,[.9,.92,.94]);box(a.x+3-50,a.y+1.5-50,3.7,.25,2.2,.25,[.5,.57,.62]);}
   else{desk(x-5,z-6);chair(x-5,z-10,0);bed(x+6,z+2);}
  }
  const wallColor=[.95,.95,.93],trim=[.66,.7,.74];
  function wall(cx,cz,w,d,height=9){box(cx,cz,w,d,.3,height,wallColor);box(cx,cz,w+.15,d+.15,.3,.55,trim);}
  // base slab and floor
  box(0,0,108,108,-3,3,[.7,.74,.78]);box(0,0,103,103,0,.15,[.93,.93,.91],0,MAT.tile);
  if(!map.zones){
   wall(0,-50.5,102,1);wall(-50.5,0,1,102);wall(50.5,0,1,102);wall(-28,50.5,46,1,5);wall(28,50.5,46,1,5);
   for(const wx of [-38,-14,14,38])box(wx,-50.5,8,1.3,3.2,3.4,[.62,.8,.9],0,MAT.glass);
  }
  const nodes=new Map(map.nodes.map(n=>[n.id,n]));
  for(const e of map.edges){const a=nodes.get(e.from),b=nodes.get(e.to);if(a?.floor!==floor||b?.floor!==floor)continue;line(a,b,8,e.closed?[.86,.6,.6]:[.9,.91,.9],.2,.15,e.closed?0:MAT.tile);}
  for(const area of (map.areas||[]).filter(a=>a.floor===floor)){
   const c=shades[area.tone]||shades.neutral,x=area.x-50,z=area.y-50,w=area.w,d=area.h;
   box(x+w/2,z+d/2,w,d,.15,.2,c,0,MAT.tile);
   wall(x+w/2,z,w+1.2,1.2);wall(x,z+d/2,1.2,d);wall(x+w,z+d/2,1.2,d);
   const opening=area.door??(area.x+area.w/2),left=opening-area.x-4,right=area.x+area.w-opening-4;
   if(left>0)wall(x+left/2,z+d,left,1.2);
   if(right>0)wall(opening+4+right/2-50,z+d,right,1.2);
   box(opening-50,z+d,8,1.2,6.8,2.2,wallColor);
   box(opening-50-2.2,z+d+1.6,.35,4.4,.3,6.4,[.7,.55,.38],.55,MAT.wood);
   box(x+w/2,z-.1,Math.min(12,w-5),.6,3.4,3.2,[.62,.8,.9],0,MAT.glass);
   box(opening-50+5.6,z+d+.75,3.2,.2,5,1.4,[.18,.45,.85],0,MAT.glow);
   furniture(area);
  }
  for(const zone of (map.zones||[]).filter(z=>z.floor===floor)){
   const pts=zone.points.map(p=>[p[0]-50,p[1]-50]),color=shades[zone.tone]||shades.blue;let idx=pts.map((_,i)=>i),guard=0;
   const cross2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const area=pts.reduce((v,p,i)=>v+p[0]*pts[(i+1)%pts.length][1]-p[1]*pts[(i+1)%pts.length][0],0);if(area<0)idx.reverse();
   while(idx.length>2&&guard++<1000){let found=false;for(let j=0;j<idx.length;j++){const ia=idx[(j+idx.length-1)%idx.length],ib=idx[j],ic=idx[(j+1)%idx.length],a=pts[ia],b=pts[ib],c=pts[ic];if(cross2(a,b,c)<=0)continue;if(idx.some(k=>k!==ia&&k!==ib&&k!==ic&&cross2(a,b,pts[k])>=0&&cross2(b,c,pts[k])>=0&&cross2(c,a,pts[k])>=0))continue;quad([[a[0],3,a[1]],[c[0],3,c[1]],[b[0],3,b[1]],[a[0],3,a[1]]],color,[0,1,0],MAT.tile);idx.splice(j,1);found=true;break;}if(!found)break;}
   for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],dx=b[0]-a[0],dz=b[1]-a[1];quad([[a[0],.2,a[1]],[b[0],.2,b[1]],[b[0],3,b[1]],[a[0],3,a[1]]],color.map(v=>v*.92),norm([dz,0,-dx]));}
  }
  const routeLevel=map.zones?3.3:.4;
  for(let i=1;i<route.nodes.length;i++){const a=route.nodes[i-1],b=route.nodes[i];if(a.floor===floor&&b.floor===floor)line(a,b,2.6,[.08,.45,1],.3,routeLevel,MAT.glow);}
  const goal=route.nodes.at(-1);
  for(const n of map.nodes.filter(n=>n.floor===floor&&['lift','stairs','entrance'].includes(n.kind))){
   const x=n.x-50,z=n.y-50;
   if(n.kind==='stairs'){for(let i=0;i<6;i++)box(x,z-3+i,6,1,.3,.9+i*.75,[.78,.8,.83]);box(x-3.2,z,.3,7,.3,6,[.55,.62,.7]);}
   else if(n.kind==='lift'){box(x,z,7,7,.3,10,[.72,.76,.8]);box(x,z+3.6,4.6,.3,.3,7.6,[.8,.84,.88],0,MAT.glass);box(x,z+3.65,.15,.32,.3,7.6,[.4,.44,.5]);box(x+3.1,z+3.7,.6,.2,4,.9,[.55,.45,.95],0,MAT.glow);}
   else{box(x,z,10,3,.15,.12,[.32,.66,.58]);box(x-5.6,z,.5,.5,.3,8,[.6,.65,.7]);box(x+5.6,z,.5,.5,.3,8,[.6,.65,.7]);box(x,z,11.7,.6,8.1,.6,[.6,.65,.7]);}
  }
  if(goal.floor===floor){cylinder(goal.x-50,goal.y-50,.5,routeLevel,9,[.7,.72,.76]);}
  const staticData=new Float32Array(data);data=[];

  /* ---------- route path on this floor (for arrows and walk-through) ---------- */
  const startIndex=Math.max(0,route.nodes.findIndex(n=>n.id===current.id));
  function floorPath(from){const pts=[];for(let i=from;i<route.nodes.length;i++){const n=route.nodes[i];if(n.floor!==floor){if(pts.length)break;continue;}pts.push({x:n.x-50,z:n.y-50,i});}return pts;}
  function lengths(pts){const out=[0];for(let i=1;i<pts.length;i++)out.push(out[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z));return out;}
  function along(pts,lens,s){if(pts.length<2)return pts[0]?{x:pts[0].x,z:pts[0].z,dx:0,dz:1}:null;s=Math.max(0,Math.min(lens.at(-1),s));let k=1;while(k<lens.length-1&&lens[k]<s)k++;const a=pts[k-1],b=pts[k],seg=lens[k]-lens[k-1]||1,t=(s-lens[k-1])/seg,dx=(b.x-a.x)/seg,dz=(b.z-a.z)/seg;return {x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t),dx,dz};}
  const arrowPts=floorPath(0),arrowLens=lengths(arrowPts);
  const here=current.floor===floor?{x:current.x-50,z:current.y-50}:null;
  let walkPts=null,walkLens=null,walkStart=0,walking=false,walkDone=false;
  function startWalk(){lastInput=performance.now();walkPts=floorPath(current.floor===floor?startIndex:0);walkLens=lengths(walkPts);if(walkPts.length<2){walking=false;return false;}walking=true;walkDone=false;walkStart=performance.now();kick();return true;}

  function person(x,z,heading,phase,moving){
   const s=Math.sin(phase)*(moving?.6:0);
   cylinder(x,z,2.6,routeLevel+.05,.12,[.24,.46,.62]);
   const fx=Math.cos(heading),fz=Math.sin(heading),px=-fz,pz=fx;
   box(x+px*.55+fx*s,z+pz*.55+fz*s,.7,.7,routeLevel+.1,2.4,[.2,.24,.32],heading);
   box(x-px*.55-fx*s,z-pz*.55-fz*s,.7,.7,routeLevel+.1,2.4,[.2,.24,.32],heading);
   box(x,z,2.1,1.3,routeLevel+2.4,2.8,[.1,.52,.44],heading);
   sphere(x,routeLevel+6.1,z,1,[.9,.75,.62]);
  }
  function dynamicGeometry(time){
   data=[];
   const t=reducedMotion()&&!walking?0:time/1000;
   if(arrowPts.length>1){const total=arrowLens.at(-1),gap=6,offset=(t*7)%gap;
    for(let s=offset;s<total-1;s+=gap){const p=along(arrowPts,arrowLens,s),fx=p.dx,fz=p.dz,px=-fz,pz=fx,y=routeLevel+.33;
     const pt=(f,q)=>[p.x+fx*f+px*q,y,p.z+fz*f+pz*q];
     quad([pt(1.1,0),pt(-.5,.95),pt(-.1,0),pt(-.5,-.95)],[.93,.97,1],[0,1,0],MAT.glow);}
   }
   if(goal.floor===floor){const gx=goal.x-50,gz=goal.y-50,bob=Math.sin(t*2.2)*.6;
    sphere(gx,routeLevel+11+bob,gz,1.9,[.62,.32,.95],MAT.glow);
    for(let k=0;k<2;k++){const ph=((t*.6)+k*.5)%1,r=2+ph*6,c=[lerp(.62,.93,ph),lerp(.32,.9,ph),lerp(.95,.99,ph)];
     for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2;const P=(ang,rr)=>[gx+Math.cos(ang)*rr,routeLevel+.36+k*.01,gz+Math.sin(ang)*rr];quad([P(a,r),P(a,r+.45),P(b,r+.45),P(b,r)],c,[0,1,0],MAT.glow);}}
   }
   if(walking&&walkPts){const s=(time-walkStart)/1000*12,p=along(walkPts,walkLens,s);person(p.x,p.z,Math.atan2(p.dz,p.dx),time/120,true);
    if(s>=walkLens.at(-1)&&!walkDone){walkDone=true;const last=walkPts.at(-1).i,next=route.nodes[last+1];setTimeout(()=>{if(!alive)return;walking=false;if(next&&next.floor!==floor&&onWalkFloor)onWalkFloor(next.floor);else{onWalkEnd?.();kick();}},700);}
   }else if(here)person(here.x,here.z,arrowPts.length>1?Math.atan2(arrowPts[1].z-arrowPts[0].z,arrowPts[1].x-arrowPts[0].x):-Math.PI/2,0,false);
   return new Float32Array(data);
  }

  /* ---------- GPU buffers ---------- */
  const staticBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,staticBuffer);gl.bufferData(gl.ARRAY_BUFFER,staticData,gl.STATIC_DRAW);
  const dynamicBuffer=gl.createBuffer();
  const loc={pos:gl.getAttribLocation(program,'aPos'),color:gl.getAttribLocation(program,'aColor'),normal:gl.getAttribLocation(program,'aNormal'),mat:gl.getAttribLocation(program,'aMat')};
  const uni=n=>gl.getUniformLocation(program,n);
  const U={matrix:uni('uMatrix'),light:uni('uLight'),eye:uni('uEye'),sun:uni('uSun'),fog:uni('uFog'),shadowOn:uni('uShadowOn'),texel:uni('uTexel'),map:uni('uShadowMap')};
  function bindMain(buffer){gl.bindBuffer(gl.ARRAY_BUFFER,buffer);for(const [l,size,offset] of [[loc.pos,3,0],[loc.color,3,12],[loc.normal,3,24],[loc.mat,1,36]]){if(l<0)continue;gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,STRIDE*4,offset);}}
  const lightMatrix=multiply(ortho(82,80,260),camera(SUN.map(v=>v*170),[0,0,0]));

  // Shadow map: rendered once, the floor is static.
  const weak=(navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=3;
  const SIZE=weak?512:1024;let shadowTex=null,shadowFbo=null,shadowDepth=null,shadowOk=false;
  if(shadowProgram){
   shadowTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
   for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
   shadowDepth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,shadowDepth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,SIZE,SIZE);
   shadowFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadowTex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,shadowDepth);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE){
    gl.viewport(0,0,SIZE,SIZE);gl.clearColor(1,1,1,1);gl.enable(gl.DEPTH_TEST);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadowProgram);const sp=gl.getAttribLocation(shadowProgram,'aPos');gl.bindBuffer(gl.ARRAY_BUFFER,staticBuffer);gl.enableVertexAttribArray(sp);gl.vertexAttribPointer(sp,3,gl.FLOAT,false,STRIDE*4,0);
    gl.uniformMatrix4fv(gl.getUniformLocation(shadowProgram,'uLight'),false,lightMatrix);gl.drawArrays(gl.TRIANGLES,0,staticData.length/STRIDE);shadowOk=true;
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
  const fog=[.9,.93,.97];gl.clearColor(...fog,1);

  /* ---------- labels ---------- */
  const labels=[];
  for(const a of (map.zones||[]).filter(a=>a.floor===floor))labels.push({text:a.label,x:a.points.reduce((s,p)=>s+p[0],0)/a.points.length,z:a.points.reduce((s,p)=>s+p[1],0)/a.points.length,y:4,priority:2});
  for(const a of (map.areas||[]).filter(a=>a.floor===floor))labels.push({text:a.label,x:a.x+a.w/2,z:a.y+a.h/2,y:10,priority:2});
  for(const n of map.nodes.filter(n=>n.floor===floor&&n.kind!=='corridor'))labels.push({text:n.id===goal.id?'Кабинет назначения':n.kind==='lift'?'Лифт':n.kind==='stairs'?'Лестница':n.kind==='entrance'?'Вход':n.kind==='room'?(map.areas?'':n.label.split(' / ')[0]):'Стойка',x:n.x,z:n.y,y:n.id===goal.id?16:11,priority:n.id===goal.id?0:1,goal:n.id===goal.id});
  for(const l of labels.filter(l=>l.text)){l.element=document.createElement('span');l.element.textContent=l.text;l.element.className='cv-3d-label'+(l.goal?' cv-3d-label-goal':'');overlay.append(l.element);}

  /* ---------- camera and frame loop ---------- */
  const cam={target:[0,0,0],distance:185/scale,pitch,yaw};
  function cameraGoal(time){
   if(walking&&walkPts){const s=(time-walkStart)/1000*12,p=along(walkPts,walkLens,s);return {target:[p.x,4,p.z],distance:62,pitch:.62,yaw:Math.atan2(-p.dx,-p.dz)};}
   return {target:[0,0,0],distance:185/scale,pitch,yaw};
  }
  let frame=0,visible=true,lastLabels=0,lastFrame=0,lastInput=performance.now();
  const IDLE_MS=20000;
  function draw(time=performance.now()){
   frame=0;if(!alive||!host.isConnected)return;
   const width=host.clientWidth||600,height=Math.max(320,Math.min(520,width*.77)),dpr=Math.min(devicePixelRatio||1,weak?1.5:2);if(canvas.style.height!==height+'px')canvas.style.height=height+'px';const rw=Math.round(width*dpr),rh=Math.round(height*dpr);if(canvas.width!==rw)canvas.width=rw;if(canvas.height!==rh)canvas.height=rh;
   const g=cameraGoal(time),k=drag?1:walking?.08:.18;
   cam.target=cam.target.map((v,i)=>lerp(v,g.target[i],k));cam.distance=lerp(cam.distance,g.distance,k);cam.pitch=lerp(cam.pitch,g.pitch,k);cam.yaw=angleLerp(cam.yaw,g.yaw,walking?.06:k);
   const T=cam.target,eye=[T[0]+cam.distance*Math.sin(cam.yaw)*Math.cos(cam.pitch),T[1]+cam.distance*Math.sin(cam.pitch),T[2]+cam.distance*Math.cos(cam.yaw)*Math.cos(cam.pitch)],matrix=multiply(perspective(width/height),camera(eye,T));
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);gl.useProgram(program);
   gl.uniformMatrix4fv(U.matrix,false,matrix);gl.uniformMatrix4fv(U.light,false,lightMatrix);gl.uniform3fv(U.eye,eye);gl.uniform3fv(U.sun,SUN);gl.uniform3fv(U.fog,fog);gl.uniform1f(U.shadowOn,shadowOk?1:0);gl.uniform1f(U.texel,1/SIZE);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadowOk?shadowTex:null);gl.uniform1i(U.map,0);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   bindMain(staticBuffer);gl.drawArrays(gl.TRIANGLES,0,staticData.length/STRIDE);
   const dyn=dynamicGeometry(time);if(dyn.length){bindMain(dynamicBuffer);gl.bufferData(gl.ARRAY_BUFFER,dyn,gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,dyn.length/STRIDE);}
   if(time-lastLabels>60||!animating()){lastLabels=time;
    const occupied=[];
    for(const l of labels.filter(l=>l.element).sort((a,b)=>a.priority-b.priority)){
     const p=project(matrix,[l.x-50,l.y,l.z-50]);if(!p){l.element.hidden=true;continue;}
     const x=(p.x+1)*width/2,y=(1-p.y)*height/2,half=Math.min(70,l.text.length*3.5+6),rect={x:x-half,y:y-9,w:half*2,h:20};
     const collision=occupied.some(r=>rect.x<r.x+r.w&&rect.x+rect.w>r.x&&rect.y<r.y+r.h&&rect.y+rect.h>r.y);
     l.element.hidden=collision||x<20||x>width-20||y<12||y>height-12;
     if(!l.element.hidden){l.element.style.left=x+'px';l.element.style.top=y+'px';occupied.push(rect);}
    }
   }
   canvas.dataset.ready='true';canvas.dataset.walking=String(walking);onCamera(yaw*180/Math.PI,scale);
   const settling=Math.abs(cam.distance-g.distance)>.05||Math.abs(cam.pitch-g.pitch)>.002||Math.abs(angleLerp(cam.yaw,g.yaw,1)-cam.yaw)>.002||cam.target.some((v,i)=>Math.abs(v-g.target[i])>.05);
   if(settling||animating())kick();
  }
  const animating=()=>walking||(!reducedMotion()&&visible&&!document.hidden&&performance.now()-lastInput<IDLE_MS);
  // Ambient animation runs at ~30 fps and stops after 20 s without input; camera moves and the walk run at full rate.
  function kick(){if(!frame&&alive)frame=requestAnimationFrame(t=>{frame=0;const ambient=!walking&&!drag;if(ambient&&t-lastFrame<32){kick();return;}lastFrame=t;draw(t);});}
  const touch=()=>{lastInput=performance.now();kick();};
  canvas.onpointerdown=e=>{touch();if(drag)return;if(walking){walking=false;walkPts=null;}drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;lastInput=performance.now();yaw+=(e.clientX-drag.x)*.009;pitch=Math.max(.35,Math.min(1.3,pitch+(e.clientY-drag.y)*.006));drag={id:e.pointerId,x:e.clientX,y:e.clientY};kick();};
  canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;kick();};
  canvas.onwheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();scale=Math.max(.8,Math.min(2.2,scale-e.deltaY*.002));kick();};
  canvas.onkeydown=e=>{touch();if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')yaw-=.2;if(e.key==='ArrowRight')yaw+=.2;if(e.key==='ArrowUp')pitch=Math.min(1.3,pitch+.1);if(e.key==='ArrowDown')pitch=Math.max(.35,pitch-.1);if(e.key==='+')scale=Math.min(2.2,scale+.1);if(e.key==='-')scale=Math.max(.8,scale-.1);kick();};
  canvas.addEventListener('webglcontextlost',()=>{if(alive)host.dispatchEvent(new CustomEvent('carevigate-3d-unavailable',{bubbles:true}));});
  const io='IntersectionObserver' in window?new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)touch();}):null;io?.observe(canvas);
  const onVisibility=()=>{if(!document.hidden)touch();};document.addEventListener('visibilitychange',onVisibility);
  const resize=new ResizeObserver(()=>kick());resize.observe(host);
  if(walk)startWalk();
  draw();
  return {
   walk:startWalk,
   get walking(){return walking;},
   dispose(){alive=false;if(frame)cancelAnimationFrame(frame);resize.disconnect();io?.disconnect();document.removeEventListener('visibilitychange',onVisibility);gl.deleteBuffer(staticBuffer);gl.deleteBuffer(dynamicBuffer);if(shadowFbo){gl.deleteFramebuffer(shadowFbo);gl.deleteRenderbuffer(shadowDepth);gl.deleteTexture(shadowTex);}gl.deleteProgram(program);if(shadowProgram)gl.deleteProgram(shadowProgram);for(const s of shaders)gl.deleteShader(s);gl.getExtension('WEBGL_lose_context')?.loseContext();host.classList.remove('cv-webgl-host');}
  };
 }
 window.CarevigateIndoor3D=Object.freeze({mount});
})();
