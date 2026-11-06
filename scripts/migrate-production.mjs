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
  process.exitCode=1;
 } finally { await connection?.end(); }
} else console.log('DATABASE_URL not set: website can open, account sign-in remains disabled.');
