import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';

class DatabaseConfigurationError extends Error {
 constructor(message){super(message);this.code='CONFIG_INVALID';}
}

/** One TLS policy for both migrations and account queries. Never logs credentials. */
export function databaseOptions(env=process.env) {
 const raw=(env.DATABASE_URL||'').trim();
 if(/CLICK_TO:?REVEAL_PASSWORD|<redacted>|<password>|YOUR_PASSWORD/i.test(raw))throw new DatabaseConfigurationError('Copy the complete Aiven Service URI with the real password; placeholders cannot connect.');
 if(!raw.startsWith('mysql://'))throw new DatabaseConfigurationError('DATABASE_URL must start with mysql://. Paste Service URI, not the website address or mysql terminal command.');
 let url;
 try { url=new URL(raw); } catch { throw new DatabaseConfigurationError('DATABASE_URL must be a MySQL connection URI.'); }
 if(url.protocol!=='mysql:'||!url.hostname)throw new DatabaseConfigurationError('DATABASE_URL must be a MySQL connection URI.');
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 const modes=[...url.searchParams.getAll('ssl-mode'),...url.searchParams.getAll('sslmode')].map(s=>s.toUpperCase());
 if(modes.length>1)throw new DatabaseConfigurationError('Use only one ssl-mode parameter.');
 const mode=modes[0];
 if(mode&&!['REQUIRED','VERIFY_CA','VERIFY_IDENTITY','DISABLED'].includes(mode))throw new DatabaseConfigurationError('Unsupported database SSL mode. Use REQUIRED or VERIFY_IDENTITY.');
 if(!local&&mode==='DISABLED')throw new DatabaseConfigurationError('TLS cannot be disabled for a remote database.');
 // Do not let a URL-provided SSL object override server-owned verification rules.
 for(const key of [...url.searchParams.keys()])if(/^(ssl|tls)/i.test(key)){
  if(!['ssl-mode','sslmode'].includes(key))throw new DatabaseConfigurationError('Configure database TLS using DATABASE_CA_CERT, not URL SSL options.');
  url.searchParams.delete(key);
 }
 let ca=(env.DATABASE_CA_CERT||'').replace(/\\n/g,'\n').trim();
 if(env.DATABASE_CA_CERT_PATH){if(ca)throw new DatabaseConfigurationError('Use DATABASE_CA_CERT or DATABASE_CA_CERT_PATH, not both.');try{ca=readFileSync(env.DATABASE_CA_CERT_PATH,'utf8').trim();}catch{throw new DatabaseConfigurationError('Cannot read database CA certificate file.');}}
 if(ca){const certs=ca.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);if(!certs?.length||ca.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim())throw new DatabaseConfigurationError('Database CA must contain PEM certificates.');try{certs.forEach(c=>new X509Certificate(c));}catch{throw new DatabaseConfigurationError('Invalid database CA certificate.');}}
 const tls=ca||(!local||Boolean(mode&&mode!=='DISABLED'));
 if(mode==='DISABLED'&&ca)throw new DatabaseConfigurationError('Cannot supply a CA certificate while disabling TLS.');
 return {uri:url.toString(),connectTimeout:15000,...(tls?{ssl:{rejectUnauthorized:true,verifyIdentity:true,minVersion:'TLSv1.2',...(ca?{ca}:{})}}:{})};
}
export function databaseFailureHint(error){
 const queue=[error],codes=[],seen=new Set();let configMessage=null;let invalidEncoding=false;
 while(queue.length&&seen.size<12){const current=queue.shift();if(!current||typeof current!=='object'||seen.has(current))continue;seen.add(current);if(current instanceof DatabaseConfigurationError)configMessage=current.message;if(current instanceof URIError)invalidEncoding=true;if(typeof current.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(current.code))codes.push(current.code);if(current.cause)queue.push(current.cause);if(Array.isArray(current.errors))queue.push(...current.errors.slice(0,10));}
 const unique=[...new Set(codes)],prefix='[database:'+ (unique.join(',')||'UNKNOWN') +'] ';
 if(configMessage)return prefix+configMessage;
 if(invalidEncoding)return '[database:CONFIG_INVALID] Password contains invalid URL escaping. Copy the provider Service URI or URL-encode the password. Do not paste a terminal command.';
 if(unique.some(code=>['HANDSHAKE_SSL_ERROR','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED'].includes(code)))return prefix+'Database TLS verification failed. Check the hostname and set DATABASE_CA_CERT to the provider CA certificate if required.';
 if(unique.includes('ER_ACCESS_DENIED_ERROR'))return prefix+'Database rejected credentials. Copy the Service URI with the actual password, not CLICK_TO:REVEAL_PASSWORD or <redacted>.';
 if(unique.includes('ER_BAD_DB_ERROR'))return prefix+'Database name not found. Check the database path in DATABASE_URL.';
 if(unique.some(code=>['ETIMEDOUT','ESOCKETTIMEDOUT','PROTOCOL_SEQUENCE_TIMEOUT','CONNECT_TIMEOUT'].includes(code)))return prefix+'Database connection timed out. Check Aiven service is Running, host/port, and allowed inbound IP addresses for Render outbound traffic.';
 if(unique.some(code=>['ENOTFOUND','EAI_AGAIN'].includes(code)))return prefix+'Database hostname could not be resolved. Copy the complete Aiven Service URI and check the host spelling.';
 if(unique.includes('ECONNREFUSED'))return prefix+'Database port refused connection. Check Aiven service status and the Service URI port.';
 if(unique.includes('ECONNRESET'))return prefix+'Database connection was reset. Check provider network access and TLS requirements.';
 return prefix+'Cannot connect or migrate account database. Check DATABASE_URL, provider network access and TLS certificate settings.';
}
