import type { ConnectionOptions } from 'mysql2/promise';
export function databaseOptions(env?:Record<string,string|undefined>):ConnectionOptions;
export function databaseFailureHint(error:unknown):string;
