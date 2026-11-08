import {describe,it,expect} from 'vitest';
import {createHmac,createHash} from 'node:crypto';
import {verifyTelegramWidget,telegramWidgetPage} from './telegramWidget';
const token='123456:test-token';const now=1800000000;
function signed(extra:Record<string,string>={}){const data={id:'123',first_name:'Анна',auth_date:String(now),...extra};const check=Object.entries(data).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');return {...data,hash:createHmac('sha256',createHash('sha256').update(token).digest()).update(check).digest('hex')};}
describe('Telegram widget signature',()=>{
 it('accepts an authentic fresh payload and rejects forged identities',()=>{expect(verifyTelegramWidget(signed(),token,now)).toEqual({sub:'123',name:'Анна'});expect(()=>verifyTelegramWidget({...signed(),id:'456'},token,now)).toThrow();expect(()=>verifyTelegramWidget(signed(),'wrong',now)).toThrow();});
 it('rejects expired/future logins and ambiguous query values',()=>{expect(()=>verifyTelegramWidget(signed({auth_date:String(now-301)}),token,now)).toThrow();expect(()=>verifyTelegramWidget(signed({auth_date:String(now+31)}),token,now)).toThrow();expect(()=>verifyTelegramWidget({...signed(),id:['123']},token,now)).toThrow();});
 it('escapes callback URLs and rejects unsafe bot names',()=>{expect(telegramWidgetPage('dental_bot','https://site.test/callback?state=a&x=b')).toContain('state=a&amp;x=b');expect(()=>telegramWidgetPage('" onload="bad','https://site.test')).toThrow();});
});
