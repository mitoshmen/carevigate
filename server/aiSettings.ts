import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {eq} from 'drizzle-orm';
import {getDb} from './db';
import {appSecrets} from '../drizzle/schema';
function master(){const key=Buffer.from(process.env.APP_SETTINGS_KEY||'','base64');if(key.length!==32)throw Error('settings_encryption_not_configured');return key;}
export function encryptSetting(value:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',master(),iv);const body=Buffer.concat([c.update(value,'utf8'),c.final()]);return [iv,c.getAuthTag(),body].map(b=>b.toString('base64')).join('.');}
export function decryptSetting(value:string){const parts=value.split('.').map(p=>Buffer.from(p,'base64'));if(parts.length!==3||parts[0].length!==12||parts[1].length!==16)throw Error('invalid_encrypted_setting');const c=createDecipheriv('aes-256-gcm',master(),parts[0]);c.setAuthTag(parts[1]);return Buffer.concat([c.update(parts[2]),c.final()]).toString('utf8');}
export async function readAIKey(){const db=await getDb();if(db){const row=(await db.select().from(appSecrets).where(eq(appSecrets.key,'patient_ai')).limit(1))[0];if(row)return decryptSetting(row.encryptedValue);}return (process.env.GEMINI_API_KEY||'').trim();}
export async function saveAIKey(key:string){if(!/^AIza[A-Za-z0-9_-]{20,180}$/.test(key))throw Error('invalid_api_key');const encryptedValue=encryptSetting(key);const db=await getDb();if(!db)throw Error('database_unavailable');await db.insert(appSecrets).values({key:'patient_ai',encryptedValue}).onDuplicateKeyUpdate({set:{encryptedValue}});}
export async function aiConfigured(){return Boolean(await readAIKey());}
