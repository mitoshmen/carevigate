import { databaseOptions, databaseFailureHint } from '../shared/database-options.mjs';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
if (process.env.DATABASE_URL) {
 let connection;
 try {
  const options=databaseOptions(process.env);
  console.log('[database:CONFIG_OK] Connection URI and TLS options validated. Connecting...');
  connection=await mysql.createConnection(options);
  console.log('[database:CONNECTED] Connection established. Applying migrations...');
  await migrate(drizzle(connection),{migrationsFolder:'./drizzle'});
  console.log('Account database migrations completed.');
 } catch (error) {
  console.error(databaseFailureHint(error));
  // Which account was tried, so a wrong user or database name shows in the log. Never the password itself.
  try{const u=new URL((process.env.DATABASE_URL||'').trim());const pw=decodeURIComponent(u.password||'');console.error(`[database:TRIED] user="${decodeURIComponent(u.username)}" host="${u.hostname}" port=${u.port||3306} database="${u.pathname.replace(/^\//,'')}" passwordLength=${pw.length} passwordHasSpaces=${/\s/.test(pw)} passwordOnlyLettersDigits=${/^[A-Za-z0-9]*$/.test(pw)}`);}catch{console.error('[database:TRIED] DATABASE_URL could not be parsed');}
  // An unreachable database (powered off, DNS gone, network down) must not take the whole site down:
  // the pages still open and account features report that they are unavailable until it returns.
  const codes=[];const walk=(e,d=0)=>{if(!e||d>4)return;if(e.code)codes.push(e.code);(e.errors||[]).forEach(x=>walk(x,d+1));if(e.cause&&e.cause!==e)walk(e.cause,d+1);};walk(error);
  if(codes.some(c=>['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH'].includes(c)))console.warn('[database:UNREACHABLE] Starting the website without the database; migrations run on the next start.');
  else process.exitCode=1;
 } finally { await connection?.end(); }
} else console.log('DATABASE_URL not set: website can open, account sign-in remains disabled.');
