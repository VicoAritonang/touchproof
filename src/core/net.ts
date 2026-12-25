/** Runs the trained touch networks in plain TypeScript: no server, no key, no download beyond the weights. */
export interface MapWeights { kind: 'map'; channels: number; dilations: number[]; layers: { w: string; b: string }[] }
export interface CellWeights { kind: 'cell'; sizes: number[]; layers: { w: string; b: string }[] }
export interface ReaderWeights { name: string; map: MapWeights; cell: CellWeights }

function floats(b64: string): Float32Array {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Float32Array(u.buffer);
}

export class TouchNet {
  readonly name: string;
  private map: { w: Float32Array; b: Float32Array }[];
  private dil: number[];
  private ch: number;
  private cell: { w: Float32Array; b: Float32Array }[];
  private sizes: number[];

  constructor(j: ReaderWeights) {
    this.name = j.name;
    this.map = j.map.layers.map((l) => ({ w: floats(l.w), b: floats(l.b) }));
    this.dil = j.map.dilations; this.ch = j.map.channels;
    this.cell = j.cell.layers.map((l) => ({ w: floats(l.w), b: floats(l.b) }));
    this.sizes = j.cell.sizes;
  }

  /**
   * Feels a grid of taxels. Every output depends only on the 8.8 mm around it, less than one fingertip.
   * Empty paper is skimmed: where nothing within reach rises above the noise, the answer is the one the
   * network gives for flat paper.
   */
  feel(x: Float32Array, w: number, h: number, classes: number, skim = 0.17): Float32Array {
    const reach = this.dil.reduce((a, b) => a + b, 0), runs = findRuns(x, w, h, skim, reach);
    let planes: Float32Array[] = [x], flat = [0];
    this.dil.forEach((d, l) => {
      const L = this.map[l], n = flat.length;
      flat = Array.from({ length: this.ch }, (_, o) => { let s = L.b[o]; for (let c = 0; c < n; c++) for (let k = 0; k < 9; k++) s += L.w[(o * n + c) * 9 + k] * flat[c]; return Math.max(0, s); });
      planes = conv(planes, w, h, L, flat, d, runs);
    });
    const { w: W, b } = this.map[this.dil.length], z = new Float32Array(classes), out = new Float32Array(w * h * classes);
    const answer = (at: (c: number) => number) => {
      let top = -Infinity, sum = 0;
      for (let k = 0; k < classes; k++) { let s = b[k]; for (let c = 0; c < this.ch; c++) s += W[k * this.ch + c] * at(c); z[k] = s; if (s > top) top = s; }
      for (let k = 0; k < classes; k++) sum += z[k] = Math.exp(z[k] - top);
      for (let k = 0; k < classes; k++) z[k] /= sum;
    };
    answer((c) => flat[c]);
    for (let i = 0; i < w * h; i++) for (let k = 0; k < classes; k++) out[i * classes + k] = z[k];
    for (let r = 0; r < runs.length; r += 3) for (let i = runs[r] * w + runs[r + 1]; i < runs[r] * w + runs[r + 2]; i++) { answer((c) => planes[c][i]); for (let k = 0; k < classes; k++) out[i * classes + k] = z[k]; }
    return out;
  }

  /** Reads one braille cell: the probability that each of the six dots is raised. */
  readCell(patch: Float32Array): Float32Array {
    let a = patch;
    this.cell.forEach((L, l) => {
      const n = this.sizes[l], m = this.sizes[l + 1], o = new Float32Array(m);
      for (let j = 0; j < m; j++) { let s = L.b[j]; for (let i = 0; i < n; i++) s += L.w[j * n + i] * a[i]; o[j] = l < this.cell.length - 1 ? Math.max(0, s) : 1 / (1 + Math.exp(-s)); }
      a = o;
    });
    return a;
  }
}

/** Stretches of each row, as [row, from, to], that lie within reach of something raised. */
function findRuns(x: Float32Array, w: number, h: number, skim: number, reach: number): number[] {
  const near = new Uint8Array(w * h), wide = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let i = 0, till = -1; i < w; i++) {
    if (i + reach < w && x[y * w + i + reach] > skim) till = i + 2 * reach;
    if (i === 0) for (let k = 0; k < reach && k < w; k++) if (x[y * w + k] > skim) till = Math.max(till, k + reach);
    if (i <= till) near[y * w + i] = 1;
  }
  for (let y = 0; y < h; y++) for (let q = Math.max(0, y - reach); q <= Math.min(h - 1, y + reach); q++) for (let i = 0; i < w; i++) if (near[q * w + i]) wide[y * w + i] = 1;
  const out: number[] = [];
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (wide[y * w + i]) { const from = i; while (i < w && wide[y * w + i]) i++; out.push(y, from, i); }
  return out;
}

function conv(inp: Float32Array[], w: number, h: number, L: { w: Float32Array; b: Float32Array }, flat: number[], d: number, runs: number[]): Float32Array[] {
  return flat.map((rest, o) => {
    const acc = new Float32Array(w * h).fill(rest);
    for (let r = 0; r < runs.length; r += 3) {
      const y = runs[r], m = y * w, u = y >= d ? m - d * w : -1, v = y + d < h ? m + d * w : -1;
      acc.fill(L.b[o], m + runs[r + 1], m + runs[r + 2]);
      for (let c = 0; c < inp.length; c++) {
        const src = inp[c], k = (o * inp.length + c) * 9;
        const k0 = L.w[k], k1 = L.w[k + 1], k2 = L.w[k + 2], k3 = L.w[k + 3], k4 = L.w[k + 4], k5 = L.w[k + 5], k6 = L.w[k + 6], k7 = L.w[k + 7], k8 = L.w[k + 8];
        for (let x = runs[r + 1]; x < runs[r + 2]; x++) {
          const l = x >= d, q = x + d < w;
          let s = k4 * src[m + x];
          if (l) s += k3 * src[m + x - d];
          if (q) s += k5 * src[m + x + d];
          if (u >= 0) { s += k1 * src[u + x]; if (l) s += k0 * src[u + x - d]; if (q) s += k2 * src[u + x + d]; }
          if (v >= 0) { s += k7 * src[v + x]; if (l) s += k6 * src[v + x - d]; if (q) s += k8 * src[v + x + d]; }
          acc[m + x] += s;
        }
      }
      for (let i = m + runs[r + 1]; i < m + runs[r + 2]; i++) if (acc[i] < 0) acc[i] = 0;
    }
    return acc;
  });
}
