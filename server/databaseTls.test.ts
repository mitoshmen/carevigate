import {describe,it,expect} from 'vitest';
import {rootCertificates} from 'node:tls';
import {databaseOptions,databaseFailureHint} from '../shared/database-options.mjs';
describe('MySQL TLS policy shared by app and migrations',()=>{
 it('accepts an Aiven URI and translates ssl-mode into verified TLS',()=>{const o=databaseOptions({DATABASE_URL:'mysql://user:p%40ss@mysql.example.aivencloud.com:12204/defaultdb?ssl-mode=REQUIRED'});expect(o.ssl).toMatchObject({rejectUnauthorized:true,verifyIdentity:true,minVersion:'TLSv1.2'});expect(o.uri).not.toContain('ssl-mode');expect(new URL(o.uri!).password).toBe('p%40ss');});
 it('verifies remote databases even without an ssl-mode parameter',()=>{expect(databaseOptions({DATABASE_URL:'mysql://u:p@db.example/db'}).ssl).toMatchObject({rejectUnauthorized:true,verifyIdentity:true});});
 it('preserves local development while allowing explicitly verified local TLS',()=>{expect(databaseOptions({DATABASE_URL:'mysql://u:p@127.0.0.1:13306/db'}).ssl).toBeUndefined();expect(databaseOptions({DATABASE_URL:'mysql://u:p@localhost/db?ssl-mode=VERIFY_IDENTITY'}).ssl).toMatchObject({verifyIdentity:true});});
 it('accepts PEM CA bundles and literal newline escapes',()=>{const ca=rootCertificates[0];expect(databaseOptions({DATABASE_URL:'mysql://u:p@db.example/db',DATABASE_CA_CERT:ca.replaceAll('\n','\\n')}).ssl).toMatchObject({ca:ca.trim(),rejectUnauthorized:true});});
 it('rejects insecure remote settings, URL SSL overrides and malformed certificates',()=>{for(const tail of ['?ssl-mode=DISABLED','?ssl={"rejectUnauthorized":false}','?ssl-mode=PREFERRED','?ssl-mode=REQUIRED&sslmode=DISABLED'])expect(()=>databaseOptions({DATABASE_URL:'mysql://u:p@db.example/db'+tail})).toThrow();expect(()=>databaseOptions({DATABASE_URL:'mysql://u:p@db.example/db',DATABASE_CA_CERT:'not a certificate'})).toThrow();});
 it('does not expose passwords or full provider errors in startup messages',()=>{expect(databaseFailureHint({code:'ER_ACCESS_DENIED_ERROR',message:'password=private'})).not.toContain('private');expect(databaseFailureHint({code:'HANDSHAKE_SSL_ERROR'})).toContain('DATABASE_CA_CERT');});
});
