import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';

/** One TLS policy for both migrations and account queries. Never logs credentials. */
export function databaseOptions(env=process.env) {
 let url;
 try { url=new URL(env.DATABASE_URL||''); } catch { throw new Error('DATABASE_URL must be a MySQL connection URI.'); }
 if(url.protocol!=='mysql:'||!url.hostname)throw new Error('DATABASE_URL must be a MySQL connection URI.');
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 const modes=[...url.searchParams.getAll('ssl-mode'),...url.searchParams.getAll('sslmode')].map(s=>s.toUpperCase());
 if(modes.length>1)throw new Error('Use only one ssl-mode parameter.');
 const mode=modes[0];
 if(mode&&!['REQUIRED','VERIFY_CA','VERIFY_IDENTITY','DISABLED'].includes(mode))throw new Error('Unsupported database SSL mode. Use REQUIRED or VERIFY_IDENTITY.');
 if(!local&&mode==='DISABLED')throw new Error('TLS cannot be disabled for a remote database.');
 // Do not let a URL-provided SSL object override server-owned verification rules.
 for(const key of [...url.searchParams.keys()])if(/^(ssl|tls)/i.test(key)){
  if(!['ssl-mode','sslmode'].includes(key))throw new Error('Configure database TLS using DATABASE_CA_CERT, not URL SSL options.');
  url.searchParams.delete(key);
 }
 let ca=(env.DATABASE_CA_CERT||'').replace(/\\n/g,'\n').trim();
 if(env.DATABASE_CA_CERT_PATH){if(ca)throw new Error('Use DATABASE_CA_CERT or DATABASE_CA_CERT_PATH, not both.');try{ca=readFileSync(env.DATABASE_CA_CERT_PATH,'utf8').trim();}catch{throw new Error('Cannot read database CA certificate file.');}}
 if(ca){const certs=ca.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);if(!certs?.length||ca.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim())throw new Error('Database CA must contain PEM certificates.');try{certs.forEach(c=>new X509Certificate(c));}catch{throw new Error('Invalid database CA certificate.');}}
 const tls=ca||(!local||Boolean(mode&&mode!=='DISABLED'));
 if(mode==='DISABLED'&&ca)throw new Error('Cannot supply a CA certificate while disabling TLS.');
 return {uri:url.toString(),connectTimeout:15000,...(tls?{ssl:{rejectUnauthorized:true,verifyIdentity:true,minVersion:'TLSv1.2',...(ca?{ca}:{})}}:{})};
}
export function databaseFailureHint(error){
 const queue=[error],codes=[],seen=new Set();
 while(queue.length&&seen.size<12){const current=queue.shift();if(!current||typeof current!=='object'||seen.has(current))continue;seen.add(current);if(typeof current.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(current.code))codes.push(current.code);if(current.cause)queue.push(current.cause);if(Array.isArray(current.errors))queue.push(...current.errors.slice(0,10));}
 const unique=[...new Set(codes)],prefix='[database:'+ (unique.join(',')||'UNKNOWN') +'] ';
 if(unique.some(code=>['HANDSHAKE_SSL_ERROR','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED'].includes(code)))return prefix+'Database TLS verification failed. Check the hostname and set DATABASE_CA_CERT to the provider CA certificate if required.';
 if(unique.includes('ER_ACCESS_DENIED_ERROR'))return prefix+'Database rejected credentials. Copy the Service URI with the actual password, not CLICK_TO:REVEAL_PASSWORD or <redacted>.';
 if(unique.includes('ER_BAD_DB_ERROR'))return prefix+'Database name not found. Check the database path in DATABASE_URL.';
 if(unique.some(code=>['ETIMEDOUT','ESOCKETTIMEDOUT','PROTOCOL_SEQUENCE_TIMEOUT','CONNECT_TIMEOUT'].includes(code)))return prefix+'Database connection timed out. Check Aiven service is Running, host/port, and allowed inbound IP addresses for Render outbound traffic.';
 if(unique.some(code=>['ENOTFOUND','EAI_AGAIN'].includes(code)))return prefix+'Database hostname could not be resolved. Copy the complete Aiven Service URI and check the host spelling.';
 if(unique.includes('ECONNREFUSED'))return prefix+'Database port refused connection. Check Aiven service status and the Service URI port.';
 if(unique.includes('ECONNRESET'))return prefix+'Database connection was reset. Check provider network access and TLS requirements.';
 return prefix+'Cannot connect or migrate account database. Check DATABASE_URL, provider network access and TLS certificate settings.';
}
