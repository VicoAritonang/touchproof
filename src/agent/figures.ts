import type { FigureState, ScenePart, Spec } from '../../shared/protocol';
import { textBox } from '../core/braille';
import { chartGeometry, type Bar, type Chart, type Diagram, type Figure, type Node, type Part, type Question } from '../core/figure';
import { autoLabel, chartFrom, networkFrom, tipOf } from '../core/generate';
import { bbox, blob, boxCenter, boxGap, boxPoly, centroid, dist, distToPolyline, distToSegment, inside, pointBoxGap, scalePoly, type Box, type Pt } from '../core/geom';
import { cross } from '../core/lint';
import { codeOf } from '../core/tracing';

/** Everything that has a name and a place: parts, bars or circles. */
export type Named = Part | Bar | Node;
export const named = (f: Figure): Named[] => (f.family === 'diagram' ? f.parts.filter((p) => p.label) : f.family === 'chart' ? f.bars : f.nodes);
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Finds a part by name or code. Models and people both drop articles and capitals. */
export function find(f: Figure, name: string): Named | undefined {
  const q = plain(name).replace(/^(the|a|an) /, ''), all = named(f);
  return all.find((x) => plain(x.name) === q || x.code === q) ?? all.find((x) => plain(x.name).includes(q) || (q.length > 3 && q.includes(plain(x.name))));
}

export function shapeOf(f: Figure, id: string): Pt[] | null {
  if (f.family === 'diagram') return f.parts.find((p) => p.id === id)?.poly ?? null;
  if (f.family === 'chart') { const b = chartGeometry(f).bars.find((x) => x.bar.id === id); return b ? boxPoly({ x0: b.x0 - 2, x1: b.x1 + 2, y0: b.y - 2, y1: f.layout.bottom + 14 }) : null; }
  const n = f.nodes.find((x) => x.id === id);
  return n ? blob(n.at[0], n.at[1], n.r + 3, n.r + 3) : null;
}

const pointAt = (parts: Part[]): Question[] => parts.filter((p) => p.label).map((p) => ({ id: `q-${p.id}`, kind: 'point', target: p.id, text: `Put your finger on the ${p.name}.` }));
export function questionsOf(f: Figure): Question[] {
  if (f.family === 'diagram') return pointAt(f.parts);
  if (f.family === 'chart') return chartFrom(f.id, f.title, f.subject, f.bars, f.max, f.layout.step, f.unit, 'none').questions;
  return networkFrom(f.id, f.title, f.subject, f.nodes, f.links).questions;
}

/** A scale with whole braille numbers that ends just above the tallest bar. */
export function scaleFor(values: number[]): { step: number; max: number } {
  const top = Math.max(...values, 0.001), e = 10 ** Math.floor(Math.log10(top / 5));
  let step = [1, 2, 2.5, 5, 10].map((k) => k * e).find((k) => k >= top / 5)!;
  if (step < 1) step = 1;
  if (step % 1) step = Math.ceil(step);
  return { step, max: Math.max(2, Math.ceil(top / step)) * step };
}

export class CannotDraw extends Error {}
const need = (ok: unknown, why: string) => { if (!ok) throw new CannotDraw(why); };
const COLORS = ['#f7dfc8', '#8ecae6', '#f2b134', '#a48bc7', '#e07a5f', '#9ad1a4', '#e9c46a', '#c9ada7'];
const clean = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, 40);

/** Turns a description into a figure in millimetres. The model says what is in it. This code decides where it goes. */
export function build(id: string, title: string, subject: string, s: Spec): Figure {
  const used: string[] = [], code = (n: string) => { const c = codeOf(n, used); used.push(c); return c; };
  const unique = (names: string[]) => { const l = names.map(clean).filter(Boolean); need(new Set(l.map(plain)).size === l.length, 'Two parts have the same name.'); return l; };
  title = clean(title) || 'New figure';
  if (s.kind === 'chart') {
    const names = unique(s.bars.map((b) => b.name));
    need(names.length >= 2 && names.length <= 9, 'A chart needs 2 to 9 bars.');
    need(s.bars.every((b) => Number.isFinite(b.value) && b.value >= 0) && s.bars.some((b) => b.value > 0), 'Every value must be zero or more, and one must be above zero.');
    const { step, max } = scaleFor(s.bars.map((b) => b.value));
    return chartFrom(id, title, subject, s.bars.map((b, i) => ({ id: `b${i}`, name: names[i], code: code(names[i]), value: b.value })), max, step, s.unit, 'dots', false);
  }
  if (s.kind === 'network') {
    const names = unique(s.items);
    need(names.length >= 3 && names.length <= 8, 'A network needs 3 to 8 items.');
    const key = (x: string) => names.findIndex((n) => plain(n) === plain(x));
    const links = s.links.map((l): [string, string] => [`n${key(l.from)}`, `n${key(l.to)}`]).filter(([a, b], i, all) => a !== b && !a.includes('-') && !b.includes('-') && all.findIndex((z) => z.includes(a) && z.includes(b)) === i);
    need(links.length, 'No link joins two of the items by their exact names.');
    const at = arrange(names.length, links.map(([a, b]) => [+a.slice(1), +b.slice(1)]), s.arrangement === 'ring');
    return networkFrom(id, title, subject, names.map((name, i) => ({ id: `n${i}`, name, code: code(name), at: at[i], r: 10.5 })), links);
  }
  const part = (name: string, poly: Pt[], i: number, texture: Part['texture'] = 'none'): Part => ({ id: `p${i}`, name, code: code(name), poly, texture, color: COLORS[i % COLORS.length] });
  let parts: Part[], bare = false;
  if (s.kind === 'rings') {
    const names = unique(s.parts_outside_in), n = names.length;
    need(n >= 2 && n <= 5, 'Nested parts need 2 to 5 names.');
    parts = names.map((name, i) => part(name, blob(100, 100, (66 * (n - i)) / n, (66 * (n - i)) / n), i));
  } else if (s.kind === 'layers') {
    const names = unique(s.parts_top_down), n = names.length;
    need(n >= 2 && n <= 5, 'Layers need 2 to 5 names.');
    const top = 28, bottom = 172, gap = 4.6, h = (bottom - top - gap * (n + 1)) / n;
    parts = [part(clean(s.whole) || title, boxPoly({ x0: 40, x1: 160, y0: top, y1: bottom }), 0), ...names.map((name, i) => { const y0 = top + gap + i * (h + gap); return part(name, boxPoly({ x0: 40 + gap, x1: 160 - gap, y0, y1: y0 + h }), i + 1, i % 2 ? 'dots' : 'none'); })];
    bare = true;
  } else {
    const names = unique([s.whole || title, ...s.parts.map((p) => p.name)]);
    need(s.parts.length >= 1 && s.parts.length <= 7, 'A scene needs 1 to 7 parts.');
    parts = [part(names[0], blob(100, 100, 68, 64), 0), ...place(s.parts).map((poly, i) => part(names[i + 1], poly, i + 1))];
  }
  autoLabel(parts, bbox(parts[0].poly), 2.5);
  // A frame around layers has no room of its own for a finger, so it goes without a label.
  if (bare) delete parts[0].label;
  return { family: 'diagram', id, title, subject, parts, details: [], removed: [], questions: pointAt(parts) } satisfies Diagram;
}

const SPOT: Record<ScenePart['place'], Pt> = { 'top left': [-0.6, -0.6], top: [0, -0.68], 'top right': [0.6, -0.6], left: [-0.68, 0], middle: [0, 0], right: [0.68, 0], 'bottom left': [-0.6, 0.6], bottom: [0, 0.68], 'bottom right': [0.6, 0.6] };
const SIZE = { small: 6, medium: 10, large: 18 };
const shaped = (p: ScenePart, c: Pt, r: number): Pt[] => p.shape === 'box' ? boxPoly({ x0: c[0] - r * 0.95, x1: c[0] + r * 0.95, y0: c[1] - r * 0.7, y1: c[1] + r * 0.7 })
  : p.shape === 'triangle' ? [[c[0], c[1] - r], [c[0] + r * 0.9, c[1] + r * 0.7], [c[0] - r * 0.9, c[1] + r * 0.7]] : blob(c[0], c[1], p.shape === 'tall' ? r * 0.6 : r, p.shape === 'oval' ? r * 0.62 : r);

/** Puts parts where they were asked to be, then pushes them apart until fingers fit between them. */
function place(list: ScenePart[]): Pt[][] {
  const host = list.map((p) => (p.inside ? list.findIndex((q) => plain(q.name) === plain(p.inside!)) : -1)).map((h, i) => (h === i ? -1 : h));
  const holds = (i: number) => host.filter((h) => h === i).length;
  const top = list.map((_, i) => i).filter((i) => host[i] < 0 || host[host[i]] >= 0);
  for (let shrink = 1; ; shrink *= 0.93) {
    const r = list.map((p, i) => Math.max(4.5, (holds(i) ? 21 : SIZE[p.size]) * shrink));
    const c: Pt[] = list.map((p) => [100 + SPOT[p.place][0] * 48, 100 + SPOT[p.place][1] * 45]);
    let calm = false;
    for (let k = 0; k < 300 && !calm; k++) {
      calm = true;
      for (const i of top) for (const j of top) if (i < j) {
        const d = Math.max(0.01, dist(c[i], c[j])), want = r[i] + r[j] + 5;
        if (d < want - 0.05) { const u: Pt = d > 0.02 ? [(c[j][0] - c[i][0]) / d, (c[j][1] - c[i][1]) / d] : [Math.cos(i + j), Math.sin(i + j)], m = (want - d) / 2; c[i] = [c[i][0] - u[0] * m, c[i][1] - u[1] * m]; c[j] = [c[j][0] + u[0] * m, c[j][1] + u[1] * m]; calm = false; }
      }
      for (const i of top) { const x = c[i][0] - 100, y = c[i][1] - 100, l = Math.hypot(x, y), room = 63 - r[i] - 5; if (l > room + 0.05) { c[i] = [100 + (x / l) * room, 100 + (y / l) * room]; calm = false; } }
    }
    if (!calm && shrink > 0.3) continue;
    list.forEach((_, i) => { if (top.includes(i)) return; const h = host[i], n = holds(h), k = host.slice(0, i).filter((x) => x === h).length; r[i] = Math.min(r[i], r[h] * (n > 1 ? 0.27 : 0.38)); const a = (k / n) * 6.283; c[i] = n > 1 ? [c[h][0] + Math.cos(a) * r[h] * 0.45, c[h][1] + Math.sin(a) * r[h] * 0.45] : c[h]; });
    return list.map((p, i) => shaped(holds(i) && p.shape !== 'circle' ? { ...p, shape: 'circle' } : p, c[i], r[i]));
  }
}

/** Seats items on a circle. A web may trade seats until as few lines as possible cross. */
function arrange(n: number, links: [number, number][], ring: boolean): Pt[] {
  const seat = (i: number): Pt => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [100 + 74 * Math.cos(a), 100 + 74 * Math.sin(a)]; };
  let best = Array.from({ length: n }, (_, i) => i);
  if (ring) return best.map(seat);
  const cost = (o: number[]) => {
    const at = o.map(seat); let c = 0;
    links.forEach(([a, b], i) => { c += dist(at[a], at[b]) / 400; at.forEach((p, k) => { if (k !== a && k !== b && distToSegment(p[0], p[1], at[a], at[b]) < 14) c += 3; }); links.slice(i + 1).forEach(([d, e]) => { if (new Set([a, b, d, e]).size === 4 && cross(at[a], at[b], at[d], at[e])) c += 1; }); });
    return c;
  };
  let low = cost(best);
  for (let k = 0, r = 7; k < 1500 && low > 0; k++) { r = (r * 16807) % 2147483647; const i = r % n, j = (r >> 8) % n, o = [...best]; [o[i], o[j]] = [o[j], o[i]]; const c = cost(o); if (c < low) { low = c; best = o; } }
  return best.map(seat);
}

export interface Edit { action: string; target: string; value: string }
/** Changes a figure on request. This is an edit by a person's wish, so unlike a repair it may change facts. */
export function edit(f0: Figure, id: string, edits: Edit[]): { figure: Figure; done: string[]; failed: string[] } {
  let f: Figure = structuredClone(f0);
  f.id = id; f.removed = [];
  const done: string[] = [], failed: string[] = [], used = () => named(f).map((x) => x.code);
  for (const e of edits.slice(0, 12)) {
    const t = find(f, e.target), n = Number(String(e.value).replace(',', '.').replace(/[^\d.-]/g, ''));
    const ok = (what: string) => { done.push(what); };
    if (!t) { failed.push(`No part is called "${e.target}"`); continue; }
    if (e.action === 'rename' && clean(e.value)) { const was = t.name; t.name = clean(e.value); t.code = codeOf(t.name, used().filter((c) => c !== t.code)); ok(`${was} is now ${t.name}`); }
    else if (e.action === 'remove' && named(f).length > 2 && !(f.family === 'diagram' && t === f.parts[0])) {
      if (f.family === 'diagram') f.parts = f.parts.filter((p) => p !== t); else if (f.family === 'chart') f.bars = f.bars.filter((b) => b !== t); else { f.nodes = f.nodes.filter((x) => x !== t); f.links = f.links.filter((l) => !l.includes(t.id)); }
      ok(`${t.name} removed`);
    } else if (e.action === 'texture' && ['none', 'dots', 'stripes', 'diagonal'].includes(e.value)) {
      if (f.family === 'diagram') (t as Part).texture = e.value as Part['texture']; else if (f.family === 'chart') f.layout.texture = e.value as Part['texture']; else { failed.push('Circles have no texture'); continue; }
      ok(`${f.family === 'chart' ? 'Bars' : t.name} filled with ${e.value}`);
    } else if (e.action === 'enlarge' && Number.isFinite(n) && n >= 40 && n <= 250 && f.family === 'diagram' && t !== f.parts[0]) {
      const p = t as Part, c = centroid(p.poly), holds = (a: Pt[], b: Pt[]) => b.every((q) => inside(q, a));
      const hold = f.parts.filter((q) => q !== p && holds(q.poly, p.poly)).sort((a, b) => width(a) - width(b))[0] ?? f.parts[0];
      // A part may grow until it would leave its surroundings or run into a neighbour.
      const near = f.parts.filter((q) => q !== p && q !== hold && !holds(q.poly, p.poly) && !holds(p.poly, q.poly)), fits = (z: Pt[]) => z.every((q) => inside(q, hold.poly) && near.every((o) => distToPolyline(q, o.poly, true) > 2.5 && !inside(q, o.poly)));
      let k = n / 100;
      while (k > 1 && !fits(scalePoly(p.poly, c, k))) k -= 0.05;
      if (n > 100 && k < 1.04) { failed.push(`There is no room to make ${p.name} larger`); continue; }
      p.poly = scalePoly(p.poly, c, k); if (p.label) p.label.tip = tipOf(p, f.parts);
      ok(k > 1 ? `${p.name} is ${Math.round(k * 100 - 100)}% larger${n / 100 - k > 0.04 ? `, not ${n - 100}%, because there is no more room` : ''}` : `${p.name} is ${Math.round(100 - k * 100)}% smaller`);
    } else if (e.action === 'value' && f.family === 'chart' && Number.isFinite(n) && n >= 0) {
      (t as Bar).value = n;
      const c: Chart = f, { step, max } = scaleFor(c.bars.map((b) => b.value));
      c.max = max; c.layout.step = step; ok(`${t.name} set to ${n}`);
    } else if ((e.action === 'join' || e.action === 'unjoin') && f.family === 'network') {
      const o = find(f, e.value) as Node | undefined, has = (l: [string, string]) => !!o && l.includes(t.id) && l.includes(o.id);
      if (!o || o === t) { failed.push(`No part is called "${e.value}"`); continue; }
      f.links = e.action === 'join' ? (f.links.some(has) ? f.links : [...f.links, [t.id, o.id]]) : f.links.filter((l) => !has(l));
      ok(`${t.name} and ${o.name} ${e.action === 'join' ? 'joined' : 'separated'}`);
    } else failed.push(`Cannot ${e.action} ${t.name}${e.value ? ` with "${e.value}"` : ''}`);
  }
  f = { ...f, questions: questionsOf(f) } as Figure;
  return { figure: f, done, failed };
}
const width = (p: Part) => { const b = bbox(p.poly); return b.x1 - b.x0; };

/** One property at a time, for experiments. */
export function vary(f0: Figure, change: 'label_gap' | 'part_size' | 'texture', part: string | null, v: number): Figure {
  const f = structuredClone(f0);
  if (change === 'label_gap') {
    const g = Math.max(0, Math.min(12, v));
    if (f.family === 'diagram') for (const p of f.parts) { if (p.label) p.label.gap = g; } else if (f.family === 'chart') { f.layout.drop = g; f.layout.tickGap = g; } else throw new CannotDraw('Labels sit inside the circles of a network, so there is no gap to change. Try part_size.');
  } else if (change === 'texture') {
    if (!v) { if (f.family === 'diagram') for (const p of f.parts) p.texture = 'none'; else if (f.family === 'chart') f.layout.texture = 'none'; else throw new CannotDraw('A network has no textures.'); }
  } else {
    const k = Math.max(30, Math.min(220, v)) / 100;
    if (f.family === 'network') for (const n of f.nodes) n.r *= Math.min(k, 1.5);
    else if (f.family === 'chart') f.layout.fill = Math.min(0.9, f.layout.fill * k);
    else { const p = part ? find(f, part) as Part | undefined : undefined; if (!p) throw new CannotDraw('Name the part to resize.'); p.poly = scalePoly(p.poly, centroid(p.poly), k); if (p.label) p.label.tip = tipOf(p, f.parts); }
  }
  return f;
}

const side = (x: number, lo: string, mid: string, hi: string) => (x < 70 ? lo : x > 130 ? hi : mid);
const where = (c: Pt) => { const y = side(c[1], 'near the top', '', 'near the bottom'), x = side(c[0], 'on the left', '', 'on the right'); return x || y ? [y, x].filter(Boolean).join(', ') : 'in the middle'; };
const cm = (mm: number) => { const v = Math.round(mm / 5) / 2; return v < 1 ? 'less than 1 cm' : `${v} cm`; };
const heading = (a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.abs(dx) > 1.2 * Math.abs(dy) / 2.2, v = Math.abs(dy) > Math.abs(dx) / 2.2; return [v ? (dy > 0 ? 'down' : 'up') : '', h ? (dx > 0 ? 'to the right' : 'to the left') : ''].filter(Boolean).join(' and '); };
const spell = (c: string) => [...c].join(' ');

/** The way to a part for a hand, measured on the figure. No model has a say in this. */
export function directions(f: Figure, x: Named, from?: Pt): string {
  if (f.family === 'diagram') {
    const p = x as Part;
    if (!p.label) return `${p.name} has no label. It is the outline around everything.`;
    const c = boxCenter(textBox(p.code, p.label.at)), tip = p.label.tip, steps = 60;
    const met: string[] = [];
    let was = f.parts.filter((q) => inside(c, q.poly)).map((q) => q.name).join();
    for (let i = 1; i <= steps; i++) { const q: Pt = [c[0] + ((tip[0] - c[0]) * i) / steps, c[1] + ((tip[1] - c[1]) * i) / steps], now = f.parts.filter((z) => inside(q, z.poly)); const key = now.map((z) => z.name).join(); if (key !== was) { was = key; const nw = now[now.length - 1]; if (nw && nw !== p && !met.includes(nw.name)) met.push(nw.name); } }
    const start = from ? `The label ${spell(p.code)} is ${heading(from, c)} from your finger, about ${cm(dist(from, c))} away.` : `Find the label ${spell(p.code)}, ${where(c)}.`;
    return `${start} Its line runs ${heading(c, tip)} for about ${cm(dist(c, tip))}${met.length ? `, over the edge of ${met.join(' and ')}` : ''}. Where the line ends, you are on the ${p.name}.`;
  }
  if (f.family === 'chart') {
    const g = chartGeometry(f), i = g.bars.findIndex((b) => b.bar.id === x.id), b = g.bars[i];
    return `Follow the bottom line from the left. ${x.name}, label ${spell(x.code)}, is bar ${i + 1} of ${g.bars.length}. Go up the bar for ${cm(f.layout.bottom - b.y)} to its top, then left to the numbers.`;
  }
  const n = x as Node, a = Math.round((Math.atan2(n.at[0] - 100, 100 - n.at[1]) / (2 * Math.PI)) * 12 + 12) % 12 || 12;
  const to = f.links.filter((l) => l.includes(n.id)).map((l) => f.nodes.find((m) => m.id === (l[0] === n.id ? l[1] : l[0]))!.name);
  return dist(n.at, [100, 100]) < 25 ? `The circle ${spell(n.code)} is in the middle. Lines lead from it to ${to.join(', ')}.` : `The circle ${spell(n.code)} is at ${a} o'clock. ${to.length === 1 ? 'One line leads' : `${to.length} lines lead`} from it, to ${to.join(', ')}.`;
}

/** Where the finger left the line it was following and what lies there, measured on the page. The guide only has to repeat it. */
export function whereLost(f: Figure, x: Named, path: readonly Pt[]): string | null {
  const p = x as Part;
  if (f.family !== 'diagram' || !p.label) return null;
  const c = boxCenter(textBox(p.code, p.label.at)), tip = p.label.tip, end = path[path.length - 1], off = (q: Pt) => distToSegment(q[0], q[1], c, tip);
  const mm = (v: number) => (v < 1 ? 'less than 1 mm' : `${Math.round(v)} mm`), edgeAt = (q: Pt) => f.parts.filter((z) => distToPolyline(q, z.poly, true) < 5).sort((a, b) => distToPolyline(q, a.poly, true) - distToPolyline(q, b.poly, true))[0];
  if (path.length < 2) {
    const own = textBox(p.code, p.label.at), ring = boxPoly(own);
    const by = f.parts.flatMap((q) => (q === p || !q.label ? [] : [{ what: `the braille of the label for ${q.name}`, gap: boxGap(own, textBox(q.code, q.label.at)) }]));
    for (const q of f.parts) by.push({ what: `the edge of the ${q.name}`, gap: Math.min(...ring.map((r) => distToPolyline(r, q.poly, true))) });
    const n = by.sort((a, b) => a.gap - b.gap)[0];
    return `The finger could not read the braille of this label, so it never started.${n && n.gap < 6 ? ` The nearest thing to it is ${n.what}, ${mm(n.gap)} away.` : ''}`;
  }
  if (off(path[0]) > 8) return `It took another label for ${spell(p.code)}.`;
  const gone = path.findIndex((q, i) => i > 0 && off(q) > 3);
  if (gone < 0) { const e = edgeAt(end); return dist(end, tip) > 4 ? `It stayed on the line but stopped ${cm(dist(end, tip))} before the end.${e ? ` The edge of the ${e.name} is right there.` : ''}` : 'It followed the line to its end.'; }
  const at = path[Math.max(0, gone - 1)], so = `It followed the line for ${cm(dist(c, at))} and then left it.`;
  const near = f.parts.flatMap((q) => (q === p || !q.label ? [] : [{ q, line: distToSegment(at[0], at[1], boxCenter(textBox(q.code, q.label.at)), q.label.tip), text: pointBoxGap(at, textBox(q.code, q.label.at)), later: distToSegment(end[0], end[1], boxCenter(textBox(q.code, q.label.at)), q.label.tip) }]));
  const took = near.filter((n) => n.line < 6 && n.later < 4).sort((a, b) => a.line - b.line)[0];
  if (took) return `${so} The line of the label for ${took.q.name} passes right there, and the finger went on along that one.`;
  const text = near.filter((n) => n.text < 4).sort((a, b) => a.text - b.text)[0];
  if (text) return `${so} The braille of the label for ${text.q.name} stands right there.`;
  const edge = edgeAt(at);
  return `${so} ${edge ? `The edge of the ${edge.name} is right there.` : 'Nothing else is close to that place.'}`;
}

/** The names and facts of a figure, short enough to send with every message. */
export function describe(f: Figure): Pick<FigureState, 'id' | 'title' | 'kind' | 'parts' | 'joined'> {
  const parts = f.family === 'chart' ? f.bars.map((b) => `${b.name} = ${b.value}${f.unit ? ` ${f.unit}` : ''}`) : named(f).map((p) => p.name);
  const name = (id: string) => (f.family === 'network' ? f.nodes.find((n) => n.id === id)!.name : '');
  return { id: f.id, title: f.title, kind: f.family, parts, ...(f.family === 'network' ? { joined: f.links.map(([a, b]) => `${name(a)} - ${name(b)}`) } : {}) };
}
export const boxOf = (f: Figure, id: string): Box | null => { const s = shapeOf(f, id); return s && bbox(s); };

/** Only some of the parts of a figure, for showing it in layers. The outline around everything always stays. */
export function partial(f: Figure, ids: string[]): Figure {
  const all = named(f).every((x) => ids.includes(x.id));
  if (all) return f;
  if (f.family === 'diagram') return { ...f, parts: f.parts.filter((p, i) => !i || !p.label || ids.includes(p.id)).map((p, i) => (i || ids.includes(p.id) ? p : { ...p, label: undefined })), questions: [] };
  if (f.family === 'chart') return { ...f, bars: f.bars.map((b) => (ids.includes(b.id) ? b : { ...b, value: 0 })), questions: [] };
  return { ...f, nodes: f.nodes.filter((n) => ids.includes(n.id)), links: f.links.filter((l) => l.every((x) => ids.includes(x))), questions: [] };
}
