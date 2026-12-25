import { SPEC, type LessonCard, type LessonPlan, type Spec } from '../shared/protocol.js';
import { known, room } from '../server/db.js';
import { guarded } from '../server/http.js';
import { decide, draft, type Question } from '../server/openai.js';
import { LESSON, PRACTICE } from '../server/prompts.js';
import { statements } from '../server/facts.js';

export const config = { maxDuration: 60 };
interface Draft { title: string; visuals: { title: string; shows: string; spec: Spec; words: string }[] }
const s = { type: 'string' };
const PLAN = { type: 'object', additionalProperties: false, required: ['title', 'visuals'], properties: { title: s, visuals: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'shows', 'spec', 'words'], properties: { title: s, shows: s, spec: SPEC, words: s } } } } };
const ASK = { type: 'object', additionalProperties: false, required: ['questions'], properties: { questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['part', 'ask', 'answer'], properties: { part: s, ask: s, answer: s } } } } };

type Body = { kind: 'plan'; text: string; student: string } | { kind: 'questions'; title: string; parts: string[]; language: string };

export const POST = (req: Request) => guarded<Body>(req, async (who, b) => {
  await Promise.all([room(who), known(who.visitor)]);
  if (b.kind === 'questions') {
    const parts = b.parts.slice(0, 9).map((p) => String(p).slice(0, 60));
    const d = await draft<{ questions: { part: string; ask: string; answer: string }[] }>(who, 'practice questions', PRACTICE, `Figure: ${String(b.title).slice(0, 120)}\nParts: ${parts.join(', ')}\nLanguage: ${String(b.language).slice(0, 20)}\nWrite one question for each part, at most 7.`, ASK, 900);
    return { questions: d.value.questions.filter((q) => parts.includes(q.part)) };
  }
  const t0 = performance.now(), text = String(b.text).slice(0, 6000);
  const d = await draft<Draft>(who, 'lesson', LESSON, `Student: ${String(b.student).slice(0, 300) || 'not described'}\n\nLesson text:\n${text}`, PLAN, 2600);
  const visuals = d.value.visuals.slice(0, 5);
  if (!visuals.length) return { title: d.value.title, cards: [], ms: Math.round(performance.now() - t0), usd: d.usd } satisfies LessonPlan;

  // One request answers every question about every visual. BANA's planning guidance asks the same things.
  const facts = visuals.map((v) => statements(v.title, v.spec).slice(0, 12));
  const questions: Question[] = visuals.flatMap((v, i): Question[] => [
    { type: 'predicate', name: `space ${i}`, instructions: `Visual "${v.title}": does the student need its shapes, positions, order, amounts or connections to understand the lesson?` },
    { type: 'predicate', name: `words ${i}`, instructions: `Visual "${v.title}": would one or two spoken sentences give a blind student everything this visual shows?` },
    { type: 'predicate', name: `repeats ${i}`, instructions: `Visual "${v.title}": is it only decoration, or does it repeat what the lesson text already says in full?` },
    ...facts[i].map((f, k): Question => ({ type: 'predicate', name: `fact ${i} ${k}`, instructions: `Is this correct, as taught in school or as given in the lesson text? "${f}"` })),
  ]);
  const a = await decide(who, 'lesson', [{ role: 'user', content: [{ type: 'input_text', text: `Lesson text:\n${text}` }, { type: 'input_json', data: { visuals: visuals.map(({ title, shows }) => ({ title, shows })) } }] }], questions);
  const cards = visuals.map((v, i): LessonCard => {
    const p = (n: string) => a.of(`${n} ${i}`).p;
    const verdict = p('repeats') > 0.8 && p('space') < 0.5 ? 'skip' : p('words') > p('space') ? 'words' : 'touch';
    return { title: v.title, shows: v.shows, verdict, words: v.words, spec: verdict === 'touch' ? v.spec : null, scores: ['space', 'words', 'repeats'].map((n) => ({ name: n, value: p(n) >= 0.5 ? 'yes' : 'no', p: p(n) })), doubts: verdict !== 'touch' ? [] : facts[i].map((f, k) => ({ text: f, p: a.of(`fact ${i} ${k}`).p })).filter((x) => x.p < 0.6) };
  });
  return { title: d.value.title, cards, ms: Math.round(performance.now() - t0), usd: d.usd + a.usd } satisfies LessonPlan;
});
