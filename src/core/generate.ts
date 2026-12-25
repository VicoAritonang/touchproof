import { textBox } from './braille';
import { TEXTURES, type Texture } from './drawing';
import { centred, type Chart, type Diagram, type Figure, type Network, type Node, type Part, type Question } from './figure';
import { bbox, blob, centroid, dist, distToSegment, inside, distToPolyline, type Box, type Pt } from './geom';
import { between, pick, rng, shuffle, type Rng } from './rng';

/**
 * Random figures for training and for the benchmark, laid out the way an automatic converter would:
 * scale the picture to the page, swap print for braille, keep everything where it was.
 */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
export function codes(r: Rng, n: number): string[] {
  const s = new Set<string>();
  while (s.size < n) s.add(pick(r, LETTERS.split('')) + pick(r, LETTERS.split('')));
  return [...s];
}

/** Puts labels around a drawing, each beside the part it names, sliding apart only when they collide. */
export function autoLabel(parts: Part[], outer: Box, gap = 1.5): void {
  const c: Pt = [(outer.x0 + outer.x1) / 2, (outer.y0 + outer.y1) / 2];
  const sides = { left: [] as Part[], right: [] as Part[] };
  for (const p of parts) (centroid(p.poly)[0] < c[0] ? sides.left : sides.right).push(p);
  while (Math.abs(sides.left.length - sides.right.length) > 1) {
    const [from, to] = sides.left.length > sides.right.length ? [sides.left, sides.right] : [sides.right, sides.left];
    from.sort((a, b) => Math.abs(centroid(a.poly)[0] - c[0]) - Math.abs(centroid(b.poly)[0] - c[0]));
    to.push(from.shift()!);
  }
  for (const side of ['left', 'right'] as const) {
    const list = sides[side].sort((a, b) => centroid(a.poly)[1] - centroid(b.poly)[1]);
    let y = -Infinity;
    const ys = list.map((p) => (y = Math.max(y + 9, centroid(p.poly)[1])));
    const over = ys.length ? Math.max(0, ys[ys.length - 1] - 190) : 0;
    list.forEach((p, i) => {
      const b = textBox(p.code, [0, 0]), w = b.x1 - b.x0;
      const x = side === 'left' ? Math.max(3 + w / 2, outer.x0 - 5 - w / 2) : Math.min(197 - w / 2, outer.x1 + 5 + w / 2);
      const at: Pt = [x, Math.max(8, ys[i] - over)];
      p.label = { at: centred(p.code, at), tip: tipOf(p, parts, at), gap };
    });
  }
}

/** A spot inside `p` that is not inside one of its smaller parts, as far from edges as possible, or well clear of edges and near `from`. */
export function tipOf(p: Part, parts: readonly Part[], from?: Pt): Pt {
  const b = bbox(p.poly), others = parts.filter((q) => q !== p && inside(centroid(q.poly), p.poly) && size(q) < size(p));
  const spots: { q: Pt; s: number }[] = [];
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const q: Pt = [b.x0 + ((b.x1 - b.x0) * i) / 16, b.y0 + ((b.y1 - b.y0) * j) / 16];
    if (!inside(q, p.poly) || others.some((o) => inside(q, o.poly))) continue;
    const s = Math.min(distToPolyline(q, p.poly, true), ...others.map((o) => distToPolyline(q, o.poly, true)));
    spots.push({ q, s });
  }
  if (!spots.length) return centroid(p.poly);
  const roomy = spots.reduce((a, b) => (b.s > a.s ? b : a));
  if (!from) return roomy.q;
  return spots.filter((z) => z.s >= Math.min(9, 0.8 * roomy.s)).reduce((a, b) => (dist(b.q, from) < dist(a.q, from) ? b : a)).q;
}
const size = (p: Part) => { const b = bbox(p.poly); return (b.x1 - b.x0) * (b.y1 - b.y0); };

export function randomDiagram(seed: number): Diagram {
  const r = rng(seed), n = 5 + Math.floor(r() * 4); // as many parts as the school figures
  const cs = codes(r, n + 1);
  const R = between(r, 56, 68), sx = between(r, 0.95, 1.12);
  const outer = blob(100, 100, R * sx, R, between(r, 0, 0.07), r() * 6);
  const parts: Part[] = [{ id: 'p0', name: `part ${cs[0]}`, code: cs[0], poly: outer, texture: 'none' }];
  for (let tries = 0; parts.length < n && tries < 400; tries++) {
    const nest = parts.length > 1 && r() < 0.18 ? pick(r, parts.slice(1)) : null;
    const host = nest ?? parts[0], hb = bbox(host.poly);
    const rad = nest ? between(r, 3.5, 6) : between(r, 4.5, 20);
    const c: Pt = [between(r, hb.x0, hb.x1), between(r, hb.y0, hb.y1)];
    const poly = blob(c[0], c[1], rad * between(r, 0.8, 1.5), rad, between(r, 0, 0.12), r() * 6, r() * 3);
    if (!poly.every((q) => inside(q, host.poly)) || Math.min(...poly.map((q) => distToPolyline(q, host.poly, true))) < 2) continue;
    const others = parts.slice(1).filter((p) => p !== nest);
    if (others.some((p) => poly.some((q) => inside(q, p.poly) || distToPolyline(q, p.poly, true) < 1.8) || inside(c, p.poly))) continue;
    if (nest && bbox(nest.poly).x1 - bbox(nest.poly).x0 < 3.2 * rad) continue;
    const id = `p${parts.length}`, code = cs[parts.length];
    parts.push({ id, name: `part ${code}`, code, poly, texture: r() < 0.6 ? pick(r, TEXTURES) : 'none' });
  }
  autoLabel(parts, bbox(outer));
  const details = [];
  for (let i = 0, k = Math.floor(r() * 4); i < k; i++) {
    const a = r() * 6.28, q = R * between(r, 0.2, 0.75), at: Pt = [100 + q * Math.cos(a), 100 + q * Math.sin(a)], t = r() * 6.28, l = between(r, 5, 13);
    const pts: Pt[] = [at, [at[0] + l * Math.cos(t), at[1] + l * Math.sin(t)]];
    if (pts.every((z) => inside(z, outer)) && !parts.slice(1).some((p) => pts.some((z) => inside(z, p.poly)))) details.push({ id: `d${i}`, pts });
  }
  const questions: Question[] = parts.map((p) => ({ id: `q-${p.id}`, kind: 'point', target: p.id, text: `Find the label ${p.code}. Put your finger on the part it names.` }));
  return { family: 'diagram', id: `diagram-${seed}`, title: `Diagram ${seed}`, subject: 'Generated', parts, details, questions, removed: [] };
}

export function chartFrom(id: string, title: string, subject: string, bars: Chart['bars'], max: number, step: number, unit: string, texture: Texture, grid = true): Chart {
  const questions: Question[] = [
    { id: 'q-tall', kind: 'tallest', text: 'Which bar is the tallest?' },
    ...bars.map((b): Question => ({ id: `q-${b.id}`, kind: 'value', target: b.id, text: `What is the value of ${b.name} (${b.code})?` })),
  ];
  return { family: 'chart', id, title, subject, bars, max, unit, questions, removed: [], layout: { left: 40, right: 190, top: 22, bottom: 168, fill: 0.55, grid, step, drop: 2, tickGap: 1.5, texture } };
}

export function randomChart(seed: number): Chart {
  const r = rng(seed ^ 0x5bd1e995), n = 3 + Math.floor(r() * 6), cs = codes(r, n);
  const max = pick(r, [10, 20, 50, 100]), step = max / pick(r, [4, 5, 10]);
  const vals = cs.map(() => max * between(r, 0.04, 0.97));
  const bars = cs.map((c, i) => ({ id: `b${i}`, name: `bar ${c}`, code: c, value: +vals[i].toFixed(max >= 50 ? 0 : 1) }));
  return chartFrom(`chart-${seed}`, `Chart ${seed}`, 'Generated', bars, max, Number.isInteger(step) ? step : max / 5, '', r() < 0.7 ? pick(r, TEXTURES) : 'none', r() < 0.7);
}

export function networkFrom(id: string, title: string, subject: string, nodes: Node[], links: [string, string][]): Network {
  return {
    family: 'network', id, title, subject, nodes, links, removed: [],
    questions: nodes.filter((n) => links.some((l) => l.includes(n.id))).map((n) => ({ id: `q-${n.id}`, kind: 'joined', target: n.id, text: `Which circles are joined to ${n.name} (${n.code})?` })),
  };
}

export function randomNetwork(seed: number): Network {
  const r = rng(seed ^ 0x9e3779b9), n = 5 + Math.floor(r() * 4), cs = codes(r, n);
  const nodes: Node[] = [];
  for (let t = 0; nodes.length < n && t < 5000; t++) {
    const at: Pt = [between(r, 18, 182), between(r, 18, 182)];
    if (nodes.every((m) => dist(m.at, at) > 34)) nodes.push({ id: `n${nodes.length}`, name: `node ${cs[nodes.length]}`, code: cs[nodes.length], at, r: 9.5 });
  }
  const links: [string, string][] = [];
  const add = (a: Node, b: Node) => {
    if (a === b || links.some((l) => l.includes(a.id) && l.includes(b.id))) return;
    if (nodes.some((m) => m !== a && m !== b && distToSegment(m.at[0], m.at[1], a.at, b.at) < m.r + 1)) return;
    links.push([a.id, b.id]);
  };
  shuffle(r, nodes).forEach((m, i, all) => { if (i) add(m, all.slice(0, i).sort((p, q) => dist(p.at, m.at) - dist(q.at, m.at))[0]); });
  for (let i = 0; i < n * 0.7; i++) add(pick(r, nodes), pick(r, nodes));
  return networkFrom(`network-${seed}`, `Network ${seed}`, 'Generated', nodes, links);
}

export const randomFigure = (family: Figure['family'], seed: number): Figure =>
  family === 'diagram' ? randomDiagram(seed) : family === 'chart' ? randomChart(seed) : randomNetwork(seed);

