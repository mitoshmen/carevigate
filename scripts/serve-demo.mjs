import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../demo');
const port=Number(process.env.DEMO_PORT||4175);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid DEMO_PORT');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 if(!['GET','HEAD'].includes(req.method||'')){res.writeHead(405,{'Allow':'GET, HEAD'}).end();return;}
 let pathname;try{pathname=decodeURIComponent(new URL(req.url||'/', 'http://local').pathname);}catch{res.writeHead(400).end();return;}
 let asset=pathname.replace(/^\/demo(?=\/|$)/,'')||'/';
 if(!path.extname(asset))asset='/index.html';
 const file=path.resolve(root,'.'+(asset==='/'?'/index.html':asset));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 fs.stat(file,(error,stat)=>{
  if(error||!stat.isFile()){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Not found');return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});
  if(req.method==='HEAD'){res.end();return;}fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 });
});
server.listen(port,'127.0.0.1',()=>console.log('Demo server started on port '+port));
