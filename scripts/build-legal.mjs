import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),demo=path.join(root,'demo');
// These two runtime variables are public operator details, never API credentials.
const name=(process.env.SITE_OPERATOR_NAME||'').trim(),email=(process.env.SITE_CONTACT_EMAIL||'').trim();
const config={operator:name.length>1&&name.length<=120&&!/[\r\n<>]/.test(name)?name:'',email:/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)&&email.length<=254?email:''};
const configScript='window.DentalLegalPublicConfig=Object.freeze('+JSON.stringify(config).replace(/</g,'\\u003c')+');\n';
fs.writeFileSync(path.join(demo,'legal-config.js'),configScript);
const window={DentalLegalPublicConfig:config};vm.runInNewContext(fs.readFileSync(path.join(demo,'legal.js'),'utf8'),{window});
const minimalStyle=fs.readFileSync(path.join(demo,'minimal.css'),'utf8');
const appStyle=fs.readFileSync(path.join(demo,'app.css'),'utf8')+'\n'+minimalStyle;
const light=minimalStyle.match(/html\[data-theme=light\]\s*\{([^}]+)\}/)?.[1]||'';
const style=appStyle+'\n'+fs.readFileSync(path.join(demo,'legal.css'),'utf8')+'\n@media(prefers-color-scheme:light){:root{'+light+'}}';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
for(const lang of ['ru','en','kk'])for(const page of ['terms','privacy','copyright']){
 const filename=page+(lang==='ru'?'':'-'+lang)+'.html',title=window.DentalLegal.title(page,lang),home={ru:'На главную',en:'Home',kk:'Басты бетке'}[lang];
 const links=['ru','en','kk'].map(l=>`<a href="./${page+(l==='ru'?'':'-'+l)}.html" ${l===lang?'aria-current="page"':''}>${{ru:'Русский',en:'English',kk:'Қазақша'}[l]}</a>`).join('');
 const html=`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="description" content="${esc(title)} — Dental X AI"><title>${esc(title)} — Dental X AI</title><style>${style.replace(/<\/style/gi,'<\\/style')}</style></head><body><main class="entry legal-entry"><a class="button secondary" href="./index.html#home">← ${home}</a><nav class="legal-language-links" aria-label="Language">${links}</nav>${window.DentalLegal.render({page,lang,standalone:true})}</main></body></html>`;
 fs.writeFileSync(path.join(demo,filename),html);
}
console.log('Built 9 static legal pages (RU/EN/KK); public operator details only.');
