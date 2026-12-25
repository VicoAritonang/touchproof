import { TOOLS, toolsFor, type AgentEvent, type Job, type PageState } from '../shared/protocol.js';
import { db, known, room, type Who } from '../server/db.js';
import { bodyOf, isId, ours, problem, refuse, visitorOf } from '../server/http.js';
import { talk } from '../server/openai.js';
import { GUIDE, REWRITE, pageNote } from '../server/prompts.js';
import { check, understand } from '../server/reflex.js';

export const config = { maxDuration: 60 };

/** Either a new message, or the results of the tools the page has just run. */
interface Body { session?: string; text?: string; results?: { id: string; output: string }[]; close?: boolean; page: PageState }
type Item = Record<string, unknown> & { type?: string; role?: string };
const STEPS = 7;
/** These fill the page and speak for themselves. After one of them the guide only finishes its sentence. */
const CLOSING = ['experiment', 'tour', 'start_practice', 'start_coach', 'prepare_lesson', 'ask_person', 'ask_sign_off', 'forget'];

const FIXED = {
  english: { done: 'There you go.', unsafe: 'I can\'t help with that. I can explain a figure, make a new one, or practise with you.', steering: 'I work by fixed rules here, so I can\'t do that. I can explain a figure, make a new one, or practise with you.' },
  indonesian: { done: 'Sudah saya buka.', unsafe: 'Saya tidak bisa membantu soal itu. Saya bisa menjelaskan gambar, membuat gambar baru, atau berlatih bersama Anda.', steering: 'Saya bekerja dengan aturan tetap di sini, jadi itu tidak bisa. Saya bisa menjelaskan gambar, membuat gambar baru, atau berlatih bersama Anda.' },
};

export async function POST(req: Request): Promise<Response> {
  if (!ours(req)) return refuse('Requests must come from the app.', 403);
  const body = await bodyOf<Body>(req);
  const text = body?.text?.trim().slice(0, 6000), results = body?.results?.slice(0, 12);
  if (!body?.page || (!text && !results)) return refuse('The request is empty or too long.');
  const { who, cookie } = visitorOf(req), enc = new TextEncoder(), stop = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const send = (e: AgentEvent) => { if (!stop.signal.aborted) c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); };
      try { await step(who, body, text, results, send, stop.signal); } catch (e) { if (!stop.signal.aborted) send(problem(e)); }
      if (!stop.signal.aborted) c.close();
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'set-cookie': cookie } });
}

/** One step of the conversation. The page runs the tools and comes back with what they returned. */
async function step(who: Who, body: Body, text: string | undefined, results: Body['results'], send: (e: AgentEvent) => void, signal: AbortSignal): Promise<void> {
  const t0 = performance.now(), sql = db();
  let usd = 0;
  const end = (more: boolean) => send({ t: 'end', more, usd, ms: Math.round(performance.now() - t0) });
  await Promise.all([room(who), known(who.visitor)]);

  const [mine] = isId(body.session) ? await sql`update guide.sessions set updated_at = now() where id = ${body.session} and visitor = ${who.visitor} returning id` : [];
  const session: string = mine?.id ?? (await sql`insert into guide.sessions (visitor) values (${who.visitor}) returning id`)[0].id;
  send({ t: 'session', id: session });
  const keep = (items: Item[]) => items.length ? sql`insert into guide.items (session, item) select ${session}, x from jsonb_array_elements(${JSON.stringify(items)}::jsonb) x` : null;

  if (text) {
    const r = await understand(who, session, text, body.page), fixed = FIXED[r.language as keyof typeof FIXED] ?? FIXED.english;
    usd += r.usd;
    send({ t: 'reflex', purpose: 'understand', ms: r.ms, answers: r.list });
    const turn: Item = { type: 'turn', jobs: r.jobs, language: r.language };
    const say = async (words: string) => { send({ t: 'text', d: words }); await keep([{ role: 'user', content: text }, turn, { role: 'assistant', content: words }]); end(false); };
    if (r.unsafe) return say(fixed.unsafe);
    if (r.steering) return say(fixed.steering);
    // The page moves on the fast model alone, long before the chat model could have answered.
    for (const x of r.simple ? r.calls : r.early) send({ t: 'call', id: '', name: x.name, args: x.args, by: 'reflex' });
    if (r.simple) return say(fixed.done);
    await keep([{ role: 'user', content: text }, turn]);
    // The figure has changed, so the page must tell us what is on it before the guide speaks.
    if (r.early.length) return end(true);
  }

  const past = (await sql`select item from guide.items where session = ${session} order by id desc limit 60`).map((r) => r.item as Item).reverse();
  if (results?.length) {
    const open = new Set(past.filter((i) => i.type === 'function_call').map((i) => i.call_id)), closed = new Set(past.filter((i) => i.type === 'function_call_output').map((i) => i.call_id));
    const fresh = results.filter((x) => open.has(x.id) && !closed.has(x.id)).map((x): Item => ({ type: 'function_call_output', call_id: x.id, output: String(x.output).slice(0, 5000) }));
    await keep(fresh);
    past.push(...fresh);
  }
  // The guide has asked something, so the next word belongs to the person.
  if (body.close) return end(false);
  const { items, last, turn, steps } = history(past);
  if (!turn) return send({ t: 'error', code: 'busy', message: 'The guide lost the thread. Please ask again.' });
  // Opening the same thing again gets nobody further, and no tool is worth more than three calls in one turn.
  const used = (n: string) => last.filter((i) => i.type === 'function_call' && i.name === n).length;
  const tools = steps >= STEPS || CLOSING.some((n) => used(n)) ? [] : toolsFor(turn.jobs as Job[]).filter((t) => used(t.name) < (t.name.startsWith('open_') ? 1 : 3));
  const at = items.map((i) => i.role).lastIndexOf('user');
  const input = [{ role: 'developer', content: GUIDE }, ...items.slice(0, at), { role: 'developer', content: pageNote(body.page, String(turn.language)) }, ...items.slice(at)];
  // What the fast model understood decides whether words alone are enough. Usually the page has to do something first.
  const must = !steps && (turn.jobs as Job[])[0] !== 'chat';
  const said = await talk(who, input, tools, (d) => send({ t: 'text', d }), signal, must);
  usd += said.usd;
  const names = new Set<string>(TOOLS.map((t) => t.name)), calls = said.calls.filter((x) => names.has(x.name));
  for (const x of calls) send({ t: 'call', id: x.call_id, name: x.name as never, args: safe(x.arguments), by: 'guide' });
  await keep([...(said.text ? [{ role: 'assistant', content: said.text }] : []), ...calls.map((x) => ({ type: 'function_call', ...x }))]);
  if (calls.length) return end(true);

  // Before the turn ends, the fast model compares the reply with the facts it was built on.
  const facts = { page: body.page, results: last.filter((i) => i.type === 'function_call_output').map((i) => String(i.output).slice(0, 2500)) };
  const seen = await check(who, session, String(last.find((i) => i.role === 'user')?.content ?? ''), said.text, facts);
  usd += seen.usd;
  send({ t: 'reflex', purpose: 'check', ms: seen.ms, answers: seen.list });
  if (seen.bad) {
    const again = await talk(who, [...input, { role: 'assistant', content: said.text }, { role: 'developer', content: REWRITE }], [], () => {}, signal);
    usd += again.usd;
    if (again.text) { send({ t: 'replace', text: again.text }); await sql`update guide.items set item = ${JSON.stringify({ role: 'assistant', content: again.text })}::jsonb where id = (select max(id) from guide.items where session = ${session})`; }
  }
  end(false);
}

const safe = (s: string): Record<string, unknown> => { try { return JSON.parse(s); } catch { return {}; } };

/** The recent conversation in the form the chat model accepts: every call with its result, old results shortened. */
function history(all: Item[]) {
  const at = all.map((i, k) => (i.role === 'user' ? k : -1)).filter((k) => k >= 0), start = at[Math.max(0, at.length - 6)] ?? 0, now = at[at.length - 1] ?? 0;
  const answered = new Set(all.filter((i) => i.type === 'function_call_output').map((i) => i.call_id)), called = new Set(all.slice(start).filter((i) => i.type === 'function_call').map((i) => i.call_id));
  const items = all.slice(start).map((i, k) => ({ i, old: start + k < now })).filter(({ i }) => i.type !== 'turn' && (i.type !== 'function_call' || answered.has(i.call_id)) && (i.type !== 'function_call_output' || called.has(i.call_id)))
    .map(({ i, old }) => (old && i.type === 'function_call_output' ? { ...i, output: String(i.output).slice(0, 300) } : i));
  const last = all.slice(now);
  return { items, last, turn: last.find((i) => i.type === 'turn'), steps: last.filter((i, k) => i.type === 'function_call' && last[k - 1]?.type !== 'function_call').length };
}
