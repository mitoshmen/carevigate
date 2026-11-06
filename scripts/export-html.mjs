import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const publicRoot=path.join(root,'client/public');
let html=fs.readFileSync(path.join(publicRoot,'dental-x-original.html'),'utf8');
for(const name of ['api-client.js','auth-bridge.js','web-platform.js']) {
 const script=fs.readFileSync(path.join(publicRoot,name),'utf8').replaceAll('</script','<\\/script');
 const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 html=html.replace(new RegExp('<script\\b[^>]*src=["\\\']/'+escaped+'["\\\'][^>]*>\\s*</script>','g'),()=>'<script>\n'+script+'\n</script>');
}
html=html.replace(/<link\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com|rel=["']manifest["'])[^>]*>/g,'');
const summary='Это копия интерфейса, включая предпросмотр в чате. Анализ рентгена, Gemini и вход Google/Telegram доступны только на опубликованном сайте с сервером. Файл не подключён к API.';
const boot=`<script>
document.addEventListener('DOMContentLoaded',()=>{
 const note=document.createElement('div');note.setAttribute('role','status');note.style.cssText='position:relative;z-index:200;background:var(--surface,#242019);color:var(--muted,#a89e8c);padding:10px 20px;font:12px/1.5 system-ui;text-align:center;border-bottom:1px solid var(--border,#3d372d)';note.textContent=${JSON.stringify(summary)};document.body.prepend(note);
 document.addEventListener('click',event=>{const anchor=event.target.closest('a');if(anchor&&['/privacy','/delete-account'].includes(anchor.getAttribute('href'))){event.preventDefault();alert('Политика обработки данных и удаление аккаунта доступны на сервере. В локальной копии нет серверной сессии. Сообщение и текст находок передаются Google только после отдельного согласия; снимок обрабатывается YOLO на сервере. Не отправляйте личные данные.');}});
});
</script>`;
html=html.replace(/<head>/i, '<head>\n<script>window.DENTALX_STANDALONE=true;</script>');
html=html.replace('</head>',boot+'\n</head>');
const output=path.resolve(process.env.DELIVERY_DIR || path.join(root,'artifacts/delivery'));
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'Dental-X.html'),html);
fs.writeFileSync(path.join(output,'Dental-X-code.txt'),html);
const download=path.join(publicRoot,'downloads');fs.mkdirSync(download,{recursive:true});
fs.writeFileSync(path.join(download,'Dental-X.html'),html);
console.log('Standalone HTML exported:',Buffer.byteLength(html),'bytes');
