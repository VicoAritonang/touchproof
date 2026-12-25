import type { CoachMove, Spec, Verdict } from '../shared/protocol.js';
import { db, known, room } from '../server/db.js';
import { SHAPES, statements } from '../server/facts.js';
import { guarded } from '../server/http.js';
import { decide } from '../server/openai.js';

export const config = { maxDuration: 20 };
type Body =
  | { kind: 'mark'; figure: string; title: string; part: string; asked: string; answer: string; others: string[]; said: string; learner: string }
  | { kind: 'pointed'; figure: string; part: string; on: string; right: boolean; learner: string }
  | { kind: 'coach'; seen: string }
  | { kind: 'shape'; title: string; subject: string; parts: string[] }
  | { kind: 'facts'; title: string; spec: Spec };
const cut = (x: unknown, n: number) => String(x ?? '').slice(0, n);

/** Small decisions while the person is busy: marking an answer, choosing when to help, checking facts. No chat model is involved. */
export const POST = (req: Request) => guarded<Body>(req, async (who, b) => {
  await known(who.visitor);
  const note = (part: string, said: string, verdict: string, mixed: string | null, figure: string, learner: string) => db()`insert into guide.attempts (visitor, learner, figure, part, said, verdict, mixed_with) values (${who.visitor}, ${cut(learner, 40)}, ${cut(figure, 80)}, ${cut(part, 80)}, ${cut(said, 300)}, ${verdict}, ${mixed})`;
  if (b.kind === 'pointed') { await note(b.part, `pointed at ${b.on}`, b.right ? 'right' : 'wrong', b.right ? null : cut(b.on, 80), b.figure, b.learner); return { ok: true }; }
  await room(who);
  if (b.kind === 'mark') {
    const others = [...new Set(b.others.map((x) => cut(x, 60)))].slice(0, 9);
    const a = await decide(who, 'mark', [{ role: 'user', content: [{ type: 'input_json', data: { figure: cut(b.title, 120), question: cut(b.asked, 300), right_answer: cut(b.answer, 300), student_said: cut(b.said, 400) } }] }], [
      { type: 'choice', name: 'verdict', instructions: 'Mark what the student said. The answer may be spoken, misspelled, shortened or in another language.', choices: [
        { value: 'right', description: 'It has the main point of the right answer.' }, { value: 'partly', description: 'Something in it is right, but the main point is missing or mixed with a mistake.' },
        { value: 'wrong', description: 'It is a different answer.' }, { value: 'unsure', description: 'The student does not know, guesses openly, or asks for help.' }] },
      { type: 'choice', name: 'mixed_with', instructions: 'If the answer is wrong, which other part did the student describe or name instead?', choices: [{ value: 'none', description: 'No other part, or the answer is right.' }, ...others.map((value) => ({ value }))] },
    ]);
    const v = a.of('verdict'), m = a.of('mixed_with'), mixed = m.value !== 'none' && m.p > 0.5 && v.value !== 'right' ? m.value : null;
    const verdict = (['right', 'partly', 'wrong', 'unsure'].includes(v.value) ? v.value : 'unsure') as Verdict['verdict'];
    await note(b.part, b.said, verdict, mixed, b.figure, b.learner);
    return { verdict, p: v.p, mixed_with: mixed, ms: a.ms } satisfies Verdict;
  }
  if (b.kind === 'coach') {
    const a = await decide(who, 'coach', cut(b.seen, 900), [
      { type: 'predicate', name: 'stuck', instructions: 'Is this person stuck, so that a short hint now helps more than silence?' },
      { type: 'choice', name: 'move', instructions: 'Which hint do they need first?', choices: [
        { value: 'label', description: 'Where the label is. They have not touched it yet.' },
        { value: 'line', description: 'Which way the line runs. They have touched the label but are not on the part.' },
        { value: 'near', description: 'That they are almost there. The finger is on the part or right beside it.' },
        { value: 'easier', description: 'An easier task. They have had several hints and are still far away.' }] },
    ]);
    return { stuck: a.of('stuck').p, move: a.of('move').value as CoachMove, p: a.of('move').p, ms: a.ms };
  }
  if (b.kind === 'shape') {
    const a = await decide(who, 'shape', [{ role: 'user', content: [{ type: 'input_json', data: { title: cut(b.title, 120), subject: cut(b.subject, 200), parts: b.parts.slice(0, 12).map((x) => cut(x, 60)) } }] }], [
      { type: 'choice', name: 'kind', instructions: 'Which kind of school figure shows how these parts relate in reality?', choices: SHAPES }]);
    const k = a.of('kind');
    return { kind: k.value, p: k.p, means: SHAPES.find((s) => s.value === k.value)?.description ?? '', ms: a.ms };
  }
  const list = statements(cut(b.title, 120), b.spec).slice(0, 20).map((x) => cut(x, 200));
  if (!list.length) return { doubts: [], checked: 0, ms: 0 };
  const a = await decide(who, 'facts', `Statements from a school figure called "${cut(b.title, 120)}".`, list.map((x, i) => ({ type: 'predicate', name: `f${i}`, instructions: `Is this correct, as taught in school? "${x}"` })));
  return { doubts: list.map((text, i) => ({ text, p: a.of(`f${i}`).p })).filter((x) => x.p < 0.6), checked: list.length, ms: a.ms };
});
