import type { Decided } from '../shared/protocol.js';
import { Offline, db, type Who } from './db.js';

/** Two models: one that talks, one that only decides. Both names can be changed without touching the code. */
export const CHAT = process.env.GUIDE_CHAT_MODEL ?? 'gpt-4o-mini', DECIDE = process.env.GUIDE_DECISION_MODEL ?? 'gpt-6-luna';
/** Dollars per million tokens: input, cached input, output. Decisions are billed for input only. */
const PRICE: Record<string, [number, number, number]> = { 'gpt-4o-mini': [0.15, 0.075, 0.6], 'gpt-6-luna': [0.1, 0.01, 0.5] };

const call = async (path: string, body: unknown, signal?: AbortSignal): Promise<Response> => {
  if (!process.env.OPENAI_API_KEY) throw new Offline('OPENAI_API_KEY is not set');
  // Only a connection that never opened is tried again. An answer, good or bad, is paid for once.
  for (let n = 0; ; n++) try { return await fetch(`https://api.openai.com/v1/${path}`, { method: 'POST', signal, headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { if (n === 2 || signal?.aborted) throw e; }
};
const failed = async (r: Response) => { const t = await r.text(); console.error('OpenAI', r.status, t.slice(0, 400)); return new Error(`The model did not answer (${r.status}).`); };

interface Usage { input_tokens: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } }
async function book(who: Who, model: string, purpose: string, u: Usage | undefined): Promise<number> {
  if (!u) return 0;
  const [i, c, o] = PRICE[model] ?? PRICE['gpt-4o-mini'], cached = u.input_tokens_details?.cached_tokens ?? 0, out = purpose.startsWith('decide') ? 0 : u.output_tokens ?? 0;
  const usd = ((u.input_tokens - cached) * i + cached * c + out * o) / 1e6;
  await db()`insert into guide.spend (visitor, network, model, purpose, tokens_in, tokens_cached, tokens_out, usd) values (${who.visitor}, ${who.network}, ${model}, ${purpose}, ${u.input_tokens}, ${cached}, ${out}, ${usd})`;
  return usd;
}

export type Question =
  | { type: 'predicate'; name: string; instructions: string }
  | { type: 'choice'; name: string; instructions: string; choices: { value: string; description?: string }[] };
export interface Answers { of: (name: string) => Decided; list: Decided[]; ms: number; usd: number }

/** The fast model. Many questions about one input, answered together as probabilities. */
export async function decide(who: Who, purpose: string, input: unknown[] | string, questions: Question[], session?: string): Promise<Answers> {
  const t = performance.now();
  // A fast answer that takes long is a lost one, so ask again instead of waiting.
  const ask = (ms: number) => call('decisions', { model: DECIDE, input, questions }, AbortSignal.timeout(ms));
  const r = await ask(5000).catch(() => ask(12000));
  if (!r.ok) throw await failed(r);
  const j = await r.json() as { answers: { type: string; name: string; probability?: number; choice?: string; probabilities?: { value: string; probability: number }[] }[]; usage: Usage };
  const ms = Math.round(performance.now() - t);
  // A refusal counts as "no idea": probability 0, so nothing is done because of it.
  const list = j.answers.map((a): Decided => a.type === 'predicate' ? { name: a.name, value: a.probability! >= 0.5 ? 'yes' : 'no', p: a.probability! }
    : a.type === 'choice' ? { name: a.name, value: a.choice!, p: a.probabilities!.find((x) => x.value === a.choice)?.probability ?? 0 } : { name: a.name, value: 'refused', p: 0 });
  const second = new Map(j.answers.filter((a) => a.type === 'choice').map((a) => [a.name, [...a.probabilities!].sort((x, y) => y.probability - x.probability)[1]?.value]));
  const [usd] = await Promise.all([book(who, DECIDE, `decide:${purpose}`, j.usage), db()`insert into guide.decisions (session, visitor, purpose, answers, ms) values (${session ?? null}, ${who.visitor}, ${purpose}, ${JSON.stringify(list)}, ${ms})`]);
  return { of: (n) => list.find((x) => x.name === n) ?? { name: n, value: '', p: 0 }, list: list.map((x) => second.has(x.name) ? { ...x, next: second.get(x.name) } : x), ms, usd };
}

/** One object in a fixed shape from the chat model. */
export async function draft<T>(who: Who, purpose: string, system: string, user: string, schema: object, max: number): Promise<{ value: T; usd: number }> {
  const r = await call('responses', { model: CHAT, store: false, temperature: 0.2, max_output_tokens: max, input: [{ role: 'developer', content: system }, { role: 'user', content: user }], text: { format: { type: 'json_schema', name: 'answer', strict: true, schema } } }, AbortSignal.timeout(50000));
  if (!r.ok) throw await failed(r);
  const j = await r.json() as { output: { type: string; content?: { type: string; text?: string }[] }[]; usage: Usage };
  const usd = await book(who, CHAT, purpose, j.usage), text = j.output.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text')?.text;
  if (!text) throw new Error('The model gave no answer.');
  return { value: JSON.parse(text) as T, usd };
}

export interface Said { text: string; calls: { call_id: string; name: string; arguments: string }[]; usd: number }
/** One streamed step of the chat model: words, tool calls, or both. */
export async function talk(who: Who, input: unknown[], tools: readonly { name: string; description: string; parameters: object }[], on: (delta: string) => void, signal?: AbortSignal, must = false): Promise<Said> {
  const r = await call('responses', {
    model: CHAT, store: false, stream: true, temperature: 0.3, max_output_tokens: 1400, input, prompt_cache_key: who.visitor,
    ...(tools.length ? { tools: tools.map(({ name, description, parameters }) => ({ type: 'function', name, description, parameters, strict: true })), parallel_tool_calls: true, tool_choice: must ? 'required' : 'auto' } : {}),
  }, signal);
  if (!r.ok || !r.body) throw await failed(r);
  const out: Said = { text: '', calls: [], usd: 0 };
  let usage: Usage | undefined, rest = '';
  const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await read.read();
    if (done) break;
    rest += value;
    const lines = rest.split('\n');
    rest = lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith('data: {')) continue;
      const e = JSON.parse(l.slice(6));
      if (e.type === 'response.output_text.delta') { out.text += e.delta; on(e.delta); }
      else if (e.type === 'response.output_item.done' && e.item.type === 'function_call') out.calls.push({ call_id: e.item.call_id, name: e.item.name, arguments: e.item.arguments });
      else if (e.type === 'response.completed' || e.type === 'response.incomplete') usage = e.response.usage;
      else if (e.type === 'response.failed' || e.type === 'error') throw new Error('The model stopped halfway.');
    }
  }
  out.usd = await book(who, CHAT, 'talk', usage);
  return out;
}
