/**
 * Sets the blur of the simulated finger from published human data.
 *
 * Task: is a ridged surface running up-down or left-right? People get 75% right at a ridge width of
 * 1.04 mm (blind braille readers) and 1.46 mm (sighted), Van Boven et al. 2000. We give our finger the
 * same task and solve for the blur that makes it fail at the same width.
 *
 * Noise is the one setting the grating data does not fix: 0.05, 0.06, 0.10 and 0.16 all reproduce the human
 * thresholds, each with its own blur. We use 0.05, with which a braille label on empty paper is read almost
 * without error. More noise gives a finger that misreads isolated letters, which practised readers do not.
 */
import { writeFileSync } from 'node:fs';
import { pressure } from '../src/core/finger';
import { TAXEL, type Grid } from '../src/core/drawing';
import { gaussian, rng } from '../src/core/rng';

const R = 5.2; // contact radius of a fingertip, mm
const pads: [number, number][] = [];
for (let y = -R; y <= R; y += TAXEL) for (let x = -R; x <= R; x += TAXEL) if (Math.hypot(x, y) <= R) pads.push([x, y]);

function percentCorrect(groove: number, sigma: number, noise: number, trials: number, seed: number): number {
  const r = rng(seed), n = Math.round(30 / 0.1);
  let ok = 0;
  // The grating varies along one axis only, so a 1-D profile is enough.
  const g: Grid = { w: n, h: 1, mm: 0.1, data: new Float32Array(n) };
  for (let i = 0; i < n; i++) g.data[i] = Math.floor((i * 0.1) / groove) % 2;
  const s = sigma / 0.1, rad = Math.ceil(4 * s), prof = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let k = -rad; k <= rad; k++) { const q = i + k; if (q < 0 || q >= n) continue; const w = Math.exp((-k * k) / (2 * s * s)); a += w * g.data[q]; b += w; } prof[i] = a / b; }
  const line: Grid = { w: n, h: 1, mm: 0.1, data: prof };
  const f = Math.PI / groove;
  for (let t = 0; t < trials; t++) {
    const phase = 11 + r() * 2 * groove, vertical = r() < 0.5;
    let cv = 0, sv = 0, ch = 0, sh = 0;
    for (const [x, y] of pads) {
      const v = pressure(line, phase + (vertical ? x : y), 0.05) + noise * gaussian(r) - 0.5;
      cv += v * Math.cos(f * x); sv += v * Math.sin(f * x); ch += v * Math.cos(f * y); sh += v * Math.sin(f * y);
    }
    if (cv * cv + sv * sv > ch * ch + sh * sh === vertical) ok++;
  }
  return ok / trials;
}

function solve(groove: number, noise: number): number {
  let lo = 0.3, hi = 2.5;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (percentCorrect(groove, m, noise, 3000, 100 + i) > 0.75) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

const noise = Number(process.argv[2] ?? 0.05);
const out = { expert: +solve(1.04, noise).toFixed(3), novice: +solve(1.46, noise).toFixed(3), noise };
writeFileSync(new URL('../src/core/calibration.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(out);
const widths = [0.6, 0.8, 0.9, 1.04, 1.1, 1.2, 1.3, 1.46, 1.6, 1.8, 2.2];
const curve = widths.map((gap) => ({ gap, expert: percentCorrect(gap, out.expert, noise, 3000, 7), novice: percentCorrect(gap, out.novice, noise, 3000, 7) }));
writeFileSync(new URL('../src/data/grating.json', import.meta.url), JSON.stringify(curve, null, 1) + '\n');
for (const c of curve) console.log(`${c.gap} mm`.padEnd(8), `practised ${(100 * c.expert).toFixed(0)}%`, `beginner ${(100 * c.novice).toFixed(0)}%`);
