import { CELL, DOT, DOT_RADIUS, textBox, toCells } from './braille';
import type { Drawing, Texture } from './drawing';
import { area, boxCenter, centroid, grow, inside, type Box, type Pt } from './geom';

/**
 * A figure is what the diagram means: parts, bars, or joined nodes, plus how they are laid out.
 * Repairs change a figure. `compile` turns it into raised lines and dots.
 */
export const PAGE = 200;

export interface Part {
  id: string; name: string; code: string; poly: Pt[]; texture: Texture; color?: string;
  /** Label position (dot 1 of the first cell), where its line ends, and the space left between them. */
  label?: { at: Pt; tip: Pt; gap: number };
}
export interface Detail { id: string; pts: Pt[]; closed?: boolean }

export type Question =
  | { id: string; kind: 'point'; target: string; text: string }
  | { id: string; kind: 'value'; target: string; text: string }
  | { id: string; kind: 'tallest'; text: string }
  | { id: string; kind: 'joined'; target: string; text: string };

interface Base { id: string; title: string; subject: string; questions: Question[]; removed: string[] }
export interface Diagram extends Base { family: 'diagram'; parts: Part[]; details: Detail[] }
export interface Bar { id: string; name: string; code: string; value: number }
export interface Chart extends Base {
  family: 'chart'; bars: Bar[]; max: number; unit: string;
  layout: { left: number; right: number; top: number; bottom: number; fill: number; grid: boolean; step: number; drop: number; tickGap: number; texture: Texture };
}
export interface Node { id: string; name: string; code: string; at: Pt; r: number }
export interface Network extends Base { family: 'network'; nodes: Node[]; links: [string, string][] }
export type Figure = Diagram | Chart | Network;

/** Where dot 1 of the first cell goes so that `text` is centred on `c`. */
export function centred(text: string, c: Pt): Pt {
  const n = toCells(text).length;
  return [c[0] - ((n - 1) * CELL + DOT) / 2, c[1] - DOT];
}

/** Start of a leader line: on the edge of the label's clear space, facing the tip. */
export function leaderStart(b: Box, tip: Pt, gap: number): Pt {
  const g = grow(b, gap), c = boxCenter(b);
  const dx = tip[0] - c[0], dy = tip[1] - c[1];
  const t = Math.min(dx ? Math.abs((g.x1 - g.x0) / 2 / dx) : Infinity, dy ? Math.abs((g.y1 - g.y0) / 2 / dy) : Infinity, 1);
  return [c[0] + dx * t, c[1] + dy * t];
}

export function chartGeometry(f: Chart) {
  const { left, right, top, bottom, fill, step } = f.layout;
  const slot = (right - left) / f.bars.length, bw = slot * fill;
  const y = (v: number) => bottom - ((bottom - top) * v) / f.max;
  const bars = f.bars.map((b, i) => { const cx = left + slot * (i + 0.5); return { bar: b, cx, x0: cx - bw / 2, x1: cx + bw / 2, y: y(b.value) }; });
  const ticks: number[] = [];
  for (let v = 0; v <= f.max + 1e-6; v += step) ticks.push(v);
  return { bars, ticks, y };
}

export function compile(f: Figure): Drawing {
  const d: Drawing = { w: PAGE, h: PAGE, strong: [], thin: [], fills: [], braille: [] };
  if (f.family === 'diagram') {
    for (const p of f.parts) {
      d.strong.push({ id: p.id, pts: p.poly, closed: true });
      const a = area(p.poly);
      const holes = f.parts.filter((q) => q !== p && area(q.poly) < a && inside(centroid(q.poly), p.poly)).map((q) => q.poly);
      // A label sitting inside a texture gets clear space around it.
      for (const q of f.parts) if (q.label) { const b = textBox(q.code, q.label.at); if (inside(boxCenter(b), p.poly)) holes.push(rect(grow(b, 1.5))); }
      d.fills.push({ id: p.id, poly: p.poly, texture: p.texture, holes });
    }
    for (const x of f.details) d.thin.push({ id: x.id, pts: x.closed ? [...x.pts, x.pts[0]] : x.pts });
    for (const p of f.parts) if (p.label) {
      d.braille.push({ id: p.id, text: p.code, at: p.label.at });
      const b = textBox(p.code, p.label.at);
      if (!inside(p.label.tip, rect(grow(b, p.label.gap)))) d.thin.push({ id: `lead:${p.id}`, pts: [leaderStart(b, p.label.tip, p.label.gap), p.label.tip] });
    }
  } else if (f.family === 'chart') {
    const { left, right, top, bottom, drop, tickGap, texture, grid } = f.layout;
    const g = chartGeometry(f);
    d.strong.push({ id: 'axis', pts: [[left, top - 4], [left, bottom], [right, bottom]] });
    for (const v of g.ticks) {
      const y = g.y(v), text = String(v);
      d.thin.push({ id: `tick:${v}`, pts: [[left - 5, y], [left, y]] });
      const w = (toCells(text).length - 1) * CELL + DOT;
      d.braille.push({ id: `num:${v}`, text, at: [left - 5 - tickGap - DOT_RADIUS - w, y - DOT] });
      if (grid && v > 0) {
        // Grid lines are printed behind the bars.
        let x = left;
        for (const b of g.bars) { if (b.y <= y) { if (b.x0 - x > 1) d.thin.push({ id: `grid:${v}`, pts: [[x, y], [b.x0, y]] }); x = b.x1; } }
        if (right - x > 1) d.thin.push({ id: `grid:${v}`, pts: [[x, y], [right, y]] });
      }
    }
    for (const b of g.bars) {
      const poly: Pt[] = [[b.x0, bottom], [b.x0, b.y], [b.x1, b.y], [b.x1, bottom]];
      d.strong.push({ id: b.bar.id, pts: poly, closed: true });
      d.fills.push({ id: b.bar.id, poly, texture, holes: [] });
      const c = centred(b.bar.code, [b.cx, 0]);
      d.braille.push({ id: b.bar.id, text: b.bar.code, at: [c[0], bottom + drop + DOT_RADIUS] });
    }
  } else {
    const at = new Map(f.nodes.map((n) => [n.id, n]));
    for (const n of f.nodes) {
      const ring: Pt[] = [];
      for (let i = 0; i < 40; i++) ring.push([n.at[0] + n.r * Math.cos((i * Math.PI) / 20), n.at[1] + n.r * Math.sin((i * Math.PI) / 20)]);
      d.strong.push({ id: n.id, pts: ring, closed: true });
      d.braille.push({ id: n.id, text: n.code, at: centred(n.code, n.at) });
    }
    for (const [a, b] of f.links) {
      const p = at.get(a)!, q = at.get(b)!, l = Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]);
      const u: Pt = [(q.at[0] - p.at[0]) / l, (q.at[1] - p.at[1]) / l];
      d.thin.push({ id: `link:${a}-${b}`, pts: [[p.at[0] + u[0] * p.r, p.at[1] + u[1] * p.r], [q.at[0] - u[0] * q.r, q.at[1] - u[1] * q.r]] });
    }
  }
  return d;
}

const rect = (b: Box): Pt[] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];

/** The braille key that is printed or read out with the figure. */
export function keyOf(f: Figure): { code: string; name: string }[] {
  if (f.family === 'diagram') return f.parts.filter((p) => p.label).map(({ code, name }) => ({ code, name }));
  return (f.family === 'chart' ? f.bars : f.nodes).map(({ code, name }) => ({ code, name }));
}
