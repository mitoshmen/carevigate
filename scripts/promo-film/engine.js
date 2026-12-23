// Shared tools of the big trailer: math, renderer, light, 3D letters, live phone, mirror floor, interiors, city.
import * as THREE from 'three';
import {Font} from 'three/addons/loaders/FontLoader.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
export {THREE};
export const LANG=new URLSearchParams(location.search).get('lang')||'ru';
export const W=1920,H=804;

/* ---------- math: everything is a pure function of time, so any frame can be rendered alone ---------- */
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t,seg=(t,a,b)=>clamp((t-a)/(b-a));
export const sm=x=>{x=clamp(x);return x*x*(3-2*x);},sm2=x=>{x=clamp(x);return x*x*x*(x*(6*x-15)+10);};
export const inC=x=>clamp(x)**3,outC=x=>1-(1-clamp(x))**3,outE=x=>x>=1?1:1-2**(-10*clamp(x)),inE=x=>x<=0?0:2**(10*clamp(x)-10);
export const outB=x=>{x=clamp(x);const c=1.4;return 1+(c+1)*(x-1)**3+c*(x-1)**2;};
export function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export const wob=(t,s)=>Math.sin(t*1.13+s)*.5+Math.sin(t*2.17+s*2.1)*.3+Math.sin(t*3.71+s*3.7)*.2;
export const flick=(t,s)=>{const q=Math.floor(t*24);const r=rng(q*7919+s*104729)();return r;};
// key list [[t,...values]]: eased between keys, or one smooth spline through all of them
export function kf(t,K,ease=sm2){if(t<=K[0][0])return K[0].slice(1);for(let i=1;i<K.length;i++)if(t<=K[i][0]){const a=K[i-1],b=K[i],u=ease((t-a[0])/(b[0]-a[0]));return a.slice(1).map((v,j)=>mix(v,b[j+1],u));}return K.at(-1).slice(1);}
export function ks(t,K){const n=K.length;if(t<=K[0][0])return K[0].slice(1);if(t>=K[n-1][0])return K[n-1].slice(1);let i=1;while(t>K[i][0])i++;const a=K[i-1],b=K[i],h=b[0]-a[0],u=(t-a[0])/h;
 const m=(k,j)=>k<=0?(K[1][j]-K[0][j])/(K[1][0]-K[0][0]):k>=n-1?(K[n-1][j]-K[n-2][j])/(K[n-1][0]-K[n-2][0]):(K[k+1][j]-K[k-1][j])/(K[k+1][0]-K[k-1][0]);
 return a.slice(1).map((v,q)=>{const j=q+1,u2=u*u,u3=u2*u;return(2*u3-3*u2+1)*a[j]+(u3-2*u2+u)*h*m(i-1,j)+(-2*u3+3*u2)*b[j]+(u3-u2)*h*m(i,j);});}
export function hit(t,times,decay=7){let v=0;for(const h of times)if(t>=h)v+=Math.exp(-(t-h)*decay);return v;}

/* ---------- renderer ---------- */
export const canvas=document.getElementById('c');
export const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(1);renderer.setSize(W,H,false);renderer.autoClear=false;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
const pm=new THREE.PMREMGenerator(renderer);
export const col=(r,g,b)=>new THREE.Color().setRGB(r,g,b);
function studio(parts,bg){const s=new THREE.Scene();s.background=col(...bg);for(const [w,h,x,y,z,r,g,b] of parts){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:col(r,g,b),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m);}return pm.fromScene(s,.02).texture;}
export const ENV={
 blue:studio([[18,5,0,13,3,9,10,13],[2.2,16,-13,2,5,1.6,5,16],[1.4,16,13,3,3,5,4,15],[24,2.2,0,-7,12,.5,.9,2.2],[60,30,0,0,17,.95,1.12,1.5],[11,1.3,3,4.6,14,6,7,9],[10,3,-4,6,-13,2,4,10]],[.004,.008,.02]),
 red:studio([[16,3,0,13,2,7,1.2,.8],[1.6,16,-13,2,5,9,.7,.5],[1.0,16,13,3,3,6,.4,.5],[24,1.6,0,-7,12,.9,.12,.1],[60,30,0,0,17,.85,.62,.58],[9,1.1,-3,4.4,14,7,4,3.4]],[.006,.002,.002]),
 warm:studio([[20,8,0,13,3,9,8.6,8],[4,16,-13,2,5,5,6,8],[3,16,13,3,3,8,6.5,5],[24,5,0,-7,12,1.6,1.6,1.8]],[.12,.13,.16]),
};

/* ---------- textures ---------- */
export function cv(w,h,draw,k=1){const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);const x=c.getContext('2d');x.scale(k,k);draw(x,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
const rad=(stops)=>cv(256,256,x=>{const g=x.createRadialGradient(128,128,0,128,128,128);for(const [p,c] of stops)g.addColorStop(p,c);x.fillStyle=g;x.fillRect(0,0,256,256);});
export const TEX={
 glow:rad([[0,'rgba(255,255,255,1)'],[.18,'rgba(255,255,255,.55)'],[.45,'rgba(255,255,255,.16)'],[1,'rgba(255,255,255,0)']]),
 soft:rad([[0,'rgba(255,255,255,.8)'],[.5,'rgba(255,255,255,.3)'],[1,'rgba(255,255,255,0)']]),
 dot:rad([[0,'rgba(255,255,255,1)'],[.35,'rgba(255,255,255,.8)'],[1,'rgba(255,255,255,0)']]),
 bokeh:rad([[0,'rgba(255,255,255,.42)'],[.8,'rgba(255,255,255,.5)'],[.9,'rgba(255,255,255,.85)'],[.96,'rgba(255,255,255,.35)'],[1,'rgba(255,255,255,0)']]),
 streak:cv(1024,64,x=>{const d=x.createImageData(1024,64);for(let j=0;j<64;j++)for(let i=0;i<1024;i++){const u=(i-512)/512,v=(j-31.5)/32,a=Math.exp(-Math.abs(u)*3.4)*(1-Math.abs(u))*Math.exp(-(v*v)*(26+90*Math.abs(u)));const o=(j*1024+i)*4;d.data[o]=d.data[o+1]=d.data[o+2]=255;d.data[o+3]=255*Math.min(1,a*1.2);}x.putImageData(d,0,0);}),
 beam:cv(256,512,x=>{const d=x.createImageData(256,512);for(let j=0;j<512;j++)for(let i=0;i<256;i++){const u=(i-127.5)/128,v=j/512,a=Math.exp(-u*u*9)*(1-v)**1.4;const o=(j*256+i)*4;d.data[o]=d.data[o+1]=d.data[o+2]=255;d.data[o+3]=255*a;}x.putImageData(d,0,0);}),
 line:cv(64,64,x=>{const g=x.createLinearGradient(0,0,0,64);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.38,'rgba(255,255,255,.16)');g.addColorStop(.47,'rgba(255,255,255,1)');g.addColorStop(.53,'rgba(255,255,255,1)');g.addColorStop(.62,'rgba(255,255,255,.16)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);}),
};
export const loadTex=u=>new Promise((r,j)=>new THREE.TextureLoader().load(u,t=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;r(t);},undefined,()=>j(new Error('texture '+u))));
export const LOGO=await loadTex('assets/logo.png');export const LOGO_AR=LOGO.image.height/LOGO.image.width;
export const basic=(o)=>new THREE.MeshBasicMaterial({transparent:true,toneMapped:false,depthWrite:false,...o});
export const add=(o)=>basic({blending:THREE.AdditiveBlending,...o});
export function plane(w,h,mat,x=0,y=0,z=0){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);m.position.set(x,y,z);return m;}
export function sprite(tex,color,w,h,op=1){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:op,toneMapped:false}));s.scale.set(w,h||w,1);return s;}
export const F6='Mont6,Inter,sans-serif',F8='Mont8,Inter,sans-serif';
for(const f of ['30px Mont8','30px Mont6','30px Unb','600 30px Inter','700 30px Inter'])await document.fonts.load(f,'АӘӨqW');
export function rr(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
// The same for cards drawn in small units: at 1px the browser rounds letter widths, so the text is measured large.
export function fitSmall(x,text,px,maxW,fam){x.font=`200px ${fam}`;x.font=`${Math.min(px,maxW*200/x.measureText(text).width)}px ${fam}`;return x;}
export function fitFont(x,text,px,maxW,fam,wgt=''){let s=px;do{x.font=`${wgt} ${s}px ${fam}`.trim();s*=.97;}while(x.measureText(text).width>maxW&&s>4);return x;}
export function wrap(x,text,px,py,maxW,lh){let line='';for(const w of text.split(' ')){const t=line?line+' '+w:w;if(x.measureText(t).width>maxW&&line){x.fillText(line,px,py);line=w;py+=lh;}else line=t;}x.fillText(line,px,py);return py;}

/* ---------- 3D letters ---------- */
const J=async u=>(await fetch(u)).json();
const FONTS={mont:new Font(await J('fonts/mont800.json')),semi:new Font(await J('fonts/mont600.json')),unb:new Font(await J('fonts/unb700.json'))};
const gc=new Map();
function glyph(font,ch,size,depth,bevel){const k=[font,ch,size,depth,bevel].join('|');if(gc.has(k))return gc.get(k);const F=FONTS[font],gl=F.data.glyphs[ch];const g=new THREE.ExtrudeGeometry(F.generateShapes(ch,size),{depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel*.6,bevelSegments:3,curveSegments:8});
 const cap=(font==='unb'?.75:.7)*size;g.translate(-gl.ha/F.data.resolution*size/2,-cap/2,-depth/2);{const p=g.attributes.position,a=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){const v=clamp(p.getY(i)/cap+.5);a.set([mix(.36,1,v),mix(.44,1,v),mix(.62,1,v)],i*3);}g.setAttribute('color',new THREE.BufferAttribute(a,3));}gc.set(k,g);return g;}
// Each letter is its own mesh with the pivot in its centre: userData.L is the list, userData.w the full width.
export function text3(str,{size=1,depth=.22,font='mont',track=.05,mat,align='c',bevel=.022,maxW=0}={}){const g=new THREE.Group(),F=FONTS[font].data,L=[];let x=0;
 for(const ch of str){const gl=F.glyphs[ch];if(!gl)throw new Error(`no glyph "${ch}" in ${font}`);const a=gl.ha/F.resolution*size;if(ch!==' '){const m=new THREE.Mesh(glyph(font,ch,size,depth*size,bevel*size),mat);m.userData.x=x+a/2;L.push(m);g.add(m);}x+=a+track*size;}
 const w=x-track*size,o=align==='c'?-w/2:align==='r'?-w:0;L.forEach((m,i)=>{m.userData.x+=o;m.userData.i=i;m.position.x=m.userData.x;});g.userData={w,L};if(maxW&&w>maxW)g.scale.setScalar(maxW/w);return g;}
export const metal=(o={})=>new THREE.MeshStandardMaterial({color:0xe6edff,metalness:1,roughness:.2,envMap:ENV.blue,envMapIntensity:1.15,vertexColors:true,fog:false,...o});
export const MAT={silver:metal(),blue:metal({color:0x5b95ff,roughness:.22,emissive:0x1238b0,emissiveIntensity:.5,envMapIntensity:1.5}),red:metal({color:0xff5a48,envMap:ENV.red,envMapIntensity:1.5,roughness:.26,emissive:0x4a0402,emissiveIntensity:.8}),steel:metal({color:0x9fb0c9,roughness:.34,envMap:ENV.red}),gold:metal({color:0xffd9a0})};
// letters come in one after another: rise, turn and settle
export function lettersIn(g,t,{d=.5,stagger=.035,dy=1.2,rot=.9,from=0,z=0}={}){for(const m of g.userData.L){const u=outE((t-from-m.userData.i*stagger)/d);m.position.set(m.userData.x,(1-u)*dy,(1-u)*z);m.rotation.set((1-u)*rot,0,0);m.visible=u>.004;m.scale.setScalar(mix(.6,1,u));}}

/* ---------- live phone screens ---------- */
class Seq{constructor(n,lang=LANG){this.n=n;this.lang=lang;this.cur=-1;}
 async init(){const j=await J(`ui/${this.lang}/${this.n}/times.json`);this.t=j.t;this.len=j.len;this.tex=new THREE.Texture();Object.assign(this.tex,{colorSpace:THREE.SRGBColorSpace,flipY:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter,anisotropy:4});return this;}
 idx(t){let i=0;while(i+1<this.t.length&&this.t[i+1]<=t)i++;return i;}
 async at(t){const i=this.idx(t);if(i===this.cur)return;const b=await(await fetch(`ui/${this.lang}/${this.n}/r${String(i).padStart(4,'0')}.jpg`)).blob();const old=this.tex.image;this.tex.image=await createImageBitmap(b,{imageOrientation:'flipY'});this.tex.needsUpdate=true;this.cur=i;if(old&&old.close)setTimeout(()=>old.close(),2000);}}
const seqs=new Map();
export async function ui(n,lang=LANG,copy=''){const k=lang+n+copy;if(!seqs.has(k))seqs.set(k,await new Seq(n,lang).init());return seqs.get(k);}
export function rrShape(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s;}
export function rrGeom(w,h,r){const g=new THREE.ShapeGeometry(rrShape(w,h,r),18),p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+w/2)/w,(p.getY(i)+h/2)/h);return g;}
export const PW=7,PH=15.15;const bodyG=new THREE.ExtrudeGeometry(rrShape(PW,PH,1.15),{depth:.5,bevelEnabled:true,bevelThickness:.16,bevelSize:.16,bevelSegments:6,curveSegments:28});bodyG.translate(0,0,-.25);
const bezG=rrGeom(7.02,15.17,1.08),scrG=rrGeom(6.72,6.72*1688/780,.92);
const islG=new THREE.ShapeGeometry(rrShape(1.62,.46,.23),12);
const glareT=cv(256,256,x=>{const g=x.createLinearGradient(0,0,256,256);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.40,'rgba(255,255,255,0)');g.addColorStop(.47,'rgba(255,255,255,.5)');g.addColorStop(.56,'rgba(255,255,255,.18)');g.addColorStop(.6,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,256,256);});
glareT.wrapS=glareT.wrapT=THREE.RepeatWrapping;
export class Phone{constructor(){this.root=new THREE.Group();const r=this.root;this.frame=new THREE.MeshStandardMaterial({color:0x5b6d96,metalness:1,roughness:.24,envMap:ENV.blue,envMapIntensity:1.25});r.add(new THREE.Mesh(bodyG,this.frame));
  const bz=new THREE.Mesh(bezG,new THREE.MeshBasicMaterial({color:0x010205}));bz.position.z=.415;r.add(bz);
  this.mat=new THREE.MeshBasicMaterial({toneMapped:false,color:0xffffff});this.scr=new THREE.Mesh(scrG,this.mat);this.scr.position.z=.425;r.add(this.scr);
  this.mat2=new THREE.MeshBasicMaterial({toneMapped:false,transparent:true,opacity:0});this.scr2=new THREE.Mesh(scrG,this.mat2);this.scr2.position.z=.432;this.scr2.visible=false;r.add(this.scr2);
  const is=new THREE.Mesh(islG,new THREE.MeshBasicMaterial({color:0}));is.position.set(0,6.72,.445);r.add(is);
  this.gl=add({map:glareT.clone(),opacity:.07});const g=new THREE.Mesh(scrG,this.gl);g.position.z=.46;r.add(g);
  for(const [x,y,h] of [[-3.66,3.6,1],[-3.66,2.2,1],[3.66,3,1.6]]){const b=new THREE.Mesh(new THREE.BoxGeometry(.14,h,.22),this.frame);b.position.set(x,y,0);r.add(b);}
  this.halo=sprite(TEX.soft,0x2f6bff,30,34,.0);this.halo.position.z=-3;r.add(this.halo);r.traverse(o=>{if(o.material)o.material.fog=false;});}
 show(tex,b=1){if(this.mat.map!==tex){this.mat.map=tex;this.mat.needsUpdate=true;}this.mat.color.setScalar(b);return this;}
 over(tex,o){this.scr2.visible=o>.002;if(this.mat2.map!==tex){this.mat2.map=tex;this.mat2.needsUpdate=true;}this.mat2.opacity=o;return this;}
 pose(x,y,z,rx=0,ry=0,rz=0,s=1){this.root.position.set(x,y,z);this.root.rotation.set(rx,ry,rz);this.root.scale.setScalar(s);this.gl.map.offset.set(ry*.55+.05,rx*.4);return this;}}

/* ---------- set helpers ---------- */
export function cam(fov=32,near=.05,far=600){return new THREE.PerspectiveCamera(fov,W/H,near,far);}
export function setCam(c,[px,py,pz,tx,ty,tz,fov,roll=0]){c.position.set(px,py,pz);c.up.set(0,1,0);c.lookAt(tx,ty,tz);if(roll)c.rotateZ(roll);if(fov&&Math.abs(c.fov-fov)>1e-6){c.fov=fov;c.updateProjectionMatrix();}c.updateMatrixWorld();}
export function shake(c,a,t){if(a<.0005)return;c.position.x+=wob(t*9,1)*a;c.position.y+=wob(t*11,4)*a;c.rotateZ(wob(t*10,7)*a*.05);c.updateMatrixWorld();}
export function dust(n,[bx,by,bz],size,seed=1,color=0xa9c8ff,op=.6,v=[.12,.2,.08]){const r=rng(seed),P=[],a=new Float32Array(n*3);for(let i=0;i<n;i++)P.push([(r()-.5)*bx,(r()-.5)*by,(r()-.5)*bz,r()*6.28]);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(a,3));
 const m=new THREE.Points(g,new THREE.PointsMaterial({size,map:TEX.dot,color,transparent:true,opacity:op,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true,toneMapped:false}));m.frustumCulled=false;
 const wr=(x,b)=>((x+b/2)%b+b)%b-b/2;m.userData.at=(t,k=1)=>{P.forEach(([x,y,z,s],i)=>{a[i*3]=wr(x+Math.sin(t*.5+s)*.35+v[0]*t*k,bx);a[i*3+1]=wr(y+v[1]*t*k+Math.cos(t*.4+s)*.2,by);a[i*3+2]=wr(z+v[2]*t*k,bz);});g.attributes.position.needsUpdate=true;};m.userData.at(0);return m;}
// Glossy floor: a second render from the mirrored camera, blurred and added on top of the painted floor.
export function mirror(w,h,{k=.5,lod=2,tint=0xffffff,fres=1,far=1e4,res=[768,322]}={}){const m=new Reflector(new THREE.PlaneGeometry(w,h),{color:tint,textureWidth:res[0],textureHeight:res[1],multisample:0,shader:{name:'gloss',uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},k:{value:k},lod:{value:lod},fres:{value:fres},far:{value:far}},
 vertexShader:`uniform mat4 textureMatrix;varying vec4 vU;varying vec3 vP;void main(){vU=textureMatrix*vec4(position,1.);vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform vec3 color;uniform sampler2D tDiffuse;uniform float k,lod,fres,far;varying vec4 vU;varying vec3 vP;
 void main(){vec2 uv=vU.xy/vU.w;vec3 c=vec3(0.);float s=0.;for(int i=-7;i<=7;i++){float q=1.-abs(float(i))/8.;c+=min(textureLod(tDiffuse,uv+vec2(0.,float(i)*.0031*lod),lod).rgb,vec3(6.))*q;s+=q;}
 vec3 v=normalize(cameraPosition-vP);float f=mix(1.,pow(1.-max(v.y,0.),2.2)*1.15+.1,fres);float dd=distance(cameraPosition,vP)/far;gl_FragColor=vec4(c/s*color*k*f*exp(-dd*dd),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`}});
 const rt=m.getRenderTarget();rt.texture.generateMipmaps=true;rt.texture.minFilter=THREE.LinearMipmapLinearFilter;m.material.transparent=true;m.material.blending=THREE.AdditiveBlending;m.material.depthWrite=false;m.rotation.x=-Math.PI/2;m.renderOrder=1;return m;}
// Room paint with real falloff from ceiling panels, corner shade, fog and one moving light. Panels can be switched one by one.
export function room({hw=1.4,hh=2.9,z0=0,dz=3.6,n=24,px=[0],power=5.5,tone=[1,.97,.92],amb=[.05,.055,.07],fog=[.01,.014,.024],dens=.03,ao=1}={}){
 const S={on:{value:new Float32Array(24).fill(1)},hw:{value:hw},hh:{value:hh},z0:{value:z0},dz:{value:dz},n:{value:n},px:{value:new Float32Array([...px,0,0,0].slice(0,3))},nx:{value:px.length},pw:{value:power},tone:{value:col(...tone)},amb:{value:col(...amb)},fog:{value:col(...fog)},dens:{value:dens},ao:{value:ao},lp:{value:new THREE.Vector3(0,1,0)},lc:{value:col(0,0,0)},lp2:{value:new THREE.Vector3(0,1,0)},lc2:{value:col(0,0,0)}};
 const mat=({map=null,color=[1,1,1],emis=[0,0,0],rep=[1,1],side=THREE.FrontSide}={})=>new THREE.ShaderMaterial({side,defines:map?{M:1}:{},uniforms:{...S,map:{value:map},c:{value:col(...color)},e:{value:col(...emis)},rep:{value:new THREE.Vector2(...rep)}},
  vertexShader:`varying vec3 vP,vN;varying vec2 vU;uniform vec2 rep;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vU=uv*rep;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`uniform float on[24];uniform float px[3];uniform int nx,n;uniform float hw,hh,z0,dz,pw,dens,ao;uniform vec3 tone,amb,fog,c,e,lp,lc,lp2,lc2;varying vec3 vP,vN;varying vec2 vU;
  #ifdef M
  uniform sampler2D map;
  #endif
  vec3 pt(vec3 p,vec3 k,vec3 N){vec3 d=p-vP;float r=dot(d,d);return k*(max(dot(N,d/sqrt(r)),0.)*.85+.15)/(r+.35);}
  void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 A=c;
  #ifdef M
  A*=texture2D(map,vU).rgb;
  #endif
  float E=0.,Wa=0.,Wo=0.;int b=int(floor((z0-vP.z)/dz+.5));for(int j=0;j<3;j++){if(j>=nx)break;for(int i=-3;i<=3;i++){int q=b+i;if(q<0||q>=n)continue;vec3 d=vec3(px[j],hh-.02,z0-float(q)*dz)-vP;float r=dot(d,d);vec3 l=d/sqrt(r);E+=on[q]*max(dot(N,l),0.)*(max(l.y,0.)*.9+.1)/(r+.55);float w=exp(-.5*d.z*d.z/(dz*dz));Wa+=w;Wo+=w*on[q];}}
  float o=1.;if(abs(N.y)<.5)o=mix(.5,1.,smoothstep(0.,.55,vP.y))*mix(.62,1.,smoothstep(0.,.4,hh-vP.y));else o=mix(.45,1.,smoothstep(0.,.8,hw-abs(vP.x)));o=mix(1.,o,ao);
  if(N.y<-.5)E+=.10*(Wa>1e-3?Wo/Wa:1.);vec3 C=A*(amb+tone*E*pw)*o+A*(pt(lp,lc,N)+pt(lp2,lc2,N))+e;float D=distance(cameraPosition,vP)*dens;gl_FragColor=vec4(mix(fog,C,exp(-D*D)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`});
 return{S,mat};}
export const box=(w,h,d,mat,x=0,y=0,z=0)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);return m;};
// Night city of instanced blocks; windows are drawn by the shader.
export function city({n=24,gap=3.4,seed=5,clear=()=>false,lit=.42,tone=[1,.72,.42],base=[.012,.018,.034],fog=[.006,.012,.03],dens=.017,haze=0}={}){const r=rng(seed),M=[];const q=new THREE.Matrix4();
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){const x=i*gap+(r()-.5)*.5,z=j*gap+(r()-.5)*.5,a=r(),d=Math.hypot(i,j)/n;const h=(.8+a*a*4.2)*(1.15-.5*d),w=1.5+r()*.8,l=1.5+r()*.8;if(clear(x,z))continue;q.makeScale(w,h,l);q.setPosition(x,h/2,z);M.push(q.clone());}
 const U={lit:{value:lit},tone:{value:col(...tone)},base:{value:col(...base)},fog:{value:col(...fog)},dens:{value:dens},pw:{value:1},haze:{value:haze}};
 const m=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.ShaderMaterial({uniforms:U,vertexShader:`varying vec3 vP,vN;varying float vS;void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vP=w.xyz;vN=normal;vS=fract(sin(float(gl_InstanceID)*12.9898)*43758.5453);gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`uniform float lit,dens,pw,haze;uniform vec3 tone,base,fog;varying vec3 vP,vN;varying float vS;float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+vS*91.7)*43758.5453);}
  void main(){vec3 C=base*(vN.y>.5?1.6:.7+.5*abs(vN.x));float D=distance(cameraPosition,vP);if(vN.y<.5){vec2 g=(abs(vN.x)>.5?vP.zy:vP.xy)/vec2(.21,.25);vec2 f=fract(g);float k=h2(floor(g));float w=step(.2,f.x)*step(f.x,.8)*step(.26,f.y)*step(f.y,.8);float on=step(1.-lit*(.35+vS),k);float far=smoothstep(16.,60.,D);w=mix(w,.32,far);on=mix(on,lit*(.35+vS)*.8,far*.8);vec3 t=mix(tone,vec3(.55,.75,1.),step(.72,fract(k*17.)));C+=t*w*on*(.45+.9*fract(k*31.))*pw;}
  float a=D*dens,F=exp(-a*a);gl_FragColor=vec4(haze>.5?C:mix(fog,C,F),1.);
  #include <tonemapping_fragment>
  if(haze>.5)gl_FragColor.rgb=mix(fog,gl_FragColor.rgb,F);
  #include <colorspace_fragment>
  }`}),M.length);M.forEach((x,i)=>m.setMatrixAt(i,x));m.frustumCulled=false;m.userData.U=U;return m;}
// Night sky and ground that melt into the same haze as the city (city({haze:1,fog:hz,dens})), so that there is no hard horizon.
export function hazeWorld({hz=[.007,.015,.04],top=[.0012,.0025,.008],ground=[.0016,.003,.008],dens=.0145,h=.34}={}){const G=new THREE.Group(),U={hz:{value:col(...hz)},top:{value:col(...top)},gr:{value:col(...ground)},dens:{value:dens},h:{value:h}};
 const d=new THREE.Mesh(new THREE.SphereGeometry(280,40,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:U,vertexShader:'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform vec3 hz,top;uniform float h;varying vec3 p;void main(){float y=normalize(p-cameraPosition).y;gl_FragColor=vec4(mix(hz,top,smoothstep(0.,h,y)),1.);\n#include <colorspace_fragment>\n}'}));d.renderOrder=-20;d.frustumCulled=false;
 const g=new THREE.Mesh(new THREE.PlaneGeometry(560,560),new THREE.ShaderMaterial({uniforms:U,vertexShader:'varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',fragmentShader:'uniform vec3 hz,gr;uniform float dens;varying vec3 p;void main(){float a=distance(cameraPosition,p)*dens;gl_FragColor=vec4(mix(hz,gr,exp(-a*a)),1.);\n#include <colorspace_fragment>\n}'}));g.rotation.x=-Math.PI/2;G.add(d,g);return G;}
// A glowing tube along a curve that grows from 0 to 1.
export function lightLine(points,{r=.05,color=[1.2,3.2,9],seg:sg=300,closed=false,glow=.9,tension=.5}={}){const c=points.getPointAt?points:new THREE.CatmullRomCurve3(points,closed,'catmullrom',tension);const g=new THREE.TubeGeometry(c,sg,r,8,closed);const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:col(...color),toneMapped:true}));const n=g.index.count;
 const head=sprite(TEX.glow,0x9cc4ff,glow,glow,1),G=new THREE.Group();G.add(m,head);G.userData={curve:c,set(a,b,h=1){a=clamp(a);b=clamp(b);const s=Math.floor(a*sg)*48,e=Math.floor(b*sg)*48;g.setDrawRange(s,Math.max(0,e-s));m.visible=e>s;c.getPointAt(b,head.position);head.material.opacity=h;head.visible=h>.004&&b>0;},mesh:m,head};G.userData.set(0,1,0);void n;return G;}
// Floating glass card with a drawn face.
export function card(w,h,draw,{k=200,r=.24,op=1}={}){const t=cv(w,h,(x)=>{x.save();draw(x,w,h);x.restore();},k);const m=plane(w,h,basic({map:t,opacity:op}));m.renderOrder=6;m.userData={w,h,r};return m;}
export function glass(x,w,h,{fill='rgba(14,26,58,.86)',edge='rgba(140,180,255,.55)',r=.24,glow='rgba(60,120,255,.45)'}={}){const p=.16;x.shadowColor=glow;x.shadowBlur=.3*200;rr(x,p,p,w-2*p,h-2*p,r);x.fillStyle=fill;x.fill();x.shadowColor='transparent';x.shadowBlur=0;const g=x.createLinearGradient(0,p,0,h-p);g.addColorStop(0,'rgba(255,255,255,.13)');g.addColorStop(.5,'rgba(255,255,255,.02)');x.fillStyle=g;x.fill();x.lineWidth=.022;x.strokeStyle=edge;x.stroke();}
export const TAU=Math.PI*2;
