import type { Block, LessonPlan } from '../../shared/protocol';
import type { Figure } from '../core/figure';
import { Store, figureOf } from '../ui/bench';
import { settled } from '../ui/move';
import { directions, find, named } from './figures';
import { say, hush, type Tongue } from './speech';

export interface Stop { id: string; name: string; say: string; way: string }
export interface Trial { value: number; figure: Figure; expert: number; novice: number }
export interface Work { state: 'waiting' | 'drawing' | 'feeling' | 'repairing' | 'ready' | 'words' | 'skip' | 'failed'; id?: string; of?: number; before?: number; after?: number; beginner?: number; why?: string }
export interface Ask { part: string; id: string; kind: 'name' | 'point' | 'meaning'; ask: string; answer: string }
export interface Tried { ask: Ask; said: string; verdict: 'right' | 'partly' | 'wrong' | 'unsure'; feedback: string; ms: number }

/** What the guide has put on its page. */
export type View =
  | { kind: 'empty' }
  | { kind: 'page'; title: string; blocks: Block[] }
  | { kind: 'tour'; figure: Figure; stops: Stop[]; at: number; playing: boolean }
  | { kind: 'experiment'; title: string; unit: string; name: string; trials: Trial[]; of: number }
  | { kind: 'lesson'; plan: LessonPlan | null; work: Work[] }
  | { kind: 'practice'; figure: Figure; learner: string; bank: Ask[]; now: Ask | null; tried: Tried[]; busy: boolean };

export const stage = new Store<{ view: View; coach: boolean; aloud: boolean; tongue: Tongue }>({ view: { kind: 'empty' }, coach: false, aloud: false, tongue: 'english' });
export const view = (v: View) => { stage.set({ view: v }); };
const still = () => new Promise((r) => setTimeout(r, 0));

/** Changes the address and waits until the page has caught up. */
export async function go(hash: string): Promise<void> {
  if (location.hash !== hash) location.hash = hash;
  await still(); await still(); await settled();
}

/** Speaks when reading aloud is on, otherwise waits about as long as reading takes. */
export const tell = (text: string) => (stage.get().aloud ? say(text, stage.get().tongue) : new Promise<void>((r) => setTimeout(r, 1600 + text.length * 48)));

let tourNo = 0;
export function startTour(id: string, stops: { part: string; say: string }[]): { shown: string[]; unknown: string[] } {
  const f = figureOf(id)!, known: Stop[] = [], unknown: string[] = [];
  for (const s of stops.slice(0, 9)) { const x = find(f, s.part); if (x && !known.some((k) => k.id === x.id)) known.push({ id: x.id, name: x.name, say: s.say, way: directions(f, x) }); else if (!x) unknown.push(s.part); }
  if (known.length) { view({ kind: 'tour', figure: f, stops: known, at: 0, playing: true }); void play(); }
  return { shown: known.map((k) => k.name), unknown };
}
async function play() {
  const mine = ++tourNo;
  for (;;) {
    const v = stage.get().view;
    if (v.kind !== 'tour' || !v.playing || mine !== tourNo) return;
    const s = v.stops[v.at];
    await tell(`${s.say} ${s.way}`);
    const w = stage.get().view;
    if (w.kind !== 'tour' || !w.playing || mine !== tourNo) return;
    if (w.at + 1 >= w.stops.length) return view({ ...w, playing: false });
    view({ ...w, at: w.at + 1 });
  }
}
export function moveTour(p: { at?: number; playing?: boolean }) {
  const v = stage.get().view;
  if (v.kind !== 'tour') return;
  hush(); tourNo++;
  view({ ...v, at: Math.max(0, Math.min(v.stops.length - 1, p.at ?? v.at)), playing: p.playing ?? false });
  if (p.playing) void play();
}

/** Questions the page can ask without any model: what a label means, and where a part is. */
export const plainQuestions = (f: Figure): Ask[] => named(f).flatMap((x): Ask[] => [
  { part: x.name, id: x.id, kind: 'name', ask: `The label ${[...x.code].join(' ')} is under your finger. What does it stand for?`, answer: x.name },
  ...(f.family === 'diagram' ? [{ part: x.name, id: x.id, kind: 'point' as const, ask: `Put your finger on the ${x.name}.`, answer: x.name }] : []),
]);

/** The part answered worst comes next, easier questions before harder ones, and never the same part twice in a row. */
export function nextQuestion(bank: Ask[], tried: Tried[]): Ask | null {
  const worth = { right: 1, partly: 0.5, wrong: 0, unsure: 0 }, order = { name: 0, point: 1, meaning: 2 };
  const left = bank.filter((q) => !tried.some((t) => t.ask === q && t.verdict === 'right') && tried.filter((t) => t.ask === q).length < 2);
  const skill = (part: string) => { const l = tried.filter((t) => t.ask.part === part); return l.length ? l.reduce((s, t) => s + worth[t.verdict], 0) / l.length : 0.45; };
  const last = tried[tried.length - 1]?.ask.part, pool = left.some((q) => q.part !== last) ? left.filter((q) => q.part !== last) : left;
  return [...pool].sort((a, b) => skill(a.part) + 0.12 * order[a.kind] - skill(b.part) - 0.12 * order[b.kind])[0] ?? null;
}
