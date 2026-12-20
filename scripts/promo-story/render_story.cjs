const {chromium}=require('playwright');const fs=require('fs');
// usage: node render5.cjs lang fps outdir [t1,t2,...|all] [part/parts]
const [lang,fpsS,out,spec,partS]=process.argv.slice(2);const fps=+fpsS;fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
const p=await b.newPage({viewport:{width:720,height:1280},deviceScaleFactor:1.5});
p.on('pageerror',e=>console.log('PAGEERR',e.message));p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log('C',m.text().slice(0,200))});
await p.goto(`http://127.0.0.1:4180/story.html?lang=${lang}`);await p.waitForFunction(()=>window.READY,null,{timeout:120000});
const total=await p.evaluate(()=>window.TOTAL);console.log('total',total.toFixed(2),JSON.stringify(await p.evaluate(()=>window.BEATS)));
let times;if(!spec||spec==='all'){const n=Math.floor(total*fps);times=[...Array(n)].map((_,i)=>[i,i/fps]);}else times=spec.split(',').map(x=>[x,+x]);
if(partS){const [a,n]=partS.split('/').map(Number);times=times.filter((_,i)=>i%n===a);}
const t0=Date.now();let k=0;
for(const [i,t] of times){await p.evaluate(t=>window.renderAt(t),t);const name=typeof i==='number'?String(i).padStart(5,'0'):'t'+i;await p.screenshot({path:`${out}/f${name}.jpg`,type:'jpeg',quality:93});if(++k%25==0)console.log(k,'/',times.length,((Date.now()-t0)/k/1000).toFixed(2),'s/frame');}
console.log('done',((Date.now()-t0)/1000).toFixed(0),'s');await b.close();})();
