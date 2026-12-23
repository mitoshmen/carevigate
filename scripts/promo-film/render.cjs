// usage: node render.cjs <ru|kk|en> <outdir> <spec> [part/parts] [draft]
// spec: all | r<from>-<to> (frame range) | 1.5,3,24.2 (seconds). Frames are posted by the page to this process, no screenshots.
const {chromium}=require('playwright');const fs=require('fs'),path=require('path'),http=require('http');
const [L,out,spec='all',partS,draft]=process.argv.slice(2);const SITE=process.env.FILM_SITE;fs.mkdirSync(out,{recursive:true});const FPS=24,TOTAL=104;
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/save'){const w=fs.createWriteStream(path.join(out,u.searchParams.get('i')+'.jpg'));q.pipe(w);w.on('finish',()=>r.end('ok'));return;}
 const f=path.join(SITE,path.normalize(decodeURIComponent(u.pathname)));fs.readFile(f,(e,b)=>{if(e){r.statusCode=404;return r.end();}r.setHeader('content-type',MIME[path.extname(f)]||'application/octet-stream');r.end(b);});});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const port=srv.address().port;
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});const p=await b.newPage({viewport:{width:1920,height:804},deviceScaleFactor:1});let bad=0;
p.on('pageerror',e=>{bad++;console.log('PAGEERR',e.message.slice(0,400));});p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|swiftshader|404/i.test(m.text()))console.log('C',m.text().slice(0,300));});
await p.goto(`http://127.0.0.1:${port}/film.html?lang=${L}${draft?'&draft=1':''}`);await p.waitForFunction(()=>window.READY,null,{timeout:120000}).catch(e=>{console.log('not ready',e.message.slice(0,80));process.exit(1);});
let F;if(spec==='all')F=[...Array(FPS*TOTAL)].map((_,i)=>[i/FPS,String(i).padStart(5,'0')]);else if(spec[0]==='r'){const [a,z]=spec.slice(1).split('-').map(Number);F=[];for(let i=a;i<=z;i++)F.push([i/FPS,String(i).padStart(5,'0')]);}else F=spec.split(',').map(x=>[+x,'t'+(+x).toFixed(2).padStart(6,'0')]);
if(partS&&partS!=='-'){const [a,n]=partS.split('/').map(Number);const B=12;F=F.filter((_,i)=>Math.floor(i/B)%n===a);}
F=F.filter(([,n])=>spec[0]!=='r'&&spec!=='all'||!fs.existsSync(path.join(out,n+'.jpg')));
const t0=Date.now();let k=0,last='';for(const [t,n] of F){const t1=Date.now();try{const s=await p.evaluate(([t,n])=>window.saveAt(t,n),[t,n]);if(spec[0]!=='r'&&spec!=='all')console.log(n,s,Date.now()-t1,'ms');else if(++k%100===0)console.log(L,partS||'',k,'/',F.length,s,((Date.now()-t0)/k/1000).toFixed(2),'s/frame');}catch(e){bad++;console.log('ERR',n,e.message.slice(0,500));if(bad>6)break;}}
console.log('done',L,F.length,'frames',((Date.now()-t0)/1000).toFixed(0)+'s','errors',bad);await b.close();srv.close();process.exit(bad?1:0);})();
