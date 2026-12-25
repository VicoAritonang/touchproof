/**
 * Do letters that people mix up by touch also feel alike to our finger?
 *
 * The human data was not used anywhere else in this project: 24 fluent blind readers compared all pairs of
 * braille letters (bench/human-letters.json). For each of the 325 pairs we compare their error rate with
 * four measures that were fixed before we looked at the outcome:
 *
 *   dots    how many of the six dots differ. No touch model, the measure to beat.
 *   skin    how different the two letters feel after the skin blur, at the best alignment.
 *   network how likely the examiner finds letter B when it touches letter A, for each finger.
 *
 * The number is Spearman's rank correlation. Chance levels come from shuffling the letters (Mantel test).
 * Writes src/data/humans.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { DOT, cellOf, charScore } from '../src/core/braille';
import { heightMap } from '../src/core/drawing';
import { FINGERS, blur, pressure, touch } from '../src/core/finger';
import { EXAMINER } from '../src/core/nets';
import { between, rng, shuffle } from '../src/core/rng';

const L = 'abcdefghijklmnopqrstuvwxyz'.split(''), N = L.length;
const rows = (JSON.parse(readFileSync(new URL('./human-letters.json', import.meta.url), 'utf8')) as { rows: string[] }).rows.map((r) => r.split(' ').map(Number));
const pairs = L.flatMap((_, i) => L.slice(0, i).map((_, j) => [i, j] as const));
const errors = L.map((_, i) => L.map((_, j) => 1 - (i >= j ? rows[i][j] : rows[j][i])));

const at: [number, number] = [14.8, 13.6];
const skins = Object.fromEntries((['expert', 'novice'] as const).map((w) => [w, L.map((ch) => blur(heightMap({ w: 32, h: 32, strong: [], thin: [], fills: [], braille: [{ id: 'l', text: ch, at }] }), FINGERS[w].sigma))]));
const c = [at[0] + DOT / 2, at[1] + DOT];

/** Root mean square difference in pressure, with the second letter shifted by up to 0.8 mm to match best. */
function skinGap(who: 'expert' | 'novice', a: number, b: number): number {
  let best = Infinity;
  for (let dx = -0.8; dx <= 0.8; dx += 0.4) for (let dy = -0.8; dy <= 0.8; dy += 0.4) {
    let s = 0, n = 0;
    for (let y = -5; y <= 5; y += 0.5) for (let x = -4; x <= 4; x += 0.5) { s += (pressure(skins[who][a], c[0] + x, c[1] + y) - pressure(skins[who][b], c[0] + x + dx, c[1] + y + dy)) ** 2; n++; }
    best = Math.min(best, Math.sqrt(s / n));
  }
  return best;
}
function networkScores(who: 'expert' | 'novice', tries: number): number[][] {
  return L.map((_, a) => {
    const sum = new Float64Array(N), r = rng(640000 + a);
    for (let t = 0; t < tries; t++) { const p = EXAMINER.readCell(touch(skins[who][a], c[0] + between(r, -0.6, 0.6), c[1] + between(r, -0.6, 0.6), FINGERS[who].noise, r)); L.forEach((ch, b) => { sum[b] += charScore(ch, p) / tries; }); }
    return [...sum];
  });
}
const table = (f: (a: number, b: number) => number) => L.map((_, a) => L.map((_, b) => (a === b ? 0 : (f(a, b) + f(b, a)) / 2)));
const net = { expert: networkScores('expert', 300), novice: networkScores('novice', 300) };
const measures: Record<string, number[][]> = {
  dots: table((a, b) => -cellOf(L[a]).filter((v, i) => v !== cellOf(L[b])[i]).length),
  'skin, practised': table((a, b) => -skinGap('expert', a, b)),
  'skin, beginner': table((a, b) => -skinGap('novice', a, b)),
  'network, practised': table((a, b) => net.expert[a][b]),
  'network, beginner': table((a, b) => net.novice[a][b]),
};

const rank = (v: number[]) => { const o = v.map((_, i) => i).sort((a, b) => v[a] - v[b]), out = new Array<number>(v.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && v[o[j + 1]] === v[o[i]]) j++; for (let k = i; k <= j; k++) out[o[k]] = (i + j) / 2; i = j + 1; } return out; };
const pearson = (a: number[], b: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length, n = b.reduce((x, y) => x + y, 0) / b.length; let s = 0, p = 0, q = 0; for (let i = 0; i < a.length; i++) { s += (a[i] - m) * (b[i] - n); p += (a[i] - m) ** 2; q += (b[i] - n) ** 2; } return s / Math.sqrt(p * q); };
const human = rank(pairs.map(([i, j]) => errors[i][j]));
const out = Object.fromEntries(Object.entries(measures).map(([name, m]) => {
  const rho = pearson(human, rank(pairs.map(([i, j]) => m[i][j]))), r = rng(5);
  let above = 0;
  for (let k = 0; k < 2000; k++) { const p = shuffle(r, L.map((_, i) => i)); if (pearson(human, rank(pairs.map(([i, j]) => m[p[i]][p[j]]))) >= rho) above++; }
  return [name, { rho, p: (above + 1) / 2001 }];
}));
writeFileSync(new URL('../src/data/humans.json', import.meta.url), JSON.stringify({ pairs: pairs.length, readers: 24, measures: out }, null, 1) + '\n');
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(20), 'rho', v.rho.toFixed(3), 'p', v.p.toFixed(4));
const top = (m: number[][]) => [...pairs].sort((a, b) => m[b[0]][b[1]] - m[a[0]][a[1]]).slice(0, 12).map(([i, j]) => L[j] + L[i]).join(' ');
console.log('people mix up  ', top(errors)); for (const k of Object.keys(measures)) console.log(k.padEnd(20), top(measures[k]));
