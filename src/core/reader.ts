import { CELL, DOT, charScore, fromCells, toCells } from './braille';
import { CLASSES, K, heightMap, type Drawing, type Grid } from './drawing';
import type { Question } from './figure';
import { blur, sweep, touch, type Finger } from './finger';
import { boxCenter, dist, grow, pointBoxGap, type Box, type Pt } from './geom';
import type { TouchNet } from './net';
import { rng } from './rng';

/**
 * The touch-only reader.
 *
 * It receives pressure on a simulated fingertip and nothing else: not the drawing, not the image, not
 * the names of the parts. First it sweeps the page and builds a map of what it felt. Then it answers by
 * moving along that map: find the braille, follow the line, put a finger on the spot.
 */
export interface FeltLabel { box: Box; cells: Float32Array[]; text: string; confidence: number }
export interface Felt { w: number; h: number; mm: number; probs: Float32Array; klass: Uint8Array; labels: FeltLabel[]; skin: Grid }

const THIN = CLASSES.indexOf('thin'), STRONG = CLASSES.indexOf('strong'), BRAILLE = CLASSES.indexOf('braille');

export function feelPage(d: Drawing, finger: Finger, net: TouchNet, seed: number): Felt {
  const r = rng(seed);
  const skin = blur(heightMap(d), finger.sigma);
  const taxels = sweep(skin, finger.noise, r);
  const { w, h, mm } = taxels;
  const probs = net.feel(taxels.data, w, h, K);
  const klass = new Uint8Array(w * h);
  for (let i = 0; i < klass.length; i++) { let b = 0; for (let k = 1; k < K; k++) if (probs[i * K + k] > probs[i * K + b]) b = k; klass[i] = b; }
  const felt: Felt = { w, h, mm, probs, klass, labels: [], skin };
  felt.labels = findBraille(felt).map((box) => readLabel(skin, finger, net, box, r));
  return felt;
}

const ROW = 2 * DOT + 4.4; // height of one row of felt dots, mm: the dots, their blur, and one taxel of rounding

/** Groups felt dots into labels, using only the known spacing of braille. */
function findBraille(f: Felt): Box[] {
  const { w, h, mm } = f, seen = new Uint8Array(w * h);
  const dot = (i: number) => f.klass[i] === BRAILLE;
  const groups: Box[] = [];
  for (let i = 0; i < seen.length; i++) {
    if (!dot(i) || seen[i]) continue;
    const stack = [i]; seen[i] = 1;
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    let n = 0;
    while (stack.length) {
      const q = stack.pop()!, x = q % w, y = (q / w) | 0;
      n++;
      b.x0 = Math.min(b.x0, x * mm); b.x1 = Math.max(b.x1, (x + 1) * mm); b.y0 = Math.min(b.y0, y * mm); b.y1 = Math.max(b.y1, (y + 1) * mm);
      for (let c = y - 1; c <= y + 1; c++) for (let a = x - 1; a <= x + 1; a++) {
        const j = c * w + a;
        if (a < 0 || c < 0 || a >= w || c >= h) continue;
        if (!seen[j] && dot(j)) { seen[j] = 1; stack.push(j); }
      }
    }
    if (n >= 2) groups.push(b);
  }
  const join = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  for (;;) {
    // Join the closest pair first, and never build anything taller than one row of braille.
    let best: [number, number] | null = null, bd = Infinity;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j], gx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1), gy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1), u = join(a, b);
      // Side by side beats one above the other: a row is wider than it is tall.
      const d = gx + 2.5 * gy;
      if (gx <= 4.8 && gy <= 2.8 && u.y1 - u.y0 <= ROW && d < bd) { bd = d; best = [i, j]; }
    }
    if (!best) break;
    groups[best[0]] = join(groups[best[0]], groups[best[1]]);
    groups.splice(best[1], 1);
  }
  // Fainter dots at the edge still count, as long as the label stays one row high.
  for (const g of groups) {
    const near = grow(g, 1.7);
    for (let y = Math.max(0, Math.floor(near.y0 / mm)); y < Math.min(h, near.y1 / mm); y++) for (let x = Math.max(0, Math.floor(near.x0 / mm)); x < Math.min(w, near.x1 / mm); x++) {
      if (f.probs[(y * w + x) * K + BRAILLE] < 0.3) continue;
      const u = join(g, { x0: x * mm, y0: y * mm, x1: (x + 1) * mm, y1: (y + 1) * mm });
      if (u.y1 - u.y0 <= ROW) Object.assign(g, u);
    }
  }
  // Every label here has at least two cells. A lone bump is a line end, not a word.
  return groups.filter((g) => g.x1 - g.x0 > 5);
}

/** Goes back to a label and touches it cell by cell, shifting slightly until it feels clearest. */
function readLabel(skin: Grid, finger: Finger, net: TouchNet, box: Box, r: () => number): FeltLabel {
  const y = box.y0 + 1.3, most = Math.max(1, Math.min(8, Math.floor((box.x1 - box.x0 - 1.4) / CELL) + 1));
  let best: Float32Array[] = [], bs = -Infinity;
  const read = (x: number, y: number, n: number, cost: number) => {
    const cells: Float32Array[] = [];
    let s = 0;
    for (let c = 0; c < n; c++) {
      const cx = x + c * CELL + DOT / 2, cy = y + DOT;
      const a = net.readCell(touch(skin, cx, cy, finger.noise, r)), b = net.readCell(touch(skin, cx, cy, finger.noise, r));
      const p = a.map((v, i) => (v + b[i]) / 2);
      for (const v of p) s += Math.log(Math.max(v, 1 - v));
      // Every letter has a dot in its top row and its left column, so a cell without them is misplaced.
      s += Math.log(Math.max(0.02, p[0], p[3])) + Math.log(Math.max(0.02, p[0], p[1], p[2]));
      cells.push(p);
    }
    s = s / n - cost;
    if (s > bs) { bs = s; best = cells; }
  };
  // A line that ends close by can stretch the label, so measure from both ends and allow one cell less.
  for (const n of most > 2 ? [most, most - 1] : [most]) {
    const left = box.x0 + 1.3, right = box.x1 - 1.3 - DOT - (n - 1) * CELL;
    for (const x of Math.abs(left - right) < 0.9 ? [left] : [left, right]) for (const dy of [-1.3, -0.65, 0, 0.65]) for (const dx of [-0.65, 0, 0.65])
      read(x + dx, y + dy, n, 0.1 * (Math.abs(dx) + Math.abs(dy)) + (n < most ? 0.25 : 0));
  }
  return { box, cells: best, ...fromCells(best) };
}

function prob(f: Felt, k: number, x: number, y: number): number {
  const fx = x / f.mm - 0.5, fy = y / f.mm - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const at = (a: number, b: number) => (a < 0 || b < 0 || a >= f.w || b >= f.h ? 0 : f.probs[(b * f.w + a) * K + k]);
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
}

export interface Answer {
  ok: boolean;
  point?: Pt; text?: string; value?: number; set?: string[];
  /** Everywhere the finger went, for playback. */
  path: Pt[];
  /** When something went wrong: what, and where on the page. */
  trouble?: { why: string; at: Pt };
}

const polar = (p: Pt, a: number, r: number): Pt => [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)];

/**
 * Follows a thin ridge from `start` until it runs out. Direction comes from the last centimetre of the
 * path, the way a finger keeps going straight over a crossing.
 */
export function trace(f: Felt, start: Pt, angle: number): Pt[] {
  const path: Pt[] = [start];
  let p = start, a = angle;
  const thin = (q: Pt) => prob(f, THIN, q[0], q[1]), strong = (q: Pt) => prob(f, STRONG, q[0], q[1]);
  const ridge = (from: Pt, t: number, r0: number, n = 5) => { let s = 0; for (let k = 0; k < n; k++) s += thin(polar(from, t, r0 + k * 0.7)); return s / n; };
  const heading = () => { const b = path[Math.max(0, path.length - 9)]; return path.length < 5 ? a : Math.atan2(p[1] - b[1], p[0] - b[0]); };
  for (let step = 0; step < 400; step++) {
    let bs = -1, ba = a, be = 0;
    for (let d = -48; d <= 48; d += 6) {
      // Where lines cross, the one that carries on straight ahead wins.
      const t = a + (d * Math.PI) / 180, e = ridge(p, t, 1.0), s = 0.6 * e + 0.4 * ridge(p, t, 1.0, 11) - 0.45 * (d / 48) ** 2;
      if (s > bs) { bs = s; ba = t; be = e; }
    }
    if (be > 0.38) { p = polar(p, a + (ba - a) * 0.7, 1.0); path.push(p); a = blend(heading(), ba, 0.3); continue; }
    // The ridge stops. Reach over a crossing outline, or a short gap, and feel for it on the other side.
    let jump: Pt | null = null, js = 0.42, ja = a, wall = 0;
    for (let q = 0.4; q < 5.6 && !(wall && strong(polar(p, a, q)) < 0.3); q += 0.4) if (strong(polar(p, a, q)) > 0.5) wall = q;
    for (let g = 1.6; g <= wall + 4.4; g += 0.6) for (let d = -21; d <= 21; d += 3) {
      const t = a + (d * Math.PI) / 180, s = ridge(p, t, g) - 0.004 * Math.abs(d) - 0.02 * g;
      if (s > js && (wall || g < 3.4)) { js = s; ja = t; jump = polar(p, t, g + 0.7); }
    }
    if (jump) { a = blend(a, ja, 0.5); p = jump; path.push(p); continue; }
    // It ends against an outline: whatever is just behind that outline is what the line points at.
    if (wall) path.push(polar(p, a, wall + 2.2));
    break;
  }
  return path;
}
const blend = (a: number, b: number, k: number) => a + k * Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** The label that best matches `code`, by how each cell felt. */
function findLabel(f: Felt, code: string): FeltLabel | null {
  const want = toCells(code).length;
  let best: FeltLabel | null = null, bs = Math.log(0.2);
  for (const l of f.labels) {
    // The start of a line next to a label can feel like one more cell. A reader who knows the code looks past it.
    const spare = l.cells.length - want;
    if (spare < 0 || spare > 1 || (spare && isNumber(l))) continue;
    for (let from = 0; from <= spare; from++) {
      let s = -0.5 * spare;
      [...code].forEach((ch, i) => { s += charScore(ch, l.cells[from + i]); });
      if (s / want > bs) { bs = s / want; best = l; }
    }
  }
  return best;
}

/**
 * The thin ridge that most clearly belongs to a label: it starts close by, leads away, and points back at
 * the middle of the label.
 */
function lineFrom(f: Felt, b: Box): { at: Pt; angle: number } | null {
  const g = grow(b, 10), c = boxCenter(b);
  let best: { at: Pt; angle: number } | null = null, bs = 0.3;
  for (let y = Math.max(0, Math.floor(g.y0 / f.mm)); y < Math.min(f.h, g.y1 / f.mm); y++)
    for (let x = Math.max(0, Math.floor(g.x0 / f.mm)); x < Math.min(f.w, g.x1 / f.mm); x++) {
      if (f.klass[y * f.w + x] !== THIN) continue;
      const p: Pt = [(x + 0.5) * f.mm, (y + 0.5) * f.mm], gap = pointBoxGap(p, b);
      if (gap < 0.3 || gap > 10) continue;
      const out = Math.atan2(p[1] - c[1], p[0] - c[0]), far = dist(p, c);
      for (let i = -7; i <= 7; i++) {
        const t = out + (i * 6 * Math.PI) / 180;
        // The line may cross an outline almost at once, so a short stretch of outline does not end it.
        let e = 0, wall = 0;
        for (let k = 0; k < 8; k++) { const q = polar(p, t, 0.8 + k * 0.8); e += prob(f, THIN, q[0], q[1]); wall += prob(f, STRONG, q[0], q[1]); }
        if (e < 1.5) continue;
        e = (e + Math.min(wall, 2.5)) / 8;
        const miss = far * Math.abs(Math.sin(t - out));
        const s = e - 0.035 * gap - 0.05 * miss;
        if (s > bs) { bs = s; best = { at: p, angle: t }; }
      }
    }
  return best;
}

export function answer(f: Felt, q: Question, code: string | undefined): Answer {
  if (q.kind === 'point') return pointAt(f, code!);
  if (q.kind === 'joined') return joined(f, code!);
  return q.kind === 'value' ? barValue(f, code!) : tallest(f);
}

function pointAt(f: Felt, code: string): Answer {
  const l = findLabel(f, code);
  if (!l) return { ok: false, path: [], trouble: { why: 'label could not be read', at: [f.w * f.mm / 2, f.h * f.mm / 2] } };
  const c = boxCenter(l.box), line = lineFrom(f, l.box);
  if (!line) return { ok: true, point: c, path: [c] };
  const path = trace(f, line.at, line.angle);
  return { ok: true, point: path[path.length - 1], path: [c, ...path] };
}

/** The ring around a label, felt by moving outward in many directions, then again from its middle. */
function ring(f: Felt, start: Pt): { c: Pt; R: number } | null {
  let c = start, R = 0;
  for (let round = 0; round < 3; round++) {
    const hits: { r: number; a: number }[] = [];
    for (let i = 0; i < 24; i++) for (let r = 4; r < 22; r += 0.4) {
      const a = (i * Math.PI) / 12, q = polar(c, a, r);
      if (prob(f, STRONG, q[0], q[1]) > 0.5) { hits.push({ r, a }); break; }
    }
    if (hits.length < 14) return null;
    const near = [...hits].sort((x, y) => x.r - y.r)[hits.length >> 1].r, ok = hits.filter((h) => Math.abs(h.r - near) < 4);
    R = near + 0.6;
    // Hits further away on one side mean the middle lies that way.
    c = [c[0] + (2 * ok.reduce((s, h) => s + (h.r - near) * Math.cos(h.a), 0)) / ok.length, c[1] + (2 * ok.reduce((s, h) => s + (h.r - near) * Math.sin(h.a), 0)) / ok.length];
  }
  return { c, R };
}

function joined(f: Felt, code: string): Answer {
  const l = findLabel(f, code);
  if (!l) return { ok: false, path: [], trouble: { why: 'label could not be read', at: [f.w * f.mm / 2, f.h * f.mm / 2] } };
  const own = ring(f, boxCenter(l.box));
  if (!own) return { ok: false, path: [boxCenter(l.box)], trouble: { why: 'no outline felt around the label', at: boxCenter(l.box) } };
  const { c, R } = own;
  // Circle just outside the ring and count the ridges that leave it.
  const n = 120, e: number[] = [];
  for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n; const p = polar(c, a, R + 3), q = polar(c, a, R + 4.2); e.push((prob(f, THIN, p[0], p[1]) + prob(f, THIN, q[0], q[1])) / 2); }
  const path: Pt[] = [c];
  const set = new Set<string>();
  let trouble: Answer['trouble'];
  const rings = f.labels.flatMap((o) => { const g = ring(f, boxCenter(o.box)); return g ? [{ o, ...g }] : []; });
  for (let i = 0; i < n; i++) {
    const w = [-3, -2, -1, 1, 2, 3].map((d) => e[(i + d + n) % n]);
    if (e[i] < 0.45 || w.some((v, j) => v > e[i] || (v === e[i] && j < 3))) continue;
    const a = (i * 2 * Math.PI) / n, t = trace(f, polar(c, a, R + 2.6), a), end = t[t.length - 1];
    path.push(...t, c);
    let hit: (typeof rings)[number] | null = null, bd = 6;
    for (const g of rings) if (g.o !== l) { const d = Math.abs(dist(end, g.c) - g.R); if (d < bd) { bd = d; hit = g; } }
    if (hit) set.add(hit.o.text); else trouble ??= { why: 'lost the line', at: end };
  }
  if (!set.size) trouble ??= { why: 'no line felt leaving this circle', at: c };
  return { ok: true, set: [...set].sort(), path, trouble };
}

/** Moves up from a bar's label and returns the height of the first cross ridge above the baseline. */
function barTop(f: Felt, l: FeltLabel): { top: number; base: number; path: Pt[] } | null {
  const x = boxCenter(l.box)[0], at = (y: number) => (prob(f, STRONG, x - 0.8, y) + prob(f, STRONG, x, y) + prob(f, STRONG, x + 0.8, y)) / 3;
  let y = l.box.y0 - 0.8;
  const path: Pt[] = [boxCenter(l.box)];
  const seek = (want: boolean, limit: number) => { const from = y; while (y > 2 && from - y < limit && at(y) > 0.5 !== want) { y -= 0.4; path.push([x, y]); } return at(y) > 0.5 === want; };
  if (!seek(true, 14)) return null;
  const b0 = y; seek(false, 10);
  const base = (b0 + y) / 2 + 0.2;
  if (b0 - y > 5) return null; // ridges run together: no clear baseline
  if (!seek(true, 200)) return null;
  const t0 = y; seek(false, 10);
  return { top: (t0 + y) / 2 + 0.2, base, path };
}

/** Reads the numbers beside the axis and fits height to value. */
function axis(f: Felt): { value: (y: number) => number; path: Pt[] } | null {
  const nums = f.labels.map((l) => ({ l, y: l.box.y0 + 1.3 + DOT, n: isNumber(l) ? Number(l.text) : NaN })).filter((q) => Number.isFinite(q.n));
  if (nums.length < 2) return null;
  // Theil-Sen fit, so that one misread number does not spoil the scale.
  const slopes: number[] = [];
  for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) if (Math.abs(nums[i].y - nums[j].y) > 4) slopes.push((nums[i].n - nums[j].n) / (nums[i].y - nums[j].y));
  if (!slopes.length) return null;
  const mid = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  const m = mid(slopes), b = mid(nums.map((q) => q.n - m * q.y));
  return { value: (y) => m * y + b, path: nums.map((q) => boxCenter(q.l.box)) };
}
const isNumber = (l: FeltLabel) => l.cells.length > 1 && /^\d+$/.test(l.text) && charScore('#', l.cells[0]) > Math.log(0.2);

function barValue(f: Felt, code: string): Answer {
  const l = findLabel(f, code);
  if (!l) return { ok: false, path: [], trouble: { why: 'label could not be read', at: [f.w * f.mm / 2, f.h * f.mm * 0.85] } };
  const t = barTop(f, l), c = boxCenter(l.box);
  if (!t) return { ok: false, path: [c], trouble: { why: 'could not feel the top of the bar', at: c } };
  const a = axis(f);
  if (!a) return { ok: false, path: t.path, trouble: { why: 'numbers on the axis could not be read', at: [30, t.top] } };
  return { ok: true, value: a.value(t.top), path: [...t.path, ...a.path], point: [c[0], t.top] };
}

function tallest(f: Felt): Answer {
  const path: Pt[] = [];
  let best: { l: FeltLabel; top: number } | null = null, trouble: Answer['trouble'];
  for (const l of f.labels) {
    if (isNumber(l)) continue;
    const t = barTop(f, l);
    if (!t) { trouble ??= { why: 'could not feel the top of the bar', at: boxCenter(l.box) }; continue; }
    path.push(...t.path);
    if (!best || t.top < best.top) best = { l, top: t.top };
  }
  if (!best) return { ok: false, path, trouble: trouble ?? { why: 'no bars felt', at: [f.w * f.mm / 2, f.h * f.mm / 2] } };
  return { ok: true, text: best.l.text, point: [boxCenter(best.l.box)[0], best.top], path, trouble };
}

