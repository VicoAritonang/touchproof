import type { AgentEvent, Decided, Learner, ToolName } from '../../shared/protocol';
import type { Figure } from '../core/figure';
import { Store, putOnShelf } from '../ui/bench';
import { Refused, post, stream, tape, type Kept } from './api';
import { hush, say, type Tongue } from './speech';
import { stage, view } from './stage';
import { DOING, newStep, pageState, run } from './tools';
import recorded from './recorded.json';

export interface Act { key: number; name: ToolName; label: string; state: 'doing' | 'done' | 'failed'; by: 'reflex' | 'guide' }
export interface Step { purpose: string; ms: number; answers: Decided[] }
export type Entry = { key: number; from: 'person'; text: string } | { key: number; from: 'guide'; text: string; acts: Act[]; steps: Step[]; usd: number; checked: 'no' | 'ok' | 'rewritten'; recorded?: boolean };
type Reply = Extract<Entry, { from: 'guide' }>;
export interface GuideState { open: boolean; on: boolean; left: number; busy: boolean; entries: Entry[]; session: string | null; ask: { question: string; answers: string[] } | null; problem: string; learners: Learner[]; pointing: string | null }

const LESSON = 'Prepare this lesson for a blind student in grade 6 who is new to tactile graphics. The Earth is built in layers, like an onion. We live on the crust, a thin shell of solid rock. Under it lies the mantle, hot rock that flows very slowly. Below that is the outer core, which is liquid metal, and at the centre the inner core, a ball of solid iron and nickel. By volume the mantle makes up about 84 percent of the Earth, the core 15 percent and the crust 1 percent. The photo on this page shows a miner with a helmet. Boreholes have only ever reached 12 kilometres deep, which is not even through the crust.';

/** Conversations that were really held, kept so the guide can be seen without a key or after its budget is spent. */
interface Recording { ask: string; steps: AgentEvent[][]; posts: Kept[] }
const RECORDED = recorded as unknown as Recording[];
export const STARTERS: { short: string; ask: string }[] = [
  { short: 'Why does a beginner fail on the volcano?', ask: 'Why does a beginner fail on the volcano? Show me.' },
  { short: 'Make a figure of the water cycle and make sure a finger can read it', ask: 'Make a figure of the water cycle and make sure a finger can read it.' },
  { short: 'Take me through the human eye, one part at a time', ask: 'Take me through the human eye, one part at a time.' },
  { short: 'How much space does a braille label need?', ask: 'How much space does a braille label need on the gravity chart? Try it.' },
  { short: 'Prepare a lesson on the layers of the Earth', ask: LESSON },
  { short: 'Uji saya tentang jaring makanan', ask: 'Uji saya tentang jaring makanan.' },
];

let key = 1;
class Guide extends Store<GuideState> {
  private stopper = new AbortController();
  /** The raw events of the last conversation, for making recordings. */
  log: AgentEvent[][] = [];
  constructor() { super({ open: false, on: false, left: 0, busy: false, entries: [], session: null, ask: null, problem: '', learners: [], pointing: null }); }

  /** Picks up where this browser left off. Nothing is sent before this is done, because it also gives the browser its cookie. */
  wake = () => (this.awake ??= this.load());
  private awake: Promise<void> | null = null;
  private async load() {
    try {
      const r = await fetch('/api/me');
      if (!r.headers.get('content-type')?.includes('json')) return;
      const m = await r.json() as { on: boolean; left: number; session: string | null; said: { role: string; content: string }[]; figures: { figure: Figure; meta: { doubts?: { text: string; p: number }[] } }[]; learners: Learner[] };
      for (const f of [...m.figures].reverse()) putOnShelf(f.figure, { doubts: f.meta.doubts, madeBy: 'guide' });
      this.set({ on: m.on, left: m.left, learners: m.learners });
      // Someone may have asked something before this arrived.
      if (!this.get().entries.length) this.set({ session: m.session, entries: m.said.map((s): Entry => (s.role === 'user' ? { key: key++, from: 'person', text: s.content } : { key: key++, from: 'guide', text: s.content, acts: [], steps: [], usd: 0, checked: 'no' })) });
    } catch { /* no server: the guide plays its recordings */ }
  }
  toggle(open = !this.get().open) { this.set({ open }); }
  stop() { this.stopper.abort(); hush(); }

  /** Sends a message and lets the guide work until it has nothing left to do. */
  async ask(text: string) {
    text = text.trim();
    if (!text || this.get().busy) { if (text) this.set({ open: true }); return; }
    if (this.get().ask && text === 'Delete everything') return this.forget();
    this.stopper = new AbortController(); hush();
    const signal = this.stopper.signal, mine: Reply = { key: key++, from: 'guide', text: '', acts: [], steps: [], usd: 0, checked: 'no' };
    this.set({ open: true, busy: true, ask: null, problem: '', entries: [...this.get().entries, { key: key++, from: 'person', text }, mine] });
    const change = (p: Partial<Reply>) => { Object.assign(mine, p); this.set({ entries: this.get().entries.map((e) => (e.key === mine.key ? { ...mine } : e)) }); };
    await this.wake();
    const saved = RECORDED.find((r) => r.ask === text);
    this.log = []; tape.kept = []; tape.play = !this.get().on && saved ? [...saved.posts] : null;
    try {
      let body: Record<string, unknown> = { text };
      for (let n = 0; n < 10 && !signal.aborted; n++) {
        const go = () => this.step(mine, change, body, n, signal, !this.get().on && saved ? saved.steps[n] ?? [] : null);
        // The work on the page is done by now, so a lost connection is worth a second try.
        const got = await go().catch(async (e) => { if (!body.results || signal.aborted || !(e instanceof Refused) || e.code !== 'busy') throw e; await new Promise((r) => setTimeout(r, 900)); return go(); });
        if (!got.more) break;
        body = { results: got.results };
        if (got.wait) { await this.step(mine, change, { ...body, close: true }, n + 1, signal, saved && !this.get().on ? [] : null).catch(() => {}); break; }
      }
      if (stage.get().aloud && mine.text && stage.get().view.kind !== 'tour') void say(mine.text, stage.get().tongue);
    } catch (e) {
      if (!signal.aborted) {
        const r = e instanceof Refused ? e : new Refused('busy', 'The guide could not answer just now. Try again in a moment.');
        if (r.code === 'offline' || r.code === 'budget') this.set({ on: false });
        this.set({ problem: r.code === 'busy' || r.code === 'input' ? r.message : `${r.message} The questions below still work: they play real answers we recorded.` });
      }
    }
    if (signal.aborted && !mine.text) change({ text: 'Stopped.' });
    for (const a of mine.acts) if (a.state === 'doing') a.state = 'failed';
    if (!mine.text && !mine.acts.length) this.set({ entries: this.get().entries.filter((e) => e.key !== mine.key) });
    this.set({ busy: false });
  }

  private async step(mine: Reply, change: (p: Partial<Reply>) => void, body: Record<string, unknown>, n: number, signal: AbortSignal, replay: AgentEvent[] | null) {
    const results: { id: string; output: string }[] = [], log: AgentEvent[] = [];
    let work: Promise<unknown> = Promise.resolve(), more = false, wait = false, words = '';
    const before = mine.text;
    newStep();
    const events = replay ? played(replay, signal) : stream({ ...body, session: this.get().session, page: pageState(this.get().pointing) }, signal);
    if (replay) change({ recorded: true });
    this.log[n] = log;
    for await (const e of events) {
      if (e.t !== 'session') log.push(e);
      if (e.t === 'session') this.set({ session: e.id });
      else if (e.t === 'text') { words += e.d; change({ text: before ? `${before}\n${words}` : words }); }
      else if (e.t === 'replace') change({ text: e.text, checked: 'rewritten' });
      else if (e.t === 'reflex') {
        change({ steps: [...mine.steps, { purpose: e.purpose, ms: e.ms, answers: e.answers }], ...(e.purpose === 'check' ? { checked: 'ok' as const } : {}) });
        const l = e.answers.find((a) => a.name === 'language')?.value;
        if (l) stage.set({ tongue: l as Tongue });
      } else if (e.t === 'call') {
        const act: Act = { key: key++, name: e.name, label: DOING[e.name], state: 'doing', by: e.by };
        mine.acts.push(act); change({ acts: [...mine.acts] });
        // One thing at a time on the page, in the order the guide asked for.
        work = work.then(async () => {
          if (signal.aborted) return;
          const o = await run(e.name, e.args, signal);
          Object.assign(act, { label: o.label, state: o.failed ? 'failed' : 'done' }); change({ acts: [...mine.acts], usd: mine.usd + (o.usd ?? 0) });
          if (o.ask) { this.set({ ask: o.ask }); wait = true; if (!mine.text) change({ text: o.ask.question }); }
          if (e.id) results.push({ id: e.id, output: typeof o.output === 'string' ? o.output : JSON.stringify(o.output) });
        });
      } else if (e.t === 'end') { more = e.more; change({ usd: mine.usd + e.usd }); }
      else if (e.t === 'error') throw new Refused(e.code, e.message);
    }
    await work;
    return { more: more && !signal.aborted, wait, results };
  }

  /** Deletes everything stored about this browser, here and on the server. */
  async forget() {
    try { await post('me', { op: 'forget', nickname: null }); this.set({ entries: [], session: null, ask: null, learners: [], problem: 'Everything is deleted.' }); view({ kind: 'empty' }); } catch { this.set({ problem: 'Nothing was deleted, because the server could not be reached. Try again.' }); }
  }
}
export const guide = new Guide();
if (import.meta.env.DEV) Object.assign(window, { guide, tape });

/** Plays recorded events at about the speed they first came. The tools run for real. */
async function* played(events: AgentEvent[], signal: AbortSignal): AsyncGenerator<AgentEvent> {
  const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (const e of events) {
    if (signal.aborted) return;
    if (e.t === 'reflex') await rest(Math.min(e.ms, 700));
    if (e.t === 'text') { for (const w of e.d.match(/\S+\s*/g) ?? []) { yield { t: 'text', d: w }; await rest(28); } continue; }
    yield e;
  }
}
