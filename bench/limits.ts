/**
 * Where does braille stop being readable? A raised line is placed at growing distances from a label, and the
 * examiner reads the label. It was trained with lines at many distances and was never told about the 3 mm rule.
 * Writes src/data/limits.json.
 */
import { writeFileSync } from 'node:fs';
import { DOT, DOT_RADIUS, fromCells } from '../src/core/braille';
import { STRONG_W, heightMap, type Drawing } from '../src/core/drawing';
import { FINGERS, blur, touch } from '../src/core/finger';
import { codes } from '../src/core/generate';
import { EXAMINER } from '../src/core/nets';
import { between, rng } from '../src/core/rng';

const who = ['expert', 'novice'] as const;

/** Share of two-letter labels read correctly when a line runs beside them, `gap` mm from the nearest dot. */
function besideLine(finger: (typeof who)[number], gap: number, n: number) {
  let ok = 0;
  const f = FINGERS[finger];
  for (let i = 0; i < n; i++) {
    const r = rng(810000 + i), text = codes(r, 1)[0], at: [number, number] = [16, 16], under = i % 2 === 0;
    const d: Drawing = { w: 40, h: 40, strong: [], thin: [], fills: [], braille: [{ id: 'l', text, at }] };
    const y = at[1] + 2 * DOT + DOT_RADIUS + gap + STRONG_W / 2, y2 = at[1] - DOT_RADIUS - gap - STRONG_W / 2;
    if (Number.isFinite(gap)) d.strong.push({ id: 's', pts: under ? [[4, y], [36, y]] : [[4, y2], [36, y2]] });
    const skin = blur(heightMap(d), f.sigma);
    const cells = [0, 1].map((c) => EXAMINER.readCell(touch(skin, at[0] + c * 6.22 + DOT / 2 + between(r, -0.4, 0.4), at[1] + DOT + between(r, -0.4, 0.4), f.noise, r)));
    if (fromCells(cells).text === text) ok++;
  }
  return ok / n;
}

const gaps = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6], N = 1500;
const out = {
  samples: N,
  alone: Object.fromEntries(who.map((w) => [w, besideLine(w, Infinity, N)])),
  braille: gaps.map((gap) => ({ gap, ...Object.fromEntries(who.map((w) => [w, besideLine(w, gap, N)])) })),
};
writeFileSync(new URL('../src/data/limits.json', import.meta.url), JSON.stringify(out, null, 1));
const pc = (v: number) => (100 * v).toFixed(1).padStart(6);
console.log('label alone         ', pc(out.alone.expert), pc(out.alone.novice));
for (const b of out.braille as { gap: number; expert: number; novice: number }[]) console.log('label, line at', String(b.gap).padEnd(4), 'mm', pc(b.expert), pc(b.novice));
