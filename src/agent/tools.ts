import type { Block, Learner, LessonPlan, PageName, PageState, Spec, ToolName } from '../../shared/protocol';
import results from '../data/results.json';
import humans from '../data/humans.json';
import limits from '../data/limits.json';
import type { Figure } from '../core/figure';
import type { Mark } from '../core/exam';
import { lint } from '../core/lint';
import { benchOf, figureOf, figures, putOnShelf, shelf, type Bench, type Sat, type Who } from '../ui/bench';
import { pool } from '../ui/pool';
import { right } from '../ui/report';
import { tidy } from '../ui/words';
import { post } from './api';
import { CannotDraw, build, describe, directions, edit, find, vary, whereLost, type Edit } from './figures';
import { go, nextQuestion, plainQuestions, stage, startTour, view, type Ask, type Trial, type Work } from './stage';

type Args = Record<string, unknown>;
/** What the guide gets back, and what the person reads in the list of things it did. */
export interface Outcome { output: unknown; label: string; usd?: number; ask?: { question: string; answers: string[] } }
class Unable extends Error {}

const who = (f: unknown): Who => (f === 'beginner' ? 'novice' : 'expert');
const nameOf = (w: Who) => (w === 'novice' ? 'beginner' : 'practised');
const score = (m: Mark[]) => `${right(m)} of ${m.length}`;
const said = (m: Mark) => (!m.answer.ok ? m.said : m.question.kind === 'point' ? `ended on ${m.said}` : `said ${m.said || 'nothing'}, right is ${m.expected}`);
const wrong = (m: Mark[]) => m.filter((x) => !x.right).map((x) => `${x.question.text} The finger ${said(x)}.`);
const here = (): [string, string | undefined] => { const [p, a] = location.hash.replace(/^#\/?/, '').split('/'); return [p, a]; };
/** The figure last worked on. On the guide's own page "it" still means that one. */
let lately = 'cell';
export const openFigure = (): Figure | undefined => {
  const [p, a] = here(), v = stage.get().view;
  if (p === 'workbench') return figureOf(a ?? 'cell') ?? (a === 'data' || a === 'picture' ? undefined : figures()[0]);
  if (p === 'guide') return v.kind === 'tour' || v.kind === 'practice' ? v.figure : figureOf(lately);
  return p === '' ? figures()[0] : undefined;
};

/** The page in words, sent to the guide with every step. */
export function pageState(pointing: string | null = null): PageState {
  const [p] = here(), f = openFigure();
  const page: PageName = p === 'workbench' || p === 'evidence' || p === 'guide' ? p : 'start';
  let figure: PageState['figure'] = null;
  if (f) {
    lately = f.id;
    const b = benchOf(f), s = b.get(), sat = b.sat, now = b.current;
    figure = {
      ...describe(now), version: s.shown === 'last' ? 'repaired' : 'first', finger: nameOf(s.who),
      ...(sat ? { score: { practised: score(sat.expert.marks), beginner: score(sat.novice.marks) }, wrong: { practised: wrong(sat.expert.marks).slice(0, 5), beginner: wrong(sat.novice.marks).slice(0, 5) } } : {}),
      ...(s.shown === 'last' ? { changes: s.rounds.filter((r) => r.kept && r.round).map((r) => tidy(r.what)).slice(0, 8), left_out: [...new Set(now.removed)] } : {}),
      rules_broken: lint(now).length,
    };
  }
  return { page, figures: figures().map((x) => ({ id: x.id, title: x.title, parts: describe(x).parts.join(', ') })), figure, pointing_at: pointing, reading_aloud: stage.get().aloud };
}

/** When a figure is changed, a copy takes its place. Calls planned before that still mean the copy. */
let copies = new Map<string, string>();
export const newStep = () => { copies = new Map(); };
const benchFor = (id: unknown): Bench => {
  id = copies.get(String(id)) ?? id;
  const f = figureOf(String(id)) ?? figures().find((x) => x.title.toLowerCase() === String(id).toLowerCase());
  if (!f) throw new Unable(`There is no figure "${id}". The figures are ${figures().map((x) => x.id).join(', ')}.`);
  return benchOf(f);
};
const onBench = async (b: Bench) => { await go(`#/workbench/${b.figure.id}`); return b; };
const partOf = (f: Figure, name: unknown) => { const x = find(f, String(name)); if (!x) throw new Unable(`There is no part "${name}". The parts are ${describe(f).parts.join(', ')}.`); return x; };
/** The same title gives the same id, so a figure drawn again takes the place of the old one. */
const newId = (title: string) => `made-${title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'figure'}`;
const remember = (f: Figure, meta: object) => { post('me', { op: 'figure', figure: f, meta }).catch(() => {}); };
/** The result in one sentence, so the guide can repeat it without doing sums. */
const inWords = (s: Sat) => { const one = (w: Who) => { const l = s[w].marks.filter((m) => !m.right).map((m) => m.question.text.replace(/\.$/, '').toLowerCase()); return `${score(s[w].marks)}${l.length ? ` (fails: ${l.join('; ')})` : ''}`; }; return `The practised finger answers ${one('expert')}. The beginner answers ${one('novice')}.`; };
const pc = (v: number) => `${(100 * v).toFixed(1)}%`;

async function facts(title: string, spec: Spec): Promise<{ doubts: { text: string; p: number }[]; checked: number }> {
  try { return await post('reflex', { kind: 'facts', title, spec }); } catch { return { doubts: [], checked: 0 }; }
}

/** The fast model names the kind of figure that fits the subject. If the draft is clearly another kind, it is not drawn. */
const objected = new Set<string>();
async function misfit(title: string, subject: string, spec: Spec): Promise<{ kind: Spec['kind']; means: string } | null> {
  if (objected.has(title)) return null;
  const parts = spec.kind === 'chart' ? spec.bars.map((b) => `${b.name}: ${b.value} ${spec.unit}`) : spec.kind === 'network' ? spec.items : spec.kind === 'rings' ? spec.parts_outside_in : spec.kind === 'layers' ? spec.parts_top_down : spec.parts.map((p) => p.name);
  try {
    const r = await post<{ kind: Spec['kind']; p: number; means: string }>('reflex', { kind: 'shape', title, subject, parts });
    if (r.kind === spec.kind || r.p < 0.75) return null;
    objected.add(title);
    return r;
  } catch { return null; }
}

async function lesson(text: string, student: string, signal: AbortSignal): Promise<Outcome> {
  view({ kind: 'lesson', plan: null, work: [] });
  await go('#/guide');
  const plan = await post<LessonPlan>('lesson', { kind: 'plan', text, student }, signal);
  const work: Work[] = plan.cards.map((c) => ({ state: c.verdict === 'touch' ? 'waiting' : c.verdict }));
  const show = (i: number, w: Partial<Work>) => { work[i] = { ...work[i], ...w }; const v = stage.get().view; if (v.kind === 'lesson') view({ kind: 'lesson', plan, work: [...work] }); };
  view({ kind: 'lesson', plan, work: [...work] });
  for (const [i, c] of plan.cards.entries()) {
    if (!c.spec || signal.aborted) continue;
    try {
      show(i, { state: 'drawing' });
      const f = build(newId(c.title), c.title, plan.title, c.spec);
      putOnShelf(f, { doubts: c.doubts, madeBy: 'guide' });
      show(i, { state: 'feeling', id: f.id, of: f.questions.length });
      const b = benchOf(f), first = await b.read();
      show(i, { before: right(first.expert.marks), beginner: right(first.novice.marks) });
      let last = first;
      if (right(first.expert.marks) < f.questions.length || right(first.novice.marks) < f.questions.length) { show(i, { state: 'repairing' }); last = await b.repair(); }
      show(i, { state: 'ready', after: right(last.expert.marks), beginner: right(last.novice.marks) });
      remember(b.current, { doubts: c.doubts, checked: c.doubts.length });
    } catch (e) { show(i, { state: 'failed', why: e instanceof CannotDraw ? e.message : 'It could not be drawn.' }); }
  }
  const made = work.filter((w) => w.state === 'ready').length;
  return {
    label: `Prepared ${made} tactile ${made === 1 ? 'page' : 'pages'}`, usd: plan.usd,
    output: { lesson: plan.title, visuals: plan.cards.map((c, i) => ({ title: c.title, decision: c.verdict === 'touch' ? 'tactile page' : c.verdict === 'words' ? 'better in words, a description is on the page' : 'left out', ...(work[i].state === 'ready' ? { id: work[i].id, practised_finger: `${work[i].after} of ${work[i].of}`, beginner: `${work[i].beginner} of ${work[i].of}`, first_version: `${work[i].before} of ${work[i].of}` } : work[i].why ? { problem: work[i].why } : {}), ...(c.doubts.length ? { a_person_must_check: c.doubts.map((d) => d.text) } : {}) })), note: 'All of this is on the page now, so do not list it again. A person has to check and sign each page before it is printed.' },
  };
}

const UNIT = { label_gap: ['mm', 'Space between labels and lines'], part_size: ['%', 'Size'], texture: ['', 'Textures'] } as const;
const SEEDS = [501, 601, 701, 801, 901, 1001];
async function experiment(b: Bench, change: keyof typeof UNIT, part: string | null, values: number[], signal: AbortSignal): Promise<Outcome> {
  // Small changes in spacing do nothing, so the range always starts almost at the line.
  const f = b.current, list = [...new Set([...(change === 'label_gap' ? [0.5, 1.5, 3, 6] : change === 'texture' ? [0, 1] : [100]), ...values.map(Number).filter(Number.isFinite)])].sort((x, y) => x - y).slice(0, 6), [unit, what] = UNIT[change];
  if (list.length < 2) throw new Unable('Give at least two values to compare.');
  const versions = list.map((v) => vary(f, change, part, v)), trials: Trial[] = [], name = part ? `${what} of ${part}` : what;
  view({ kind: 'experiment', title: `${name}: ${f.title}`, unit, name, trials, of: list.length });
  await go('#/guide');
  const share = async (g: Figure, w: Who) => { const all = await Promise.all(SEEDS.map((s) => pool.sit(g, 'examiner', w, s + (w === 'novice' ? 1 : 0)))); return all.reduce((s, x) => s + right(x.marks) / x.marks.length, 0) / all.length; };
  for (const [i, g] of versions.entries()) {
    if (signal.aborted) break;
    const [expert, novice] = await Promise.all([share(g, 'expert'), share(g, 'novice')]);
    trials.push({ value: list[i], figure: g, expert, novice });
    const v = stage.get().view; if (v.kind === 'experiment') view({ ...v, trials: [...trials] });
  }
  // Reading off the threshold is arithmetic, so the guide does not have to guess it.
  const enough = (w: 'expert' | 'novice') => { const i = trials.findIndex((_, k) => trials.slice(k).every((t) => t[w] >= 0.9)); return i < 0 ? 'never reaches 90%' : `stays above 90% from ${trials[i].value}${unit && ` ${unit}`} on`; };
  return { label: `Felt ${trials.length} versions of ${f.title}`, output: { figure: f.title, changed: name, ...(change === 'texture' ? {} : { conclusion: `The practised finger ${enough('expert')}. The beginner ${enough('novice')}.` }), sittings_per_version: SEEDS.length, results: trials.map((t) => ({ value: `${t.value}${unit && ` ${unit}`}`, practised: `${Math.round(100 * t.expert)}%`, beginner: `${Math.round(100 * t.novice)}%` })), note: 'The chart of these results is on the page now, so no other page is needed. Simulated finger, one figure, six sittings each. Differences below 10 points mean nothing.' } };
}

const LOOK: Record<string, () => unknown> = {
  results: () => ({ what: `share of questions answered by touch on ${results.all.touch.figures} new generated figures`, practised: { straight_conversion: pc(results.all.straight.expert), repaired_by_spacing_rules: pc(results.all.rulebook.expert), repaired_by_touch: pc(results.all.touch.expert) }, beginner: { straight_conversion: pc(results.all.straight.novice), repaired_by_spacing_rules: pc(results.all.rulebook.novice), repaired_by_touch: pc(results.all.touch.novice) } }),
  charts: () => ({ what: 'bar charts, beginner', straight_conversion: pc(results.families.chart.straight.novice), repaired_by_spacing_rules: pc(results.families.chart.rulebook.novice), repaired_by_touch: pc(results.families.chart.touch.novice), meaning: 'On bar charts, repairing by touch did not help. The spacing rules did better.' }),
  'comparison with people': () => ({ what: 'rank correlation between letters that feel alike to our finger and letters blind readers mixed up in a 2026 study of 24 people', best: 0.47, counting_dots_alone: 0.41, meaning: 'The model gets some of human touch right, not all of it.', source: (humans as { source?: string }).source ?? 'Özkan et al. 2026' }),
  spacing: () => ({ what: 'labels a beginner could read with a line beside them', gaps_mm: (limits.braille as { gap: number; novice: number }[]).map((r) => `${r.gap} mm: ${Math.round(100 * r.novice)}%`), rule: 'BANA asks for 3 mm.' }),
  'how it works': () => ({ skin: 'A blur stands in for skin, set so the finger fails where people do: ridges of 1.04 mm for blind braille readers, 1.46 mm for sighted people.', reader: 'Two small neural networks trained from scratch say what is under the finger. Ordinary code follows lines and finds labels.', repair: 'Up to 8 rounds. Each round feels up to 10 changed versions and keeps the best. It never changes a value, a name or a link.', exam: 'A second, separately trained network marks the final exam.', privacy: 'Feeling and repairing happen on this device. Only the conversation with the guide goes to a server.' }),
  limits: () => ['No blind reader has tested it yet.', 'It models skin, not strategy, memory or two hands.', 'Tested on generated figures of three kinds, not maps, graphs of functions or photographs.', 'On bar charts repairing by touch did not help.', 'A figure that passes can still be scientifically wrong, so a person signs.'],
};
const SECTION: Record<string, string> = { results: 'results', rulebook: 'rulebook', skin: 'skin', letters: 'letters', 'school figures': 'school', limits: 'limits' };

async function practice(b: Bench, learner: string): Promise<Outcome> {
  const f = b.current, bank: Ask[] = plainQuestions(f);
  view({ kind: 'practice', figure: f, learner, bank, now: nextQuestion(bank, []), tried: [], busy: false });
  await go('#/guide');
  // Questions about meaning need the chat model. They join the round when they are ready.
  post<{ questions: { part: string; ask: string; answer: string }[] }>('lesson', { kind: 'questions', title: f.title, parts: describe(f).parts, language: stage.get().tongue }).then(({ questions }) => {
    const v = stage.get().view;
    if (v.kind !== 'practice' || v.figure !== f) return;
    const more = questions.flatMap((q): Ask[] => { const x = find(f, q.part.split(' = ')[0]); return x ? [{ part: x.name, id: x.id, kind: 'meaning', ask: q.ask, answer: q.answer }] : []; });
    view({ ...v, bank: [...v.bank, ...more] });
  }).catch(() => {});
  return { label: `Started practice on ${f.title}`, output: { started: true, figure: f.title, note: 'The page now asks, listens and marks by itself. Only say one encouraging sentence.' } };
}

const RUN: Record<ToolName, (a: Args, signal: AbortSignal) => Promise<Outcome>> = {
  async open_page(a) {
    await go(a.page === 'start' ? '#/' : `#/${a.page}`);
    if (a.page === 'evidence' && a.section) { const e = document.getElementById(SECTION[String(a.section)]); e?.scrollIntoView({ block: 'start', behavior: 'smooth' }); e?.classList.add('lit'); setTimeout(() => e?.classList.remove('lit'), 4000); }
    const name = { start: 'the hidden page', workbench: 'the workbench', evidence: 'the evidence', guide: 'the guide\'s page' }[String(a.page)];
    return { label: `Opened ${name}${a.section ? `, ${a.section}` : ''}`, output: { page: a.page, section: a.section ?? undefined } };
  },
  async open_figure(a) {
    const b = await onBench(benchFor(a.figure)); await b.read();
    b.set({ spot: [] });
    if (a.version === 'first') b.show('first');
    if (a.version === 'repaired') { if (!b.repaired) await b.repair(); b.show('last'); }
    if (a.view === 'solid' || a.view === 'flat') b.set({ solid: a.view === 'solid', qi: null });
    return { label: `Opened ${b.figure.title}`, output: pageState().figure };
  },
  async set_finger(a) {
    const f = openFigure(), w = who(a.finger);
    if (!f) throw new Unable('No figure is open.');
    const b = benchOf(f); b.set({ who: w }); if (here()[0] !== 'workbench') await onBench(b);
    const s = b.sat; return { label: `Switched to the ${w === 'novice' ? 'beginner' : 'practised finger'}`, output: { finger: a.finger, score: s && score(s[w].marks), wrong: s && wrong(s[w].marks) } };
  },
  async spotlight(a) {
    const f = openFigure(); if (!f) throw new Unable('No figure is open.');
    const parts = (a.parts as string[]).map((p) => partOf(f, p)), b = benchOf(f);
    if (here()[0] !== 'workbench') await onBench(b);
    b.set({ spot: parts.map((p) => p.id), solid: false });
    return { label: parts.length ? `Pointed at ${parts.map((p) => p.name).join(', ')}` : 'Cleared the rings', output: { ringed: parts.map((p) => p.name) } };
  },
  async watch_finger(a) {
    const b = benchFor(a.figure); await b.read();
    const x = partOf(b.current, a.part), i = b.figure.questions.findIndex((q) => 'target' in q && q.target === x.id);
    if (i < 0) throw new Unable(`No exam question asks about ${x.name}.`);
    await onBench(b); b.set({ spot: [], who: who(a.finger) }); b.watch(i);
    const m = b.marks()![i];
    return { label: `Played the finger looking for ${x.name}`, output: { question: m.question.text, finger: nameOf(b.get().who), version: b.get().shown === 'last' ? 'repaired' : 'first', right: m.right, the_finger: said(m), ...(m.right ? { note: 'The finger found it, so this does not explain a failure.', way_to_the_part: directions(b.current, x) } : { why: whereLost(b.current, x, m.answer.path) }) } };
  },
  async test_by_touch(a) {
    const b = await onBench(benchFor(a.figure)); await b.read();
    if (a.finger !== 'both') b.set({ who: who(a.finger) });
    const s = b.sat!, one = (w: Who) => ({ score: score(s[w].marks), wrong: wrong(s[w].marks) });
    return { label: `Felt ${b.figure.title}: ${score(s[b.get().who].marks)}`, output: { figure: b.figure.id, version: b.get().shown === 'last' ? 'repaired' : 'first', result: inWords(s), ...(a.finger !== 'beginner' ? { practised: one('expert') } : {}), ...(a.finger !== 'practised' ? { beginner: one('novice') } : {}), spacing_rules_broken: lint(b.current).length } };
  },
  async repair(a) {
    const b = await onBench(benchFor(a.figure)), first = await b.read();
    if (!b.repaired && (['expert', 'novice'] as const).every((w) => right(first[w].marks) === first[w].marks.length)) return { label: `Nothing to repair in ${b.figure.title}`, output: { figure: b.figure.id, now: inWords(first), changes: [], note: 'Both fingers already answered every question on the first version, so nothing was changed. Report the numbers, not a judgement such as readable or accessible.' } };
    const last = b.repaired ? b.get().last! : await b.repair();
    b.show('last');
    const f = b.current;
    if (f.id.startsWith('made-')) remember(f, {});
    return { label: `Repaired ${b.figure.title}: ${right(first.expert.marks)} to ${score(last.expert.marks)}`, output: { figure: b.figure.id, before: inWords(first), now: inWords(last), changes: b.get().rounds.filter((r) => r.kept && r.round).map((r) => tidy(r.what)), left_out: [...new Set(f.removed)], spacing_rules_broken: { before: lint(b.figure).length, after: lint(f).length } } };
  },
  experiment: (a, s) => experiment(benchFor(a.figure), a.change as keyof typeof UNIT, a.change === 'part_size' && a.part ? partOf(benchFor(a.figure).current, a.part).name : null, a.values as number[], s),
  async find_by_touch(a) {
    const b = benchFor(a.figure), x = partOf(b.current, a.part);
    return { label: `Measured the way to ${x.name}`, output: { way: directions(b.current, x) } };
  },
  async look_up(a) { return { label: `Looked up ${a.topic}`, output: LOOK[String(a.topic)]?.() ?? 'Nothing is known about that.' }; },
  async show_page(a) {
    const seen = new Set<string>(), missing: string[] = [];
    const blocks = (a.blocks as Block[]).slice(0, 6).filter((x) => { const k = x.type === 'compare' || x.type === 'key' ? `${x.type} ${x.figure}` : JSON.stringify(x); return !seen.has(k) && seen.add(k); });
    const ok = blocks.filter((x) => { if (!('figure' in x)) return true; const f = figureOf(x.figure); if (!f) { missing.push(x.figure); return false; } return true; });
    if (!ok.length) throw new Unable('No block could be shown.');
    for (const x of ok) if (x.type === 'compare' || (x.type === 'figure' && x.version === 'repaired')) { const b = benchFor(x.figure); if (!b.repaired) await b.repair(); }
    const main = ok.find((x) => 'figure' in x); if (main && 'figure' in main) lately = main.figure;
    view({ kind: 'page', title: String(a.title), blocks: ok }); await go('#/guide');
    return { label: `Made a page: ${a.title}`, output: { shown: true, blocks: ok.length, ...(missing.length ? { unknown_figures: missing } : {}) } };
  },
  async tour(a) {
    const b = benchFor(a.figure), r = startTour(b.figure.id, a.stops as { part: string; say: string }[]);
    if (!r.shown.length) throw new Unable(`None of these parts exist. The parts are ${describe(b.figure).parts.join(', ')}.`);
    await go('#/guide');
    return { label: `Started a tour of ${b.figure.title}`, output: { playing: true, stops: r.shown, ...(r.unknown.length ? { unknown_parts: r.unknown } : {}), note: 'The tour is on the page now and speaks for itself. Do not call other tools. Only say one short sentence.' } };
  },
  async make_figure(a) {
    const spec = a.spec as Spec, old = a.replaces && String(a.replaces).startsWith('made-') ? String(a.replaces) : null;
    const other = await misfit(String(a.title), String(a.subject), spec);
    if (other) return { label: `Did not draw it as ${spec.kind}, because ${other.kind} fits the subject`, output: { drawn: false, why: `${spec.kind} does not fit this subject. ${other.kind} does: ${other.means}`, next: `Call make_figure again now with kind ${other.kind}${other.kind === 'network' ? ', arrangement ring if it is a cycle' : ''}.` } };
    const f = build(old ?? newId(String(a.title)), String(a.title), String(a.subject), spec);
    putOnShelf(f, { doubts: [], madeBy: 'guide' });
    const b = await onBench(benchOf(f)), [s, c] = await Promise.all([b.read(), facts(f.title, spec)]);
    putOnShelf(f, { doubts: c.doubts, checked: c.checked }); remember(f, { doubts: c.doubts });
    return { label: `Drew ${f.title}`, output: { ...describe(f), result: inWords(s), ...(c.doubts.length ? { a_person_must_check: c.doubts.map((d) => d.text) } : {}), next: right(s.novice.marks) < s.novice.marks.length ? 'Some questions fail. Call repair.' : 'Every question was answered.' } };
  },
  async adjust_figure(a) {
    const b = benchFor(a.figure), mine = b.figure.id.startsWith('made-');
    const r = edit(b.current, mine ? b.figure.id : newId(b.figure.title), a.edits as Edit[]);
    if (!r.done.length) throw new Unable(r.failed.join('. ') || 'Nothing to change.');
    putOnShelf(r.figure, { ...shelf.get().about[b.figure.id], madeBy: 'guide' });
    copies.set(b.figure.id, r.figure.id);
    const n = await onBench(benchOf(r.figure)), s = await n.read(); remember(r.figure, {});
    return { label: r.done.join(', '), output: { id: r.figure.id, done: r.done, ...(r.failed.length ? { failed: r.failed } : {}), result: inWords(s) } };
  },
  prepare_lesson: (a, s) => lesson(String(a.text), String(a.student), s),
  async start_practice(a) { const b = benchFor(a.figure); await b.read(); return practice(b, a.learner ? String(a.learner) : ''); },
  async start_coach(a) {
    stage.set({ coach: true }); await go('#/'); start.set?.(a.version === 'repaired' ? 'repaired' : 'first');
    return { label: 'Started coaching on the hidden page', output: { started: true, note: 'The page coaches by itself while the person searches. Only say one sentence: move over the black page and look for the label.' } };
  },
  async remember(a) { const learner = { nickname: String(a.nickname), finger: a.finger, note: String(a.note) } as Learner; const r = await post<{ ok: boolean }>('me', { op: 'remember', learner }); return { label: `Remembered ${learner.nickname}`, output: r }; },
  async recall(a) { return { label: a.nickname ? `Looked up ${a.nickname}` : 'Looked up your students', output: await post('me', { op: 'recall', nickname: a.nickname ?? null }) }; },
  async forget(a) {
    if (!a.nickname) return { label: 'Asked before deleting everything', output: 'The page now asks the person to confirm. Nothing is deleted yet.', ask: { question: 'Delete the conversation, your figures and everything about your students?', answers: ['Delete everything', 'Keep it'] } };
    return { label: `Deleted ${a.nickname}`, output: await post('me', { op: 'forget', nickname: a.nickname }) };
  },
  async ask_person(a) { return { label: 'Asked you', output: 'The person answers in the next message.', ask: { question: String(a.question), answers: (a.answers as string[]).slice(0, 4) } }; },
  async ask_sign_off(a) {
    const b = await onBench(benchFor(a.figure)); await b.read(); await new Promise((r) => setTimeout(r, 60));
    const e = document.getElementById('sign-off'); e?.scrollIntoView({ block: 'center', behavior: 'smooth' }); e?.classList.add('lit'); setTimeout(() => e?.classList.remove('lit'), 5000);
    return { label: 'Opened the sign-off panel for you', output: { opened: true, doubts: shelf.get().about[b.figure.id]?.doubts?.map((d) => d.text) ?? [], note: 'Only a person can check the science and sign.' } };
  },
};
/** Lets the coach choose the version on the first page. */
export const start: { set?: (v: 'first' | 'repaired') => void } = {};

export const DOING: Record<ToolName, string> = {
  open_page: 'Opening a page', open_figure: 'Opening a figure', set_finger: 'Switching fingers', spotlight: 'Pointing', watch_finger: 'Following the finger', test_by_touch: 'Feeling the page', repair: 'Repairing by touch', experiment: 'Running an experiment', find_by_touch: 'Measuring the way', look_up: 'Looking it up', show_page: 'Making a page', tour: 'Preparing a tour', make_figure: 'Drawing a figure', adjust_figure: 'Changing the figure', prepare_lesson: 'Preparing the lesson', start_practice: 'Preparing practice', start_coach: 'Starting the coach', remember: 'Remembering', recall: 'Looking up what is remembered', forget: 'Deleting', ask_person: 'Asking you', ask_sign_off: 'Opening the sign-off panel',
};
/** Runs one tool on the page. A failure is an answer too: the guide can try something else. */
export async function run(name: ToolName, args: Args, signal: AbortSignal): Promise<Outcome & { failed?: boolean }> {
  try { return await RUN[name](args, signal); } catch (e) {
    if (signal.aborted) return { output: 'Stopped by the person.', label: 'Stopped', failed: true };
    const why = e instanceof Error ? e.message : String(e);
    if (!(e instanceof Unable) && !(e instanceof CannotDraw)) console.warn(name, e);
    return { output: { error: why }, label: `${DOING[name]}: ${why}`, failed: true };
  }
}
