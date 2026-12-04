import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
export function verifyTelegramWidget(input:Record<string,unknown>,token:string,now=Math.floor(Date.now()/1000)){
 const fields=['id','first_name','last_name','username','photo_url','auth_date'];
 if(!token||!/^\d{1,20}$/.test(String(input.id||''))||typeof input.hash!=='string'||!/^[a-f0-9]{64}$/i.test(input.hash))throw Error('invalid_telegram_signature');
 const data:Record<string,string>={};for(const key of fields){if(input[key]!==undefined){if(typeof input[key]!=='string'||(input[key] as string).length>2048)throw Error('invalid_telegram_fields');data[key]=input[key] as string;}}
 if(!/^\d{1,12}$/.test(data.auth_date||''))throw Error('invalid_telegram_date');
 const date=Number(data.auth_date);if(date<now-300||date>now+30)throw Error('stale_telegram_login');
 const check=Object.keys(data).sort().map(k=>k+'='+data[k]).join('\n');
 const expected=createHmac('sha256',createHash('sha256').update(token).digest()).update(check).digest();
 if(!timingSafeEqual(expected,Buffer.from(input.hash,'hex')))throw Error('invalid_telegram_signature');
 return {sub:data.id,name:[data.first_name,data.last_name].filter(Boolean).join(' ').slice(0,255)||data.username||'Telegram user'};
}
export function telegramWidgetPage(username:string,callback:string){
 if(!/^[A-Za-z0-9_]{5,32}$/.test(username))throw Error('invalid_bot_username');
 const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Вход через Telegram — Carevigate</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0b1323;color:#eaf1ff;font:16px/1.6 system-ui}main{padding:28px;max-width:440px;text-align:center}p{color:#a6b7d0}a{color:#62b0ff}h1{font-size:26px}</style></head><body><main><h1>Вход через Telegram</h1><p>Подтвердите вход в своём Telegram. Пароль Telegram на сайте вводить не нужно.</p><script async src="https://telegram.org/js/telegram-widget.js?22" data-telegram-login="${escape(username)}" data-size="large" data-userpic="false" data-request-access="write" data-auth-url="${escape(callback)}"></script><p><a href="/demo/">Вернуться на главную</a></p></main></body></html>`;
}
