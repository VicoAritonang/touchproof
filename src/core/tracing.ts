import { area, bbox, type Pt } from './geom';
import { autoLabel } from './generate';
import type { Diagram, Part } from './figure';

/** Tracing parts out of a flat-coloured picture, on this device, with the teacher pointing at each part. */
export interface Picture { w: number; h: number; data: Uint8ClampedArray }

export function flood(p: Picture, sx: number, sy: number, tolerance: number): Uint8Array {
  const { w, h, data } = p, m = new Uint8Array(w * h), s = (sy | 0) * w + (sx | 0);
  const r = data[s * 4], g = data[s * 4 + 1], b = data[s * 4 + 2], t2 = tolerance * tolerance * 3;
  const like = (i: number) => (data[i * 4] - r) ** 2 + (data[i * 4 + 1] - g) ** 2 + (data[i * 4 + 2] - b) ** 2 <= t2;
  const stack = [s];
  m[s] = 1;
  while (stack.length) {
    const i = stack.pop()!, x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && !m[j] && like(j)) { m[j] = 1; stack.push(j); }
  }
  return m;
}

/** Everything that is not background, where the background is whatever touches the corners. */
export function silhouette(p: Picture, tolerance: number): Uint8Array {
  const out = new Uint8Array(p.w * p.h).fill(1);
  for (const [x, y] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1]]) { const m = flood(p, x, y, tolerance); for (let i = 0; i < m.length; i++) if (m[i]) out[i] = 0; }
  return out;
}

/** The outer edge of the largest blob in a mask, as a smooth polygon in pixels. */
export function outline(mask: Uint8Array, w: number, h: number): Pt[] | null {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // Walk along pixel edges, keeping the filled side on the right.
  const next = new Map<string, Pt[]>();
  const edge = (a: Pt, b: Pt) => { const k = a.join(); next.set(k, [...(next.get(k) ?? []), b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) {
    if (!inside(x, y - 1)) edge([x, y], [x + 1, y]);
    if (!inside(x + 1, y)) edge([x + 1, y], [x + 1, y + 1]);
    if (!inside(x, y + 1)) edge([x + 1, y + 1], [x, y + 1]);
    if (!inside(x - 1, y)) edge([x, y + 1], [x, y]);
  }
  let best: Pt[] | null = null;
  while (next.size) {
    const [k0, first] = next.entries().next().value as [string, Pt[]];
    const [x0, y0] = k0.split(',').map(Number), loop: Pt[] = [[x0, y0]];
    let k = k0, to = first;
    for (;;) {
      const p = to.pop()!;
      if (!to.length) next.delete(k);
      k = p.join();
      if (k === k0) break;
      loop.push(p);
      const n = next.get(k);
      if (!n) break;
      to = n;
    }
    if (!best || area(loop) > area(best)) best = loop;
  }
  return best && area(best) > 12 ? smooth(best) : null;
}

/** Averages out pixel stairs, then keeps roughly one point per few pixels. */
function smooth(p: Pt[]): Pt[] {
  const n = p.length, r = Math.min(3, Math.floor(n / 12)), out: Pt[] = [];
  const every = Math.max(1, Math.round(n / Math.max(24, Math.min(90, n / 4))));
  for (let i = 0; i < n; i += every) {
    let x = 0, y = 0;
    for (let d = -r; d <= r; d++) { const q = p[(i + d + n) % n]; x += q[0]; y += q[1]; }
    out.push([x / (2 * r + 1), y / (2 * r + 1)]);
  }
  return out;
}

/** Two letters that are easy to connect to the name, and different from the ones already used. */
export function codeOf(name: string, used: string[]): string {
  const s = name.toLowerCase().replace(/[^a-z ]/g, ''), words = s.split(' ').filter(Boolean), flat = words.join('');
  const tries = [flat.slice(0, 2), words.length > 1 ? words[0][0] + words[1][0] : '', ...[...flat.slice(1)].map((c) => flat[0] + c), ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => (flat[0] ?? 'x') + c)];
  return tries.find((t) => t.length === 2 && !used.includes(t)) ?? 'zz';
}

export interface Traced { name: string; px: Pt[]; color?: string }

export function colorAt(p: Picture, x: number, y: number): string {
  const i = (Math.min(p.h - 1, Math.max(0, y | 0)) * p.w + Math.min(p.w - 1, Math.max(0, x | 0))) * 4;
  return `rgb(${p.data[i]} ${p.data[i + 1]} ${p.data[i + 2]})`;
}

/** Scales traced outlines to the page and lays labels around them. The first outline holds the others. */
export function toDiagram(title: string, traced: Traced[]): Diagram {
  const b = bbox(traced[0].px), k = Math.min(132 / (b.x1 - b.x0), 150 / (b.y1 - b.y0));
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, used: string[] = [];
  const parts: Part[] = traced.map((t, i) => {
    const code = codeOf(t.name, used);
    used.push(code);
    return { id: `p${i}`, name: t.name, code, poly: t.px.map((q): Pt => [100 + (q[0] - cx) * k, 100 + (q[1] - cy) * k]), texture: 'none', color: t.color };
  });
  autoLabel(parts, bbox(parts[0].poly));
  return { family: 'diagram', id: `own-${Date.now()}`, title, subject: 'Your picture', parts, details: [], removed: [], questions: parts.map((p) => ({ id: `q-${p.id}`, kind: 'point', target: p.id, text: `Put your finger on the ${p.name}.` })) };
}

/** True if two traced outlines are the same part, clicked twice. */
export function samePart(a: Pt[], b: Pt[]): boolean {
  const p = bbox(a), q = bbox(b), slack = 0.03 * Math.max(p.x1 - p.x0, p.y1 - p.y0, 20);
  return Math.max(Math.abs(p.x0 - q.x0), Math.abs(p.x1 - q.x1), Math.abs(p.y0 - q.y0), Math.abs(p.y1 - q.y1)) < slack && Math.abs(area(a) / area(b) - 1) < 0.08;
}
