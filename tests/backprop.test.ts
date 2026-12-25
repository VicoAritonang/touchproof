import { describe, expect, it } from 'vitest';
import { K } from '../src/core/drawing';
import { TouchNet, type ReaderWeights } from '../src/core/net';
import { gaussian, rng } from '../src/core/rng';
import { CELL_SIZES, DIL, MARGIN, cellLayout, cellStep, init, mapLayout, mapStep } from '../train/backprop';

const r = rng(5), g = () => gaussian(r);
const b64 = (a: Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

/** Compares the gradient with a finite difference in random directions. */
function agrees(p: Float32Array, grad: Float32Array, loss: () => number) {
  for (let k = 0; k < 5; k++) {
    const dir = p.map(() => g() * 1e-3), at = p.slice(), eps = 0.5;
    p.set(at.map((v, i) => v + eps * dir[i])); const up = loss();
    p.set(at.map((v, i) => v - eps * dir[i])); const down = loss();
    p.set(at);
    const want = (up - down) / (2 * eps), got = grad.reduce((s, v, i) => s + v * dir[i], 0);
    expect(Math.abs(got - want)).toBeLessThan(0.02 * Math.abs(want) + 2e-3);
  }
}

describe('training code', () => {
  const ch = 4, n = 6, side = n + 2 * MARGIN;
  const map = mapLayout(ch), cell = cellLayout(), pm = init(map.spans, map.size, g), pc = init(cell.spans, cell.size, g);
  const x = Float32Array.from({ length: side * side }, () => r()), y = Uint8Array.from({ length: n * n }, () => Math.floor(r() * K)), w = new Float32Array(K).fill(1);
  const cx = Float32Array.from({ length: CELL_SIZES[0] }, () => r()), cy = [1, 0, 1, 1, 0, 0];

  it('has the right gradient for the map network', () => {
    const grad = new Float32Array(map.size);
    mapStep(pm, grad, map.spans, ch, x, y, n, w);
    agrees(pm, grad, () => mapStep(pm, new Float32Array(map.size), map.spans, ch, x, y, n, w).loss);
  });
  it('has the right gradient for the braille network', () => {
    const grad = new Float32Array(cell.size);
    cellStep(pc, grad, cell.spans, cx, cy);
    agrees(pc, grad, () => cellStep(pc, new Float32Array(cell.size), cell.spans, cx, cy));
  });
  it('matches the network that runs in the browser', () => {
    const cut = (p: Float32Array, s: { w: number; nw: number; b: number; nb: number }[]) => s.map((q) => ({ w: b64(p.slice(q.w, q.w + q.nw)), b: b64(p.slice(q.b, q.b + q.nb)) }));
    const net = new TouchNet({ name: 't', map: { kind: 'map', channels: ch, dilations: DIL, layers: cut(pm, map.spans) }, cell: { kind: 'cell', sizes: CELL_SIZES, layers: cut(pc, cell.spans) } } satisfies ReaderWeights);
    const probs = net.feel(x, side, side, K);
    let loss = 0;
    for (let i = 0; i < n * n; i++) loss -= Math.log(probs[(((i / n) | 0) + MARGIN) * side * K + ((i % n) + MARGIN) * K + y[i]]);
    expect(mapStep(pm, new Float32Array(map.size), map.spans, ch, x, y, n, w).loss).toBeCloseTo(loss, 3);
    const q = net.readCell(cx);
    expect(cellStep(pc, new Float32Array(cell.size), cell.spans, cx, cy)).toBeCloseTo(-cy.reduce((s, v, j) => s + Math.log(v ? q[j] : 1 - q[j]), 0), 4);
  });
});
