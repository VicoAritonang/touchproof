import { neon, neonConfig, type NeonQueryFunction } from '@neondatabase/serverless';

// Each query is one web request. A dropped connection gets a second and a third chance before an answer is lost.
neonConfig.fetchFunction = async (url: string, init: RequestInit) => {
  for (let n = 0; ; n++) try { return await fetch(url, { ...init, signal: AbortSignal.timeout(5000) }); } catch (e) { if (n === 2) throw e; await new Promise((r) => setTimeout(r, 120 * (n + 1))); }
};

let sql: NeonQueryFunction<false, false> | undefined;
/** The database, or an error the caller turns into "offline". */
export function db(): NeonQueryFunction<false, false> {
  if (!process.env.NEON_DB_URL) throw new Offline('NEON_DB_URL is not set');
  return (sql ??= neon(process.env.NEON_DB_URL));
}
export class Offline extends Error {}
export class NoBudget extends Error {}

/** The whole project, one browser and one network each have a limit, so a public demo cannot run up a bill. */
const limit = (name: string, usual: number) => Number(process.env[name] ?? usual);
export interface Who { visitor: string; network: string }

export async function room(who: Who): Promise<void> {
  const [r] = await db()`select
    coalesce(sum(usd), 0)::float8 as total,
    coalesce(sum(usd) filter (where visitor = ${who.visitor} and created_at > now() - interval '1 day'), 0)::float8 as mine,
    coalesce(sum(usd) filter (where network = ${who.network} and created_at > now() - interval '1 day'), 0)::float8 as near
    from guide.spend`;
  if (r.total >= limit('GUIDE_BUDGET_USD', 0.45)) throw new NoBudget('The guide has used up its budget.');
  if (r.mine >= limit('GUIDE_VISITOR_USD', 0.04) || r.near >= limit('GUIDE_NETWORK_USD', 0.12)) throw new NoBudget('You have used all of today\'s questions to the guide.');
}

export async function known(visitor: string): Promise<void> {
  await db()`insert into guide.visitors (id) values (${visitor}) on conflict (id) do update set seen_at = now()`;
}
