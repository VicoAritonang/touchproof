/**
 * The benchmark. Three ways to prepare the same figures, marked by the same blind examiner.
 *
 *   npx tsx bench/run.ts test 12     all held-out figures, 12 processes
 *   npx tsx bench/run.ts dev 12      other figures, for development
 *
 * straight  scale the picture to the page and swap print for braille
 * rulebook  the repair loop, judged by the BANA spacing rules
 * touch     the same loop, moves and budget, judged by the touch reader
 *
 * The examiner is a second network, trained apart from the reader, with fresh noise.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chance, sit } from '../src/core/exam';
import type { Figure } from '../src/core/figure';
import { FINGERS } from '../src/core/finger';
import { GALLERY } from '../src/core/gallery';
import { randomFigure } from '../src/core/generate';
import { lint } from '../src/core/lint';
import { EXAMINER, READER } from '../src/core/nets';
import { repair, ruleVerdict, touchVerdict, type Judge } from '../src/core/repair';

const ROUNDS = 8, TRIES = 10, SITTINGS = 3;
// Earlier test sets started at 5001 (first-run.json) and 6001 (second-run.json). Each showed something to fix, so the changed code got new figures.
const SETS = { test: { from: 7001, count: 25 }, dev: { from: 101, count: 10 } } as const;
const FAMILIES = ['diagram', 'chart', 'network'] as const;
export const METHODS = ['straight', 'rulebook', 'touch'] as const;
export interface Row { figure: string; family: string; gallery: boolean; method: (typeof METHODS)[number]; expert: number; novice: number; chance: number; questions: number; rules: number; rounds: number }

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const out = new URL('./out/', import.meta.url);

function grade(f: Figure) {
  const share = (who: 'expert' | 'novice') => mean(Array.from({ length: SITTINGS }, (_, k) => { const m = sit(f, EXAMINER, FINGERS[who], 70001 + k * 13 + (who === 'novice' ? 5 : 0)).marks; return m.filter((x) => x.right).length / m.length; }));
  return { expert: share('expert'), novice: share('novice') };
}

async function work(set: keyof typeof SETS, shard: number, shards: number) {
  const { from, count } = SETS[set];
  const list: { f: Figure; gallery: boolean }[] = FAMILIES.flatMap((fam) => Array.from({ length: count }, (_, i) => ({ f: randomFigure(fam, from + i), gallery: false })));
  if (set === 'test') list.push(...GALLERY.map((f) => ({ f, gallery: true })));
  const rows: Row[] = [], repaired: Figure[] = [];
  const judges: Record<string, Judge> = { rulebook: (fs) => fs.map(ruleVerdict), touch: (fs, k) => fs.map((f) => touchVerdict(f, READER, k)) };
  for (let i = shard; i < list.length; i += shards) {
    const { f, gallery } = list[i];
    for (const method of METHODS) {
      let end = f, rounds = 0;
      if (method !== 'straight') for await (const r of repair(f, judges[method], { rounds: ROUNDS, tries: TRIES, seed: 7 })) { end = r.figure; rounds = r.round; }
      rows.push({ figure: f.id, family: f.family, gallery, method, ...grade(end), chance: mean(f.questions.map((q) => chance(f, q))), questions: f.questions.length, rules: lint(end).length, rounds });
      if (gallery && method === 'touch') repaired.push(end);
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(`${set}-${shard}.json`, out), JSON.stringify({ rows, repaired }));
}

/** 95% interval by resampling whole figures, because questions on one figure are not independent. */
function interval(values: number[]): [number, number] {
  let s = 1;
  const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const means = Array.from({ length: 4000 }, () => mean(values.map(() => values[Math.floor(rand() * values.length)]))).sort((a, b) => a - b);
  return [means[100], means[3899]];
}

export function summarise(rows: Row[]) {
  const random = rows.filter((r) => !r.gallery), pick = (m: string, fam?: string) => random.filter((r) => r.method === m && (!fam || r.family === fam));
  const block = (fam?: string) => Object.fromEntries(METHODS.map((m) => { const r = pick(m, fam); return [m, { figures: r.length, expert: mean(r.map((x) => x.expert)), expertCI: interval(r.map((x) => x.expert)), novice: mean(r.map((x) => x.novice)), noviceCI: interval(r.map((x) => x.novice)), rules: mean(r.map((x) => x.rules)), chance: mean(r.map((x) => x.chance)) }]; }));
  const gain = (a: string, b: string, who: 'expert' | 'novice') => { const A = pick(a), B = pick(b), d = A.map((x) => x[who] - B.find((y) => y.figure === x.figure)![who]); return { mean: mean(d), ci: interval(d), better: d.filter((v) => v > 1e-9).length, same: d.filter((v) => Math.abs(v) <= 1e-9).length, worse: d.filter((v) => v < -1e-9).length }; };
  return {
    all: block(), families: Object.fromEntries(FAMILIES.map((f) => [f, block(f)])),
    gains: { touchOverStraight: { expert: gain('touch', 'straight', 'expert'), novice: gain('touch', 'straight', 'novice') }, touchOverRulebook: { expert: gain('touch', 'rulebook', 'expert'), novice: gain('touch', 'rulebook', 'novice') } },
    gallery: rows.filter((r) => r.gallery),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [set, shards, shard] = [process.argv[2] as keyof typeof SETS, +process.argv[3], process.argv[4]];
  if (shard !== undefined) await work(set, +shard, shards);
  else {
    const t0 = Date.now();
    await Promise.all(Array.from({ length: shards }, (_, i) => new Promise<void>((done, fail) => spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), set, String(shards), String(i)], { stdio: 'inherit' }).on('exit', (c) => (c ? fail(new Error(`shard ${i} failed`)) : done())))));
    const parts = Array.from({ length: shards }, (_, i) => JSON.parse(readFileSync(new URL(`${set}-${i}.json`, out), 'utf8')) as { rows: Row[]; repaired: Figure[] });
    const rows = parts.flatMap((p) => p.rows), s = summarise(rows);
    writeFileSync(set === 'test' ? new URL('./results.json', import.meta.url) : new URL(`${set}.json`, out), JSON.stringify({ settings: { set, rounds: ROUNDS, tries: TRIES, sittings: SITTINGS }, summary: s, rows }, null, 1));
    if (set === 'test') {
      writeFileSync(new URL('../src/data/results.json', import.meta.url), JSON.stringify({ settings: { rounds: ROUNDS, tries: TRIES, sittings: SITTINGS, perFamily: SETS.test.count }, ...s }, null, 1));
      const order = GALLERY.map((f) => f.id);
      writeFileSync(new URL('../src/data/repaired.json', import.meta.url), JSON.stringify({ figures: parts.flatMap((p) => p.repaired).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) }));
    }
    const pc = (v: number) => (100 * v).toFixed(1).padStart(5);
    for (const [name, b] of [['all', s.all], ...Object.entries(s.families)] as [string, typeof s.all][]) for (const m of METHODS) console.log(name.padEnd(8), m.padEnd(9), 'practised', pc(b[m].expert), b[m].expertCI.map(pc).join('-'), ' beginner', pc(b[m].novice), ' rules broken', b[m].rules.toFixed(1), ' chance', pc(b[m].chance));
    console.log('touch over rulebook', JSON.stringify(s.gains.touchOverRulebook));
    for (const g of s.gallery) console.log(g.figure.padEnd(9), g.method.padEnd(9), pc(g.expert), pc(g.novice), 'rules', g.rules);
    console.log(((Date.now() - t0) / 1000).toFixed(0), 's');
  }
}
