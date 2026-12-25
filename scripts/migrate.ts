import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

/** Creates the guide's tables. Safe to run again. */
try { process.loadEnvFile('.env'); } catch { /* the variables may already be set */ }
const url = process.env.NEON_DB_URL;
if (!url) throw new Error('NEON_DB_URL is not set.');
const sql = neon(url);
const text = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').replace(/^--.*$/gm, '');
for (const s of text.split(';').map((x) => x.trim()).filter(Boolean)) await sql.query(s);
const rows = await sql`select table_name from information_schema.tables where table_schema = 'guide' order by 1`;
console.log('guide:', rows.map((r) => r.table_name).join(', '));
