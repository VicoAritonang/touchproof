import type { Verdict } from '../../shared/protocol';
import { post } from './api';
import { directions, find } from './figures';
import { nextQuestion, stage, view, type Tried } from './stage';
import { say } from './speech';

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const round = () => { const v = stage.get().view; return v.kind === 'practice' ? v : null; };

/** Marks what was said. Without the server a name can still be compared letter by letter. */
export async function answer(said: string): Promise<void> {
  const v = round(), q = v?.now;
  if (!v || !q || v.busy || q.kind === 'point') return;
  view({ ...v, busy: true });
  let m: Verdict;
  if (q.kind === 'name' && plain(said) === plain(q.answer)) {
    m = { verdict: 'right', p: 1, mixed_with: null, ms: 0 };
  } else {
    try {
      m = await post<Verdict>('reflex', { kind: 'mark', figure: v.figure.id, title: v.figure.title, part: q.part, asked: q.ask, answer: q.answer, others: [...new Set(v.bank.map((b) => b.part))].filter((p) => p !== q.part), said, learner: v.learner });
    } catch { m = { verdict: said ? 'wrong' : 'unsure', p: 1, mixed_with: null, ms: 0 }; }
  }
  settle(said || 'I don\'t know', m.verdict, m.mixed_with, m.ms);
}
/** Marks where the finger was put, from the geometry of the page. */
export function pointed(on: string | null): void {
  const v = round(), q = v?.now;
  if (!v || !q || v.busy || q.kind !== 'point') return;
  const right = on === q.part;
  post('reflex', { kind: 'pointed', figure: v.figure.id, part: q.part, on: on ?? 'empty paper', right, learner: v.learner }).catch(() => {});
  settle(on ? `pointed at the ${on}` : 'pointed at empty paper', right ? 'right' : 'wrong', on, 0);
}
function settle(said: string, verdict: Tried['verdict'], mixed: string | null, ms: number) {
  const v = round(), q = v?.now;
  if (!v || !q) return;
  const x = find(v.figure, q.part)!, before = v.tried.filter((t) => t.ask === q).length;
  const way = directions(v.figure, x);
  const feedback = verdict === 'right' ? 'Right.' : verdict === 'partly' ? `Partly right. ${q.answer}`
    : q.kind === 'meaning' ? `${mixed ? `That fits the ${mixed}. ` : ''}${q.answer}`
    : q.kind === 'name' ? (before ? `It stands for ${q.answer}.` : `${verdict === 'unsure' ? 'Take another look.' : 'Not yet.'} Follow the line from the label. ${way.split('. ').slice(1, 2).join('. ')}`.trim())
    : `That was ${mixed ? `the ${mixed}` : 'empty paper'}. ${way}`;
  const tried: Tried[] = [...v.tried, { ask: q, said, verdict, feedback, ms }];
  view({ ...v, busy: false, tried, now: nextQuestion(v.bank, tried) });
  const now = nextQuestion(v.bank, tried);
  if (stage.get().aloud) void say(`${feedback} ${now ? now.ask : 'That was the last question.'}`, 'english');
}
/** How well each part is known so far, for the list beside the questions. */
export function mastery(tried: Tried[], parts: string[]) {
  return parts.map((part) => { const l = tried.filter((t) => t.ask.part === part); return { part, asked: l.length, right: l.filter((t) => t.verdict === 'right').length }; });
}
