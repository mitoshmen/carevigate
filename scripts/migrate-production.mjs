import { databaseOptions, databaseFailureHint } from '../shared/database-options.mjs';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
if (process.env.DATABASE_URL) {
 let connection;
 try {
  connection=await mysql.createConnection(databaseOptions(process.env));
  await migrate(drizzle(connection),{migrationsFolder:'./drizzle'});
  console.log('Account database migrations completed.');
 } catch (error) {
  console.error(databaseFailureHint(error));
  process.exitCode=1;
 } finally { await connection?.end(); }
} else console.log('DATABASE_URL not set: website can open, account sign-in remains disabled.');
