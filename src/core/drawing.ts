import type { Pt, Box } from './geom';
import { bbox } from './geom';
import { DOT_RADIUS, dotsFor, textBox } from './braille';

export type Texture = 'none' | 'dots' | 'stripes' | 'diagonal';
export const TEXTURES: Texture[] = ['dots', 'stripes', 'diagonal'];

/** A flat list of raised things, in millimetres. This is what gets printed, and what gets touched. */
export interface Drawing {
  w: number;
  h: number;
  strong: { id: string; pts: Pt[]; closed?: boolean }[];
  thin: { id: string; pts: Pt[] }[];
  fills: { id: string; poly: Pt[]; texture: Texture; holes: Pt[][] }[];
  braille: { id: string; text: string; at: Pt }[];
}

export const STRONG_W = 1.5;
export const THIN_W = 0.9;
export const HEIGHT = { strong: 1, thin: 0.75, texture: 0.7, braille: 1 };

/** Classes the touch network can feel. */
export const CLASSES = ['blank', 'strong', 'thin', 'dots', 'stripes', 'diagonal', 'braille'] as const;
export const K = CLASSES.length;

/** Height map resolution, and the pitch of the simulated touch sensors (taxels). */
export const MM = 0.4;
export const TAXEL = 0.8;

export interface Grid { w: number; h: number; mm: number; data: Float32Array }

const TEXTURE_PITCH = { dots: 4.4, stripes: 4, diagonal: 5 };
/** Textures stop short of outlines so that the outline can still be felt. */
export const TEXTURE_INSET = 2.6;

function forBox(g: { w: number; h: number; mm: number }, b: Box, m: number, f: (x: number, y: number, i: number) => void) {
  const x0 = Math.max(0, Math.floor((b.x0 - m) / g.mm)), x1 = Math.min(g.w - 1, Math.ceil((b.x1 + m) / g.mm));
  const y0 = Math.max(0, Math.floor((b.y0 - m) / g.mm)), y1 = Math.min(g.h - 1, Math.ceil((b.y1 + m) / g.mm));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f((x + 0.5) * g.mm, (y + 0.5) * g.mm, y * g.w + x);
}

/** Visits every segment and hands back the distance from each nearby cell to it. */
function stroke(g: { w: number; h: number; mm: number }, pts: readonly Pt[], closed: boolean, reach: number, f: (d: number, i: number) => void) {
  const n = closed ? pts.length : pts.length - 1;
  for (let k = 0; k < n; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
    forBox(g, bbox([a, b]), reach, (x, y, i) => {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      if (d <= reach) f(d, i);
    });
  }
}

/** Scanline fill mask of a polygon, minus holes, minus a margin along every edge. */
function fillMask(g: { w: number; h: number; mm: number }, poly: readonly Pt[], holes: readonly Pt[][], inset: number): Uint8Array {
  const m = new Uint8Array(g.w * g.h);
  const scan = (p: readonly Pt[], v: number) => {
    const b = bbox(p);
    for (let y = Math.max(0, Math.floor(b.y0 / g.mm)); y <= Math.min(g.h - 1, Math.ceil(b.y1 / g.mm)); y++) {
      const cy = (y + 0.5) * g.mm;
      const xs: number[] = [];
      for (let i = 0, j = p.length - 1; i < p.length; j = i++)
        if (p[i][1] > cy !== p[j][1] > cy) xs.push(((p[j][0] - p[i][0]) * (cy - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]);
      xs.sort((a, c) => a - c);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.max(0, Math.ceil(xs[k] / g.mm - 0.5)); x <= Math.min(g.w - 1, Math.floor(xs[k + 1] / g.mm - 0.5)); x++) m[y * g.w + x] = v;
    }
  };
  scan(poly, 1);
  for (const h of holes) scan(h, 0);
  if (inset > 0) for (const p of [poly, ...holes]) stroke(g, p, true, inset, (_d, i) => { m[i] = 0; });
  return m;
}

function bump(t: Texture, x: number, y: number): boolean {
  if (t === 'stripes') { const v = ((y % 4) + 4) % 4; return v < 1; }
  if (t === 'diagonal') { const p = TEXTURE_PITCH.diagonal * Math.SQRT2; const v = (((x + y) % p) + p) % p; return v < 1.0 * Math.SQRT2; }
  if (t === 'dots') {
    const p = TEXTURE_PITCH.dots, row = Math.round(y / (p * 0.866));
    const cx = (Math.round((x - (row % 2 ? p / 2 : 0)) / p)) * p + (row % 2 ? p / 2 : 0);
    return Math.hypot(x - cx, y - row * p * 0.866) < 1.0;
  }
  return false;
}

/** Physical height of the page at 0.4 mm per cell, from 0 (paper) to 1 (full ridge). */
export function heightMap(d: Drawing, mm = MM): Grid {
  const g: Grid = { w: Math.round(d.w / mm), h: Math.round(d.h / mm), mm, data: new Float32Array(Math.round(d.w / mm) * Math.round(d.h / mm)) };
  for (const f of d.fills) {
    if (f.texture === 'none') continue;
    const m = fillMask(g, f.poly, f.holes, TEXTURE_INSET);
    forBox(g, bbox(f.poly), 0, (x, y, i) => { if (m[i] && bump(f.texture, x, y)) g.data[i] = HEIGHT.texture; });
  }
  const ridge = (width: number, height: number) => (dd: number, i: number) => {
    const v = height * Math.max(0, Math.min(1, (width / 2 + mm / 2 - dd) / mm));
    if (v > g.data[i]) g.data[i] = v;
  };
  for (const s of d.thin) stroke(g, s.pts, false, THIN_W / 2 + mm, ridge(THIN_W, HEIGHT.thin));
  for (const s of d.strong) stroke(g, s.pts, !!s.closed, STRONG_W / 2 + mm, ridge(STRONG_W, HEIGHT.strong));
  for (const b of d.braille)
    for (const c of dotsFor(b.text, b.at))
      forBox(g, { x0: c[0], y0: c[1], x1: c[0], y1: c[1] }, DOT_RADIUS + mm, (x, y, i) => {
        const v = HEIGHT.braille * Math.max(0, Math.min(1, (DOT_RADIUS + mm / 2 - Math.hypot(x - c[0], y - c[1])) / mm));
        if (v > g.data[i]) g.data[i] = v;
      });
  return g;
}

/** The true class under every taxel. Used only to train the network, never shown to the reader. */
export function classMap(d: Drawing): { w: number; h: number; data: Uint8Array } {
  const g = { w: Math.round(d.w / TAXEL), h: Math.round(d.h / TAXEL), mm: TAXEL };
  const c = new Uint8Array(g.w * g.h);
  for (const f of d.fills) {
    if (f.texture === 'none') continue;
    const m = fillMask(g, f.poly, f.holes, TEXTURE_INSET - 0.6);
    const k = CLASSES.indexOf(f.texture);
    for (let i = 0; i < m.length; i++) if (m[i]) c[i] = k;
  }
  for (const s of d.thin) stroke(g, s.pts, false, THIN_W / 2 + 0.4, (_d, i) => { c[i] = 2; });
  for (const s of d.strong) stroke(g, s.pts, !!s.closed, STRONG_W / 2 + 0.3, (_d, i) => { c[i] = 1; });
  for (const b of d.braille)
    for (const p of dotsFor(b.text, b.at))
      forBox(g, { x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, 1.3, (x, y, i) => { if (Math.hypot(x - p[0], y - p[1]) <= 1.3) c[i] = 6; });
  return { w: g.w, h: g.h, data: c };
}

export const brailleBox = (b: { text: string; at: Pt }) => textBox(b.text, b.at);
