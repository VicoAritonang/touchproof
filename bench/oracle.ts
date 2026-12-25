/** Checks the reader's reasoning on its own, by giving it perfect perception in place of the network. */
import { toCells } from '../src/core/braille';
import { K, TAXEL, brailleBox, classMap } from '../src/core/drawing';
import { mark, codeFor } from '../src/core/exam';
import { compile, type Figure } from '../src/core/figure';
import { grow } from '../src/core/geom';
import { randomFigure } from '../src/core/generate';
import { answer, type Felt } from '../src/core/reader';
import { lint } from '../src/core/lint';

export function perfectFelt(f: Figure): Felt {
  const d = compile(f), c = classMap(d), probs = new Float32Array(c.data.length * K);
  c.data.forEach((k, i) => { probs[i * K + k] = 1; });
  return {
    w: c.w, h: c.h, mm: TAXEL, probs, klass: c.data, skin: { w: 1, h: 1, mm: 1, data: new Float32Array(1) },
    labels: d.braille.map((b) => ({ box: grow(brailleBox(b), 0.6), cells: toCells(b.text).map((x) => Float32Array.from(x, (u) => (u ? 0.99 : 0.01))), text: b.text, confidence: 1 })),
  };
}
if (process.argv[1].includes('oracle')) for (const fam of ['diagram', 'chart', 'network'] as const) {
  let ok = 0, n = 0, v = 0; const why: Record<string, number> = {};
  for (let s = 1; s <= 40; s++) {
    const f = randomFigure(fam, s), felt = perfectFelt(f);
    v += lint(f).length;
    for (const q of f.questions) { const m = mark(f, q, answer(felt, q, codeFor(f, q))); n++; if (m.right) ok++; else { const k = `${q.kind}: ${m.answer.trouble?.why ?? `said ${m.said === 'empty paper' ? 'empty' : 'other'}`}`; why[k] = (why[k] ?? 0) + 1; } }
  }
  console.log(fam, `${ok}/${n} = ${(100 * ok / n).toFixed(1)}%`, 'rule violations per figure', (v / 40).toFixed(1), why);
}
if (process.argv[1].includes('oracle')) { const { GALLERY } = await import('../src/core/gallery'); for (const f of GALLERY) { const felt = perfectFelt(f); const m = f.questions.map((q) => mark(f, q, answer(felt, q, codeFor(f, q)))); console.log(f.id.padEnd(9), m.filter((x) => x.right).length + '/' + m.length, 'rules', lint(f).length, m.filter((x) => !x.right).map((x) => `${x.expected} -> ${x.said}`).join('; ')); } }
