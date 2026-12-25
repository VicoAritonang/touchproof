/**
 * Writes training data for the touch networks. Every page is generated, so the labels are exact.
 * Seeds start at 1,000,000. The benchmark uses seeds below 100,000 and never overlaps.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { ALPHABET, CELL, DOT, DOT_RADIUS, cellOf, dotOffset } from '../src/core/braille';
import { MM, TEXTURES, brailleBox, classMap, heightMap, type Drawing } from '../src/core/drawing';
import { compile, PAGE, type Figure } from '../src/core/figure';
import { blur, sweep, touch, FINGERS, CELL_H, CELL_W } from '../src/core/finger';
import { randomFigure, codes } from '../src/core/generate';
import { propose } from '../src/core/repair';
import { blob, boxCenter, type Box, type Pt } from '../src/core/geom';
import { between, pick, rng, type Rng } from '../src/core/rng';

const [which, pages, cells, seed0] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5]];
const out = new URL(`./data/${which}/`, import.meta.url);
mkdirSync(out, { recursive: true });

/** Shapes, lines and braille thrown together, including far too close together. */
function soup(r: Rng): Drawing {
  const d: Drawing = { w: PAGE, h: PAGE, strong: [], thin: [], fills: [], braille: [] };
  const at = (): Pt => [between(r, 0, PAGE), between(r, 0, PAGE)];
  for (let i = 0; i < 9; i++) {
    const c = at(), a = between(r, 3, 32), poly = r() < 0.7 ? blob(c[0], c[1], a * between(r, 0.6, 1.5), a, between(r, 0, 0.15), r() * 6, r() * 3)
      : [[c[0], c[1]], [c[0] + a, c[1]], [c[0] + a, c[1] + 2 * a], [c[0], c[1] + 2 * a]] as Pt[];
    d.strong.push({ id: 's', pts: poly, closed: true });
    d.fills.push({ id: 's', poly, texture: r() < 0.75 ? pick(r, TEXTURES) : 'none', holes: [] });
  }
  for (let i = 0; i < 16; i++) {
    const a = at(), t = r() * 6.28, l = between(r, 5, 70), b: Pt = [a[0] + l * Math.cos(t), a[1] + l * Math.sin(t)];
    const kind = r() < 0.65 ? d.thin : d.strong;
    kind.push({ id: 'l', pts: [a, b] });
    if (r() < 0.35) { const g = between(r, 1.5, 6), n: Pt = [-Math.sin(t) * g, Math.cos(t) * g]; kind.push({ id: 'l', pts: [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]] }); }
  }
  for (let i = 0; i < 22; i++) {
    const b = { id: 'b', text: r() < 0.3 ? String(Math.floor(r() * 120)) : codes(r, 1)[0], at: at() };
    d.braille.push(b);
    if (r() < 0.6) lineBeside(r, d, brailleBox(b));
  }
  return d;
}

/** A tick, lead line or edge that starts beside some braille. The network must learn that a line end is not a dot. */
function lineBeside(r: Rng, d: Drawing, b: Box) {
  const g = between(r, 0.8, 6), t = r() < 0.4 ? pick(r, [0, Math.PI / 2, Math.PI, -Math.PI / 2]) : r() * 6.28, c = boxCenter(b);
  const w = (b.x1 - b.x0) / 2 + g, h = (b.y1 - b.y0) / 2 + g, k = Math.min(w / Math.max(1e-6, Math.abs(Math.cos(t))), h / Math.max(1e-6, Math.abs(Math.sin(t))));
  const p: Pt = [c[0] + k * Math.cos(t), c[1] + k * Math.sin(t)], l = r() < 0.5 ? between(r, 3, 9) : between(r, 9, 50), q = t + between(r, -0.5, 0.5);
  (r() < 0.85 ? d.thin : d.strong).push({ id: 'l', pts: [p, [p[0] + l * Math.cos(q), p[1] + l * Math.sin(q)]] });
}

/** Figures as they look before, during and after repairs. */
function reworked(r: Rng, f: Figure): Figure {
  for (let k = Math.floor(r() * 7); k > 0; k--) f = propose(f, [{ ids: [], at: [between(r, 20, 180), between(r, 20, 180)], why: '' }], r, 1)[0]?.figure ?? f;
  return f;
}

const N = Math.round(PAGE / 0.8), X = new Uint8Array(pages * N * N), Y = new Uint8Array(pages * N * N);
const SCALE = 160; // pressure is stored as a byte
for (let p = 0; p < pages; p++) {
  const r = rng(seed0 + p), family = pick(r, ['diagram', 'chart', 'network'] as const);
  const d = r() < 0.45 ? soup(r) : compile(reworked(r, randomFigure(family, seed0 + p)));
  const sigma = pick(r, [FINGERS.expert.sigma, FINGERS.expert.sigma, FINGERS.novice.sigma, between(r, FINGERS.expert.sigma, FINGERS.novice.sigma)]);
  const s = sweep(blur(heightMap(d), sigma), 0, r);
  for (let i = 0; i < N * N; i++) X[p * N * N + i] = Math.min(255, Math.round(s.data[i] * SCALE));
  Y.set(classMap(d).data, p * N * N);
}

const S = CELL_W * CELL_H, CX = new Uint8Array(cells * S), CY = new Uint8Array(cells * 6);
for (let i = 0; i < cells; i++) {
  const r = rng(seed0 + 5e6 + i), ch = pick(r, ALPHABET), up = cellOf(ch);
  // A 32 mm scrap of paper with the cell in the middle, its neighbours, and sometimes a line nearby.
  const o: Pt = [15 - DOT / 2, 16 - DOT];
  const d: Drawing = { w: 32, h: 32, strong: [], thin: [], fills: [], braille: [] };
  const none = r() < 0.18; // no cell here at all, only lines or bare paper
  if (none) {
    for (let k = Math.floor(r() * 3); k > 0; k--) { const p: Pt = [between(r, 11, 19), between(r, 11, 21)], t = r() < 0.5 ? pick(r, [0, Math.PI / 2, Math.PI, -Math.PI / 2]) : r() * 6.28, l = between(r, 3, 24); (r() < 0.8 ? d.thin : d.strong).push({ id: 'l', pts: [p, [p[0] + l * Math.cos(t), p[1] + l * Math.sin(t)]] }); }
  } else if (r() < 0.3) lineBeside(r, d, { x0: o[0] - DOT_RADIUS, y0: o[1] - DOT_RADIUS, x1: o[0] + DOT + DOT_RADIUS, y1: o[1] + 2 * DOT + DOT_RADIUS });
  else if (r() < 0.4) {
    const t = r() * 6.28, g = between(r, 1.2, 9), n: Pt = [Math.cos(t), Math.sin(t)], c: Pt = [15 + n[0] * (g + Math.abs(n[0]) * DOT / 2 + Math.abs(n[1]) * DOT), 16 + n[1] * (g + Math.abs(n[0]) * DOT / 2 + Math.abs(n[1]) * DOT)];
    (r() < 0.5 ? d.thin : d.strong).push({ id: 'l', pts: [[c[0] - n[1] * 20, c[1] + n[0] * 20], [c[0] + n[1] * 20, c[1] - n[0] * 20]] });
  }
  const h = heightMap(d);
  const cell = (c: boolean[], x: number) => c.forEach((u, k) => {
    if (!u) return;
    const [dx, dy] = dotOffset(k), px = x + dx, py = o[1] + dy;
    for (let y = Math.floor((py - 1.2) / MM); y <= (py + 1.2) / MM; y++) for (let q = Math.floor((px - 1.2) / MM); q <= (px + 1.2) / MM; q++) {
      const v = Math.max(0, Math.min(1, (DOT_RADIUS + MM / 2 - Math.hypot((q + 0.5) * MM - px, (y + 0.5) * MM - py)) / MM)), j = y * h.w + q;
      if (y >= 0 && q >= 0 && q < h.w && y < h.h && v > h.data[j]) h.data[j] = v;
    }
  });
  if (!none) cell(up, o[0]);
  if (r() < 0.65) cell(cellOf(pick(r, ALPHABET)), o[0] - CELL);
  if (r() < 0.65) cell(cellOf(pick(r, ALPHABET)), o[0] + CELL);
  const sigma = pick(r, [FINGERS.expert.sigma, FINGERS.expert.sigma, FINGERS.novice.sigma, between(r, FINGERS.expert.sigma, FINGERS.novice.sigma)]);
  const t = touch(blur(h, sigma), 15 + between(r, -0.75, 0.75), 16 + between(r, -0.75, 0.75), 0, r);
  for (let k = 0; k < S; k++) CX[i * S + k] = Math.min(255, Math.round(t[k] * SCALE));
  up.forEach((u, k) => { CY[i * 6 + k] = +(u && !none); });
}
for (const [n, a] of Object.entries({ x: X, y: Y, cx: CX, cy: CY })) writeFileSync(new URL(`${n}.bin`, out), a);
writeFileSync(new URL('meta.json', out), JSON.stringify({ pages, cells, n: N, scale: SCALE, cw: CELL_W, ch: CELL_H, noise: FINGERS.expert.noise }));
console.log(which, pages, 'pages', cells, 'cells');
