/** Development aid: how a network does on fresh figures and on the gallery, and why it fails. */
import { sit } from '../src/core/exam';
import { compile, type Figure } from '../src/core/figure';
import { FINGERS } from '../src/core/finger';
import { GALLERY } from '../src/core/gallery';
import { randomFigure } from '../src/core/generate';
import { brailleBox } from '../src/core/drawing';
import { boxCenter, dist } from '../src/core/geom';
import { EXAMINER, READER } from '../src/core/nets';
import { repair, ruleVerdict } from '../src/core/repair';

const net = process.argv[2] === 'examiner' ? EXAMINER : READER, count = +(process.argv[3] ?? 10);
const sets: [string, Figure[]][] = [...(['diagram', 'chart', 'network'] as const).map((f): [string, Figure[]] => [f, Array.from({ length: count }, (_, i) => randomFigure(f, 101 + i))]), ['gallery', [...GALLERY]]];
// With a third argument the figures are first repaired by the rulebook, which needs no network.
if (process.argv[4]) for (const [, list] of sets) for (let i = 0; i < list.length; i++) for await (const r of repair(list[i], (fs) => fs.map(ruleVerdict), { rounds: 8, tries: 10, seed: 7 })) list[i] = r.figure;
for (const [name, list] of sets) for (const who of ['expert', 'novice'] as const) {
  let ok = 0, n = 0, found = 0, read = 0, labels = 0, extra = 0;
  const why: Record<string, number> = {};
  for (const f of list) {
    const s = sit(f, net, FINGERS[who], 9);
    for (const m of s.marks) { n++; if (m.right) ok++; else { const k = `${m.question.kind}: ${m.answer.trouble?.why ?? (m.said === 'empty paper' ? 'empty' : 'other')}`; why[k] = (why[k] ?? 0) + 1; } }
    const truth = compile(f).braille;
    for (const b of truth) { labels++; const l = s.felt.labels.find((q) => dist(boxCenter(q.box), boxCenter(brailleBox(b))) < 2.5); if (l) { found++; if (l.text === b.text) read++; } }
    extra += s.felt.labels.length - truth.length;
  }
  console.log(name.padEnd(8), who, `${ok}/${n}`.padEnd(8), `${((100 * ok) / n).toFixed(0)}%`, `labels found ${found}/${labels} read ${read}`, 'extra', extra, JSON.stringify(why));
}
