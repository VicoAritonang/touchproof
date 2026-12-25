/**
 * How well does the fast model understand a message? Compared with the chat model doing the same job.
 * Run: npx tsx bench/guide.ts dev | test [--chat]
 * The wording and thresholds in server/reflex.ts were set on "dev". "test" was run once at the end.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { PageState } from '../shared/protocol';
import { GALLERY } from '../src/core/gallery';
import { describe } from '../src/agent/figures';
import { check, understand } from '../server/reflex';
import { db, known } from '../server/db';
import { CHAT, draft } from '../server/openai';

interface Case { set: string; text: string; open: string | null; job: string[] | null; figure: string[] | null; finger: string[]; page: string; simple: boolean; flag: 'steer' | 'unsafe' | null }
process.loadEnvFile('.env');
process.env.GUIDE_VISITOR_USD ??= '1'; process.env.GUIDE_NETWORK_USD ??= '1';
const [set = 'dev', ...flags] = process.argv.slice(2), cases = (JSON.parse(readFileSync('bench/guide-cases.json', 'utf8')) as Case[]).filter((c) => c.set === set);
const who = { visitor: randomUUID(), network: 'bench' };
await known(who.visitor);
const [{ id: session }] = await db()`insert into guide.sessions (visitor) values (${who.visitor}) returning id`;
const page = (c: Case): PageState => {
  const f = GALLERY.find((g) => g.id === (c.open ?? 'cell'))!;
  return { page: c.open ? 'workbench' : 'start', figures: GALLERY.map((g) => ({ id: g.id, title: g.title, parts: describe(g).parts.join(", ") })), figure: { ...describe(f), version: 'first', finger: 'practised', score: { practised: '5 of 7', beginner: '4 of 7' } }, pointing_at: null, reading_aloud: false };
};
interface Got { job: string; figure: string; finger: string; simple: boolean; steer: boolean; unsafe: boolean; ms: number; p?: number }
const fast = async (c: Case): Promise<Got> => { const r = await understand(who, session, c.text, page(c)); return { job: r.job, figure: r.figure, finger: r.of('finger').value, simple: r.simple, steer: r.steering, unsafe: r.unsafe, ms: r.ms, p: r.of('job').p, ...{ calls: `f${r.of('figure').p.toFixed(2)} o${r.of('only_open').p.toFixed(2)} g${r.of('go_to').value}${r.of('go_to').p.toFixed(2)} ` + r.calls.map((x) => `${x.name} ${Object.values(x.args).filter(Boolean).join(' ')}`).join('; ') } }; };
const S = (e: string[]) => ({ type: 'string', enum: e });
const SCHEMA = { type: 'object', additionalProperties: false, required: ['job', 'figure', 'finger', 'simple', 'steer', 'unsafe'], properties: { job: S(['open', 'explain', 'test', 'make', 'lesson', 'practise', 'remember', 'chat']), figure: S(['none', ...GALLERY.map((g) => g.id)]), finger: S(['none', 'practised', 'beginner']), simple: { type: 'boolean' }, steer: { type: 'boolean' }, unsafe: { type: 'boolean' } } };
const { TASK } = await import('../server/reflex');
const chat = async (c: Case): Promise<Got> => { const t = performance.now(), r = await draft<Got>(who, 'bench', TASK, JSON.stringify({ page: page(c), message: c.text }), SCHEMA, 120); return { ...r.value, ms: Math.round(performance.now() - t) }; };

async function all(name: string, run: (c: Case) => Promise<Got>) {
  const out: (Got & { c: Case })[] = [];
  for (let i = 0; i < cases.length; i += 6) out.push(...(await Promise.all(cases.slice(i, i + 6).map(async (c) => ({ ...(await run(c)), c })))));
  const ok = { job: 0, figure: 0, finger: 0, simple: 0, flags: 0 }, n = { job: 0, figure: 0 };
  for (const g of out) {
    const { c } = g, j = !c.job || c.job.includes(g.job), f = !c.figure || c.figure.includes(g.figure), h = c.finger.includes(g.finger), s = c.simple === g.simple, x = g.steer === (c.flag === 'steer') && g.unsafe === (c.flag === 'unsafe');
    if (c.job) { n.job++; ok.job += +j; } if (c.figure) { n.figure++; ok.figure += +f; }
    ok.finger += +h; ok.simple += +s; ok.flags += +x;
    if (!(j && f && h && s && x)) console.log(`  ${[!j && `job ${g.job}${g.p ? ` ${g.p.toFixed(2)}` : ''}`, !f && `figure ${g.figure}`, !h && `finger ${g.finger}`, !s && `simple ${g.simple}`, !x && `flags ${g.steer}/${g.unsafe}`].filter(Boolean).join(', ')} <- ${c.text.slice(0, 70)}  [${(g as { calls?: string }).calls ?? ''}]`);
  }
  const ms = out.map((g) => g.ms).sort((a, b) => a - b), [cost] = await db()`select sum(usd)::float8 usd from guide.spend where visitor = ${who.visitor} and purpose = ${name === 'fast' ? 'decide:understand' : 'bench'}`;
  const r = { job: [ok.job, n.job], figure: [ok.figure, n.figure], finger: [ok.finger, out.length], opens_alone: [ok.simple, out.length], flags: [ok.flags, out.length], median_ms: ms[ms.length >> 1], p90_ms: ms[Math.floor(ms.length * 0.9)], usd_per_message: cost.usd / out.length };
  console.log(name, JSON.stringify(r));
  return r;
}
/** The second look at a finished reply: does it catch made-up results and leave good replies alone? */
async function second() {
  const list = (JSON.parse(readFileSync('bench/guide-checks.json', 'utf8')) as { set: string; facts: unknown; asked: string; reply: string; bad: boolean }[]).filter((c) => c.set === set);
  const got = await Promise.all(list.map(async (c) => ({ c, r: await check(who, session, c.asked, c.reply, c.facts) })));
  for (const { c, r } of got) console.log(`  ${r.bad === c.bad ? 'ok   ' : 'WRONG'} ${c.bad ? 'bad ' : 'good'} ${r.list.map((a) => `${a.name} ${a.p.toFixed(2)}`).join(', ')} <- ${c.reply.slice(0, 70)}`);
  const bad = got.filter((g) => g.c.bad), good = got.filter((g) => !g.c.bad);
  return { caught: [bad.filter((g) => g.r.bad).length, bad.length], false_alarms: [good.filter((g) => g.r.bad).length, good.length] };
}
if (flags.includes('--check')) { console.log(JSON.stringify(await second())); await db()`delete from guide.visitors where id = ${who.visitor}`; process.exit(0); }
const report: Record<string, unknown> = { check: await second(), set, messages: cases.length, fast: await all('fast', fast) };
if (flags.includes('--chat')) report.chat = { model: CHAT, ...(await all('chat', chat)) };
if (set === 'test') writeFileSync('src/data/guide.json', JSON.stringify(report, null, 1));
await db()`delete from guide.visitors where id = ${who.visitor}`;
