import { neon } from '@neondatabase/serverless';
process.loadEnvFile('.env');
const sql = neon(process.env.NEON_DB_URL!);
console.log(await sql`select purpose, count(*)::int n, sum(tokens_in)::int tin, sum(tokens_cached)::int cached, sum(tokens_out)::int tout, round(sum(usd)::numeric, 5) usd from guide.spend group by 1 order by 6 desc`);
console.log(await sql`select round(sum(usd)::numeric, 4) total from guide.spend`);
