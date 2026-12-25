import { describe, expect, it } from 'vitest';
import { tidy } from '../src/ui/words';
import { cellOf, dotsFor, fromCells, toCells } from '../src/core/braille';
import { heightMap } from '../src/core/drawing';
import { mark } from '../src/core/exam';
import { toBrf, toPins, toStl, toSvg } from '../src/core/exports';
import { compile, type Figure } from '../src/core/figure';
import { FINGERS, blur, pressure } from '../src/core/finger';
import { GALLERY } from '../src/core/gallery';
import { randomFigure } from '../src/core/generate';
import { lint } from '../src/core/lint';
import { propose, repair, ruleVerdict } from '../src/core/repair';
import { area } from '../src/core/geom';
import { rng } from '../src/core/rng';
import { flood, outline, samePart, silhouette, toDiagram } from '../src/core/tracing';

const FAMILIES = ['diagram', 'chart', 'network'] as const;
const all = (): Figure[] => [...GALLERY, ...FAMILIES.flatMap((f) => [1, 2, 3, 4].map((s) => randomFigure(f, s)))];

/** What a figure says, ignoring how it is laid out. Repairs must never change this. */
const meaning = (f: Figure) => JSON.stringify(
  f.family === 'diagram' ? f.parts.map((p) => [p.id, p.name, p.code]) : f.family === 'chart' ? [f.bars, f.max, f.unit] : [f.nodes.map((n) => [n.id, n.name, n.code]), f.links]);

describe('braille', () => {
  it('writes and reads back letters and numbers', () => {
    for (const t of ['nu', 'cm', 'za', '0', '25', '100']) expect(fromCells(toCells(t).map((c) => c.map((u) => (u ? 0.98 : 0.02)))).text).toBe(t);
  });
  it('uses the standard cell for known letters', () => {
    expect(cellOf('a')).toEqual([true, false, false, false, false, false]);
    expect(cellOf('w')).toEqual([false, true, false, true, true, true]);
    expect(dotsFor('b', [10, 10])).toEqual([[10, 10], [10, 12.34]]);
  });
});

describe('finger', () => {
  it('keeps the amount of pressure when it blurs', () => {
    const g = heightMap(compile(randomFigure('network', 3))), s = blur(g, FINGERS.expert.sigma);
    const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    expect(sum(s.data) / sum(g.data)).toBeCloseTo(1, 2);
  });
  it('feels a wide gap between two ridges but not a narrow one', () => {
    const dip = (gap: number) => {
      const d = { w: 40, h: 40, strong: [{ id: 'a', pts: [[10, 5], [10, 35]] as [number, number][] }, { id: 'b', pts: [[10 + 1.5 + gap, 5], [10 + 1.5 + gap, 35]] as [number, number][] }], thin: [], fills: [], braille: [] };
      const s = blur(heightMap(d), FINGERS.expert.sigma);
      return pressure(s, 10, 20) - pressure(s, 10.75 + gap / 2, 20);
    };
    expect(dip(0.4)).toBeLessThan(0.05);
    expect(dip(3)).toBeGreaterThan(0.4);
  });
});

describe('repair moves', () => {
  it('never change a name, a value or a link', () => {
    for (const f of all()) {
      const t = [{ ids: f.family === 'diagram' ? [f.parts[1].id] : [], at: [100, 100] as [number, number], why: '' }];
      let g = f;
      for (let k = 0; k < 6; k++) for (const m of propose(g, t, rng(k), 6)) { expect(meaning(m.figure)).toBe(meaning(f)); if (k % 2) g = m.figure; }
      expect(meaning(g)).toBe(meaning(f));
    }
  });
  it('do not touch the original figure', () => {
    const f = randomFigure('diagram', 9), before = JSON.stringify(f);
    propose(f, [{ ids: ['p1'], at: [100, 100], why: '' }], rng(1), 12);
    expect(JSON.stringify(f)).toBe(before);
  });
  it('lower the number of broken rules when judged by the rulebook', async () => {
    const f = randomFigure('chart', 2), run = repair(f, (fs) => fs.map(ruleVerdict), { rounds: 6, tries: 10, seed: 1 });
    let last = f;
    for await (const r of run) last = r.figure;
    expect(lint(last).length).toBeLessThan(lint(f).length);
  });
});

describe('marking', () => {
  it('accepts the right spot and refuses the wrong one', () => {
    const f = GALLERY[0], q = f.questions.find((x) => 'target' in x && x.target === 'p1')!;
    expect(mark(f, q, { ok: true, point: [94, 94], path: [] }).right).toBe(false); // that spot is the nucleolus
    expect(mark(f, q, { ok: true, point: [80, 94], path: [] }).right).toBe(true);
    expect(mark(f, q, { ok: true, point: [5, 5], path: [] }).said).toBe('empty paper');
  });
});

describe('exports', () => {
  it('writes an SVG at true size', () => {
    for (const f of all()) { const s = toSvg(f); expect(s).toContain('width="200mm"'); expect(s).not.toContain('NaN'); }
  });
  it('writes a closed STL: every edge is shared by exactly two triangles', () => {
    const b = toStl(GALLERY[0]), v = new DataView(b), n = v.getUint32(80, true);
    expect(b.byteLength).toBe(84 + 50 * n);
    const edges = new Map<string, number>();
    const pt = (o: number) => [0, 4, 8].map((k) => v.getFloat32(o + k, true).toFixed(3)).join(',');
    // A strip along one side is enough to catch a gap, and quicker than half a million triangles.
    let closed = 0;
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50, p = [pt(o + 12), pt(o + 24), pt(o + 36)];
      if (!p.every((q) => +q.split(',')[0] < 0.9 || q.endsWith(',0.000'))) continue;
      for (let k = 0; k < 3; k++) { const e = [p[k], p[(k + 1) % 3]].sort().join('|'); edges.set(e, (edges.get(e) ?? 0) + 1); }
    }
    for (const [e, c] of edges) if (e.split('|').every((q) => q.startsWith('0.000,') && !q.endsWith(',0.000'))) { expect(c).toBe(2); closed++; }
    expect(closed).toBeGreaterThan(400);
  });
  it('makes a pin preview and a braille key', () => {
    expect(toPins(GALLERY[0], 60, 40).reduce((a, b) => a + b, 0)).toBeGreaterThan(100);
    expect(toBrf(GALLERY[0])).toContain('NU  NUCLEUS');
    for (const l of toBrf(GALLERY[3]).split('\r\n')) expect(l.length).toBeLessThanOrEqual(40);
  });
});

describe('tracing a picture', () => {
  it('finds a coloured disc and turns it into a labelled part', () => {
    const w = 120, h = 100, data = new Uint8ClampedArray(w * h * 4).fill(255);
    const disc = (cx: number, cy: number, r: number, c: number[]) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - cx, y - cy) < r) c.forEach((v, k) => { data[(y * w + x) * 4 + k] = v; }); };
    disc(60, 50, 40, [200, 80, 60]); disc(70, 50, 12, [40, 90, 200]);
    const pic = { w, h, data }, whole = outline(silhouette(pic, 26), w, h)!, part = outline(flood(pic, 70, 50, 26), w, h)!;
    expect(Math.abs(area(whole) / (Math.PI * 1600) - 1)).toBeLessThan(0.05);
    expect(Math.abs(area(part) / (Math.PI * 144) - 1)).toBeLessThan(0.1);
    const f = toDiagram('Test', [{ name: 'red disc', px: whole }, { name: 'red spot', px: part }]);
    expect(f.parts.map((p) => p.code)).toEqual(['re', 'rs']);
    expect(f.parts.every((p) => p.label && p.poly.every((q) => q[0] > 0 && q[0] < 200))).toBe(true);
  });
});
it('describes only the last texture a fix gives a part', () => {
  expect(tidy('Move the label for nucleolus. Fill nucleolus with diagonal. Leave nucleolus smooth inside')).toBe('Move the label for nucleolus. Leave nucleolus smooth inside');
  expect(tidy('Fill nucleus with dots. Leave nucleolus smooth inside')).toBe('Fill nucleus with dots. Leave nucleolus smooth inside');
});
it('never prints an axis number that braille would change', () => {
  let looked = 0;
  const check = (f: Figure) => { for (const b of compile(f).braille) { expect(b.text).toMatch(/^[a-z0-9]+$/); looked++; } };
  const charts = [GALLERY.find((g) => g.id === 'gravity')!, ...Array.from({ length: 12 }, (_, i) => randomFigure('chart', 101 + i))];
  for (const [i, chart] of charts.entries()) {
    let f = chart;
    check(f);
    for (let k = 0; k < 4; k++) { const moves = propose(f, [{ ids: [], at: [100, 100], why: '' }], rng(31 * i + k), 10); moves.forEach((m) => check(m.figure)); f = moves[0]?.figure ?? f; }
  }
  expect(looked).toBeGreaterThan(1000);
});
it('never adds a lead line that crosses another or runs through another part', () => {
  const bad = (f: Figure) => lint(f).filter((v) => v.rule === 'Lead lines cross' || v.rule === 'Lead line runs through another part').length;
  const figures = [...GALLERY.filter((g) => g.family === 'diagram'), ...Array.from({ length: 6 }, (_, i) => randomFigure('diagram', 101 + i))];
  for (const [i, f] of figures.entries()) for (const m of propose(f, [{ ids: [f.family === 'diagram' ? f.parts[1].id : ''], at: [100, 100], why: '' }], rng(i), 20)) expect(bad(m.figure)).toBeLessThanOrEqual(bad(f));
});
it('notices when the same part of a picture is clicked twice', () => {
  const w = 120, h = 120, data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 60, y - 60), i = (y * w + x) * 4; if (r < 50) data.set(r < 25 ? [240, 180, 50, 255] : [120, 90, 60, 255], i); }
  const pic = { w, h, data }, at = (x: number) => outline(flood(pic, x, 60, 26), w, h)!;
  expect(samePart(at(60), at(45))).toBe(true);
  expect(samePart(at(60), at(20))).toBe(false);
  expect(samePart(outline(silhouette(pic, 26), w, h)!, at(20))).toBe(true);
});
