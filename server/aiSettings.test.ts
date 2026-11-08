import {describe,it,expect,vi,afterEach} from 'vitest';
import {encryptSetting,decryptSetting} from './aiSettings';
afterEach(()=>vi.unstubAllEnvs());
describe('AI key encryption',()=>{
 it('round trips without storing plaintext and uses a fresh nonce',()=>{vi.stubEnv('APP_SETTINGS_KEY',Buffer.alloc(32,5).toString('base64'));const key='AIza-test-private-key',a=encryptSetting(key),b=encryptSetting(key);expect(a).not.toContain(key);expect(a).not.toEqual(b);expect(decryptSetting(a)).toBe(key);});
 it('rejects wrong keys, altered ciphertext and missing master key',()=>{vi.stubEnv('APP_SETTINGS_KEY',Buffer.alloc(32,6).toString('base64'));const value=encryptSetting('secret');const parts=value.split('.');const bytes=Buffer.from(parts[2],'base64');bytes[0]^=1;parts[2]=bytes.toString('base64');expect(()=>decryptSetting(parts.join('.'))).toThrow();vi.stubEnv('APP_SETTINGS_KEY',Buffer.alloc(32,7).toString('base64'));expect(()=>decryptSetting(value)).toThrow();vi.stubEnv('APP_SETTINGS_KEY','');expect(()=>encryptSetting('secret')).toThrow();});
});
