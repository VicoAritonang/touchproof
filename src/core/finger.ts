import type { Grid } from './drawing';
import { TAXEL } from './drawing';
import type { Rng } from './rng';
import { gaussian } from './rng';
import calibration from './calibration.json';

/**
 * The simulated fingertip.
 *
 * Skin blurs whatever is pressed into it. We model that with one Gaussian blur plus sensor
 * noise, and we do not choose the amount of blur by hand: `bench/calibrate.ts` sets it so the finger
 * fails a grating test at the same ridge width as real people do.
 * Van Boven et al. (2000): 1.04 mm for blind braille readers, 1.46 mm for sighted people.
 */
export interface Finger { id: 'expert' | 'novice'; name: string; threshold: number; sigma: number; noise: number }

export const FINGERS: Record<'expert' | 'novice', Finger> = {
  expert: { id: 'expert', name: 'Practised braille reader', threshold: 1.04, sigma: calibration.expert, noise: calibration.noise },
  novice: { id: 'novice', name: 'Beginner', threshold: 1.46, sigma: calibration.novice, noise: calibration.noise },
};

export function blur(g: Grid, sigmaMm: number): Grid {
  const s = sigmaMm / g.mm, r = Math.ceil(3 * s);
  const k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * s * s));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const { w, h } = g, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  // Raised cells are sparse, so spreading each one is faster than gathering for every cell.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = g.data[y * w + x];
    if (v === 0) continue;
    const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
    for (let q = a; q <= b; q++) tmp[y * w + q] += v * k[q - x + r];
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
    for (let q = a; q <= b; q++) {
      const kv = k[q - y + r], from = y * w, to = q * w;
      for (let x = 0; x < w; x++) out[to + x] += tmp[from + x] * kv;
    }
  }
  return { w, h, mm: g.mm, data: out };
}

/** Pressure on the skin at a point, without noise. */
export function pressure(skin: Grid, x: number, y: number): number {
  const fx = x / skin.mm - 0.5, fy = y / skin.mm - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const at = (a: number, b: number) => (a < 0 || b < 0 || a >= skin.w || b >= skin.h ? 0 : skin.data[b * skin.w + a]);
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
}

/** One pass of the finger over the whole page, sampled at every taxel. */
export function sweep(skin: Grid, noise: number, r: Rng): Grid {
  const w = Math.round((skin.w * skin.mm) / TAXEL), h = Math.round((skin.h * skin.mm) / TAXEL);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    out[y * w + x] = pressure(skin, (x + 0.5) * TAXEL, (y + 0.5) * TAXEL) + (noise ? noise * gaussian(r) : 0);
  return { w, h, mm: TAXEL, data: out };
}

/** A single touch: a small patch of taxels centred on one spot. */
export const CELL_W = 10, CELL_H = 14;
export function touch(skin: Grid, cx: number, cy: number, noise: number, r: Rng): Float32Array {
  const p = new Float32Array(CELL_W * CELL_H);
  for (let j = 0; j < CELL_H; j++) for (let i = 0; i < CELL_W; i++)
    p[j * CELL_W + i] = pressure(skin, cx + (i - (CELL_W - 1) / 2) * TAXEL, cy + (j - (CELL_H - 1) / 2) * TAXEL) + noise * gaussian(r);
  return p;
}
