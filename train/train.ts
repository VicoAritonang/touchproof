/**
 * Trains one touch reader from scratch on simulated fingertip pressure. No GPU, no Python.
 *
 *   npx tsx train/train.ts reader 1 10 7      name, seed, minutes, threads
 *
 * The reader drives repairs. The examiner is trained on different pages from a different start and only
 * marks the final exam, so a repair cannot win by pleasing the network that made it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { CLASSES as NAMES } from '../src/core/drawing';
import { TouchNet, type ReaderWeights } from '../src/core/net';
import { gaussian, rng } from '../src/core/rng';
import { Adam, CELL_SIZES, CLASSES, DIL, MARGIN, cellLayout, cellStep, init, mapLayout, mapStep, type Span } from './backprop';

const CH = 24, CROP = 64, CROPS = 2, CELLS = 48;
interface Data { x: Uint8Array; y: Uint8Array; cx: Uint8Array; cy: Uint8Array; n: number; pages: number; cells: number; scale: number; noise: number }
function load(which: string): Data {
  const at = (f: string) => readFileSync(new URL(`./data/${which}/${f}`, import.meta.url)), m = JSON.parse(at('meta.json').toString());
  return { x: at('x.bin'), y: at('y.bin'), cx: at('cx.bin'), cy: at('cy.bin'), ...m };
}
interface Shared { name: string; map: SharedArrayBuffer; cell: SharedArrayBuffer; weight: number[]; seed: number }
type Task = 'map' | 'cell';

if (!isMainThread) {
  const w = workerData as Shared, d = load(w.name), r = rng(w.seed), map = mapLayout(CH), cell = cellLayout();
  const pm = new Float32Array(w.map), pc = new Float32Array(w.cell), weight = Float32Array.from(w.weight), side = CROP + 2 * MARGIN, S = CELL_SIZES[0];
  parentPort!.on('message', (task: Task) => {
    let loss = 0, total = 0;
    const g = new Float32Array(task === 'map' ? map.size : cell.size);
    if (task === 'map') for (let k = 0; k < CROPS; k++) {
      const x = new Float32Array(side * side), y = new Uint8Array(CROP * CROP);
      let p = 0, u = 0, v = 0;
      // Mostly pick crops with something on them. Empty paper is easy.
      for (let t = 0; t < 6; t++) {
        p = Math.floor(r() * d.pages) * d.n * d.n; u = Math.floor(r() * (d.n - CROP + 1)); v = Math.floor(r() * (d.n - CROP + 1));
        let full = 0;
        for (let j = 0; j < CROP; j += 4) for (let i = 0; i < CROP; i += 4) if (d.y[p + (v + j) * d.n + u + i]) full++;
        if (full > 40 || r() < 0.1) break;
      }
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const a = u + i - MARGIN, b = v + j - MARGIN; x[j * side + i] = (a >= 0 && b >= 0 && a < d.n && b < d.n ? d.x[p + b * d.n + a] / d.scale : 0) + d.noise * gaussian(r); }
      for (let j = 0; j < CROP; j++) for (let i = 0; i < CROP; i++) y[j * CROP + i] = d.y[p + (v + j) * d.n + u + i];
      const o = mapStep(pm, g, map.spans, CH, x, y, CROP, weight); loss += o.loss; total += o.weight;
    } else for (let k = 0; k < CELLS; k++) {
      const i = Math.floor(r() * d.cells), x = new Float32Array(S);
      for (let j = 0; j < S; j++) x[j] = d.cx[i * S + j] / d.scale + d.noise * gaussian(r);
      loss += cellStep(pc, g, cell.spans, x, d.cy.subarray(i * 6, i * 6 + 6)); total++;
    }
    parentPort!.postMessage({ g, loss, total }, [g.buffer]);
  });
} else {
  const [name, seed, minutes, threads] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5]];
  const d = load(name), val = load('val'), r = rng(seed * 7919), gauss = () => gaussian(r), map = mapLayout(CH), cell = cellLayout();
  const share = (a: Float32Array) => { const s = new Float32Array(new SharedArrayBuffer(a.byteLength)); s.set(a); return s; };
  const pm = share(init(map.spans, map.size, gauss)), pc = share(init(cell.spans, cell.size, gauss));
  const count = new Float64Array(CLASSES);
  for (let i = 0; i < d.y.length; i += 7) count[d.y[i]]++;
  const weight = [...count].map((c) => Math.min(8, Math.max(1, (Math.max(...count) / c) ** 0.12)));
  const file = fileURLToPath(import.meta.url);
  const workers = Array.from({ length: threads }, (_, i) => new Worker(file, { workerData: { name, map: pm.buffer, cell: pc.buffer, weight, seed: seed * 1000 + i } as Shared, execArgv: ['--import', 'tsx'] }));

  const pack = (): ReaderWeights => {
    const cut = (p: Float32Array, spans: Span[]) => spans.map((s) => ({ w: enc(p.slice(s.w, s.w + s.nw)), b: enc(p.slice(s.b, s.b + s.nb)) }));
    const enc = (a: Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
    return { name, map: { kind: 'map', channels: CH, dilations: DIL, layers: cut(pm, map.spans) }, cell: { kind: 'cell', sizes: CELL_SIZES, layers: cut(pc, cell.spans) } };
  };
  const cellScore = (n: number) => {
    const net = new TouchNet(pack()), q = rng(1), S = CELL_SIZES[0];
    let ok = 0;
    for (let i = 0; i < n; i++) { const x = new Float32Array(S); for (let j = 0; j < S; j++) x[j] = val.cx[i * S + j] / val.scale + val.noise * gaussian(q); const p = net.readCell(x); if (p.every((v, j) => v > 0.5 === (val.cy[i * 6 + j] === 1))) ok++; }
    return ok / n;
  };
  const mapScore = (pages: number) => {
    const net = new TouchNet(pack()), q = rng(2), N = val.n * val.n, inter = new Float64Array(CLASSES), union = new Float64Array(CLASSES);
    for (let k = 0; k < pages; k++) {
      const x = new Float32Array(N);
      for (let i = 0; i < N; i++) x[i] = val.x[k * N + i] / val.scale + val.noise * gaussian(q);
      const p = net.feel(x, val.n, val.n, CLASSES);
      for (let i = 0; i < N; i++) { let b = 0; for (let c = 1; c < CLASSES; c++) if (p[i * CLASSES + c] > p[i * CLASSES + b]) b = c; const t = val.y[k * N + i]; if (b === t) inter[t]++; union[b]++; if (b !== t) union[t]++; }
    }
    return NAMES.map((n, c) => [n, inter[c] / Math.max(1, union[c])] as const);
  };

  const once = (task: Task) => Promise.all(workers.map((w) => new Promise<{ g: Float32Array; loss: number; total: number }>((ok, bad) => { w.once('message', ok); w.once('error', bad); w.postMessage(task); })));
  async function fit(task: Task, p: Float32Array, mins: number, lr: number, report: () => string) {
    const opt = new Adam(p), t0 = Date.now();
    let step = 0, said = t0, avg = 0;
    for (;;) {
      const f = (Date.now() - t0) / 60000 / mins;
      if (f >= 1) break;
      const parts = await once(task), g = parts[0].g, total = parts.reduce((s, q) => s + q.total, 0);
      for (const q of parts.slice(1)) for (let i = 0; i < g.length; i++) g[i] += q.g[i];
      for (let i = 0; i < g.length; i++) g[i] /= total;
      avg = 0.98 * avg + 0.02 * (parts.reduce((s, q) => s + q.loss, 0) / total);
      opt.step(g, lr * Math.min(1, (step + 1) / 100) * (0.5 + 0.5 * Math.cos(Math.PI * f)) + 1e-5);
      step++;
      for (const w of workers) w.removeAllListeners('error');
      if (Date.now() - said > 45000) { said = Date.now(); console.log(`${task} ${(100 * f).toFixed(0)}% step ${step} loss ${avg.toFixed(4)} ${report()}`); }
    }
    console.log(`${task} done after ${step} steps, loss ${avg.toFixed(4)}`);
  }

  await fit('cell', pc, minutes * 0.25, 2e-3, () => `cells right ${(100 * cellScore(1500)).toFixed(1)}%`);
  await fit('map', pm, minutes * 0.75, 5e-3, () => mapScore(3).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(' '));
  for (const w of workers) await w.terminate();
  const dir = new URL('../src/core/weights/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${name}.json`, dir), JSON.stringify(pack()));
  const report = { parameters: map.size + cell.size, minutes, pages: d.pages, brailleCells: d.cells, unseenCellsRight: cellScore(val.cells), overlapWithTruth: Object.fromEntries(mapScore(val.pages)) };
  writeFileSync(new URL(`./${name}.report.json`, import.meta.url), JSON.stringify(report, null, 1));
  writeFileSync(new URL('../src/data/networks.json', import.meta.url), JSON.stringify({ parameters: report.parameters }));
  console.log(JSON.stringify(report));
}
