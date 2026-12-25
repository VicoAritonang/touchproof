/** Forward and backward passes for the two touch networks. Small enough to train on a laptop CPU. */
export const DIL = [1, 2, 2];
export const MARGIN = DIL.reduce((a, b) => a + b, 0); // taxels lost on each side
export const CLASSES = 7;
export const CELL_SIZES = [140, 128, 64, 6];

export interface Span { w: number; b: number; nw: number; nb: number }
export function mapLayout(ch: number): { spans: Span[]; size: number } {
  const dims = [[1, ch, 9], [ch, ch, 9], [ch, ch, 9], [ch, CLASSES, 1]];
  let at = 0;
  const spans = dims.map(([i, o, k]) => { const s = { w: at, nw: i * o * k, b: at + i * o * k, nb: o }; at += i * o * k + o; return s; });
  return { spans, size: at };
}
export function cellLayout(): { spans: Span[]; size: number } {
  let at = 0;
  const spans = CELL_SIZES.slice(1).map((o, l) => { const i = CELL_SIZES[l], s = { w: at, nw: i * o, b: at + i * o, nb: o }; at += i * o + o; return s; });
  return { spans, size: at };
}

/** He initialisation for ReLU layers. */
export function init(spans: Span[], size: number, gauss: () => number): Float32Array {
  const p = new Float32Array(size);
  for (const s of spans) { const fanIn = s.nw / s.nb, sd = Math.sqrt(2 / fanIn); for (let i = 0; i < s.nw; i++) p[s.w + i] = gauss() * sd; }
  return p;
}

type Planes = Float32Array[];
const planes = (n: number, size: number): Planes => Array.from({ length: n }, () => new Float32Array(size));

/**
 * One square crop. `x` is (n + 2 * MARGIN) wide, `y` is n wide. Adds the gradient to `g` and returns the
 * weighted cross-entropy summed over taxels, together with the summed weight.
 */
export function mapStep(p: Float32Array, g: Float32Array, spans: Span[], ch: number, x: Float32Array, y: Uint8Array, n: number, weight: Float32Array): { loss: number; weight: number } {
  const acts: Planes[] = [[x]], sizes = [n + 2 * MARGIN];
  DIL.forEach((d, l) => {
    const inp = acts[l], ni = sizes[l], no = ni - 2 * d, out = planes(ch, no * no), S = spans[l];
    for (let o = 0; o < ch; o++) {
      const acc = out[o].fill(p[S.b + o]);
      for (let c = 0; c < inp.length; c++) {
        const s = inp[c], k = S.w + (o * inp.length + c) * 9;
        const k0 = p[k], k1 = p[k + 1], k2 = p[k + 2], k3 = p[k + 3], k4 = p[k + 4], k5 = p[k + 5], k6 = p[k + 6], k7 = p[k + 7], k8 = p[k + 8];
        for (let yy = 0, i = 0; yy < no; yy++) for (let xx = 0, a = yy * ni, b = a + d * ni, e = b + d * ni; xx < no; xx++, i++, a++, b++, e++)
          acc[i] += k0 * s[a] + k1 * s[a + d] + k2 * s[a + 2 * d] + k3 * s[b] + k4 * s[b + d] + k5 * s[b + 2 * d] + k6 * s[e] + k7 * s[e + d] + k8 * s[e + 2 * d];
      }
      for (let i = 0; i < acc.length; i++) if (acc[i] < 0) acc[i] = 0;
    }
    acts.push(out); sizes.push(no);
  });

  const top = acts[DIL.length], S = spans[DIL.length], z = new Float64Array(CLASSES);
  let back = planes(ch, n * n), loss = 0, total = 0;
  for (let i = 0; i < n * n; i++) {
    let m = -Infinity;
    for (let k = 0; k < CLASSES; k++) { let s = p[S.b + k]; for (let c = 0; c < ch; c++) s += p[S.w + k * ch + c] * top[c][i]; z[k] = s; if (s > m) m = s; }
    let sum = 0;
    for (let k = 0; k < CLASSES; k++) sum += z[k] = Math.exp(z[k] - m);
    const t = y[i], w = weight[t];
    loss -= w * Math.log(z[t] / sum + 1e-12); total += w;
    for (let k = 0; k < CLASSES; k++) {
      const e = w * (z[k] / sum - (k === t ? 1 : 0));
      g[S.b + k] += e;
      for (let c = 0; c < ch; c++) { g[S.w + k * ch + c] += e * top[c][i]; back[c][i] += e * p[S.w + k * ch + c]; }
    }
  }

  for (let l = DIL.length - 1; l >= 0; l--) {
    const d = DIL[l], inp = acts[l], out = acts[l + 1], ni = sizes[l], no = sizes[l + 1], L = spans[l], down = planes(inp.length, ni * ni);
    for (let o = 0; o < ch; o++) {
      const e = back[o], act = out[o];
      let sb = 0;
      for (let i = 0; i < e.length; i++) { if (act[i] <= 0) e[i] = 0; sb += e[i]; }
      g[L.b + o] += sb;
      for (let c = 0; c < inp.length; c++) {
        const s = inp[c], q = down[c], k = L.w + (o * inp.length + c) * 9;
        const k0 = p[k], k1 = p[k + 1], k2 = p[k + 2], k3 = p[k + 3], k4 = p[k + 4], k5 = p[k + 5], k6 = p[k + 6], k7 = p[k + 7], k8 = p[k + 8];
        let g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0, g8 = 0;
        for (let yy = 0, i = 0; yy < no; yy++) for (let xx = 0, a = yy * ni, b = a + d * ni, f = b + d * ni; xx < no; xx++, i++, a++, b++, f++) {
          const v = e[i];
          if (v === 0) continue;
          g0 += v * s[a]; g1 += v * s[a + d]; g2 += v * s[a + 2 * d]; g3 += v * s[b]; g4 += v * s[b + d]; g5 += v * s[b + 2 * d]; g6 += v * s[f]; g7 += v * s[f + d]; g8 += v * s[f + 2 * d];
          if (l) { q[a] += v * k0; q[a + d] += v * k1; q[a + 2 * d] += v * k2; q[b] += v * k3; q[b + d] += v * k4; q[b + 2 * d] += v * k5; q[f] += v * k6; q[f + d] += v * k7; q[f + 2 * d] += v * k8; }
        }
        g[k] += g0; g[k + 1] += g1; g[k + 2] += g2; g[k + 3] += g3; g[k + 4] += g4; g[k + 5] += g5; g[k + 6] += g6; g[k + 7] += g7; g[k + 8] += g8;
      }
    }
    back = down;
  }
  return { loss, weight: total };
}

/** One braille cell: adds the gradient of the summed binary cross-entropy to `g`, returns the loss. */
export function cellStep(p: Float32Array, g: Float32Array, spans: Span[], x: Float32Array, y: ArrayLike<number>): number {
  const acts: Float32Array[] = [x], last = spans.length - 1;
  spans.forEach((S, l) => {
    const a = acts[l], n = a.length, o = new Float32Array(S.nb);
    for (let j = 0; j < S.nb; j++) { let s = p[S.b + j]; const k = S.w + j * n; for (let i = 0; i < n; i++) s += p[k + i] * a[i]; o[j] = l < last ? Math.max(0, s) : 1 / (1 + Math.exp(-s)); }
    acts.push(o);
  });
  let loss = 0, e = acts[last + 1].map((v, j) => { loss -= Math.log((y[j] ? v : 1 - v) + 1e-12); return v - y[j]; });
  for (let l = last; l >= 0; l--) {
    const a = acts[l], S = spans[l], n = a.length, d = new Float32Array(n);
    for (let j = 0; j < S.nb; j++) {
      const v = e[j];
      if (v === 0 || (l < last && acts[l + 1][j] <= 0)) continue;
      g[S.b + j] += v;
      const k = S.w + j * n;
      for (let i = 0; i < n; i++) { g[k + i] += v * a[i]; d[i] += v * p[k + i]; }
    }
    e = d;
  }
  return loss;
}

export class Adam {
  private m: Float32Array; private v: Float32Array; private t = 0;
  constructor(private p: Float32Array, private decay = 1e-4) { this.m = new Float32Array(p.length); this.v = new Float32Array(p.length); }
  step(g: Float32Array, lr: number) {
    this.t++;
    const a = 1 - 0.9 ** this.t, b = 1 - 0.999 ** this.t;
    for (let i = 0; i < g.length; i++) {
      this.m[i] = 0.9 * this.m[i] + 0.1 * g[i]; this.v[i] = 0.999 * this.v[i] + 0.001 * g[i] * g[i];
      this.p[i] -= lr * (this.m[i] / a / (Math.sqrt(this.v[i] / b) + 1e-8) + this.decay * this.p[i]);
    }
  }
}
