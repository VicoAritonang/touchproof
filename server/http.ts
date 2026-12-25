import { createHash, randomUUID } from 'node:crypto';
import type { AgentEvent } from '../shared/protocol.js';
import { NoBudget, Offline, type Who } from './db.js';

const COOKIE = 'touchproof';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (x: unknown): x is string => typeof x === 'string' && UUID.test(x);

/** One browser is one visitor, known by a random cookie. The network address is only kept as a hash that changes every day. */
export function visitorOf(req: Request): { who: Who; cookie: string } {
  const had = /(?:^|;\s*)touchproof=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1], visitor = isId(had) ? had : randomUUID();
  const ip = (req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
  const network = createHash('sha256').update(`${ip}|${new Date().toISOString().slice(0, 10)}|${process.env.NEON_DB_URL ?? ''}`).digest('hex').slice(0, 20);
  const secure = (req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol).startsWith('https') ? '; Secure' : '';
  return { who: { visitor, network }, cookie: `${COOKIE}=${visitor}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict${secure}` };
}

/** Only our own page may spend our budget. */
export function ours(req: Request): boolean {
  const from = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try { return !!from && !!host && new URL(from).host === host; } catch { return false; }
}

export async function bodyOf<T>(req: Request, max = 60_000): Promise<T | null> {
  const t = await req.text();
  if (t.length > max) return null;
  try { return JSON.parse(t) as T; } catch { return null; }
}

export function problem(e: unknown): Extract<AgentEvent, { t: 'error' }> {
  if (e instanceof NoBudget) return { t: 'error', code: 'budget', message: e.message };
  if (e instanceof Offline) return { t: 'error', code: 'offline', message: 'The guide is not connected here.' };
  console.error(e);
  return { t: 'error', code: 'busy', message: 'The guide could not answer just now. Try again in a moment.' };
}

export const json = (value: unknown, cookie?: string, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });
export const refuse = (message: string, status = 400) => json({ error: { t: 'error', code: 'input', message } }, undefined, status);

/** A plain JSON endpoint with the same guards everywhere. */
export async function guarded<T>(req: Request, run: (who: Who, body: T) => Promise<unknown>): Promise<Response> {
  if (!ours(req)) return refuse('Requests must come from the app.', 403);
  const body = await bodyOf<T>(req);
  if (!body) return refuse('The request is empty or too long.');
  const { who, cookie } = visitorOf(req);
  try { return json(await run(who, body), cookie); } catch (e) { const p = problem(e); return json({ error: p }, cookie, p.code === 'budget' ? 429 : 503); }
}
