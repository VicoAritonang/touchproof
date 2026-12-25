import { CELL, DOT, textBox, toCells } from './braille';
import { TEXTURES } from './drawing';
import { sit, type Mark } from './exam';
import { FINGERS } from './finger';
import { centred, chartGeometry, type Chart, type Diagram, type Figure, type Network } from './figure';
import { bbox, boxCenter, boxGap, centroid, dist, distToPolyline, distToSegment, inside, scalePoly, shiftPoly, type Pt } from './geom';
import { tipOf } from './generate';
import { lint, tangles, type Violation } from './lint';
import type { TouchNet } from './net';
import { between, pick, rng, type Rng } from './rng';

/**
 * The repair loop: find where reading failed, propose changes near that spot, feel every candidate,
 * keep the one that helps. Changes move, enlarge or simplify. They never alter a value, a name or a link.
 */
export interface Move { figure: Figure; what: string; ids: string[] }
export interface Trouble { ids: string[]; at: Pt; why: string }

const clone = <T extends Figure>(f: T): T => structuredClone(f);
const labelW = (code: string) => { const b = textBox(code, [0, 0]); return b.x1 - b.x0; };

/** Candidates change one to three things at once, always near something that went wrong. None may tangle the lead lines further. */
export function propose(f: Figure, t: Trouble[], r: Rng, n: number): Move[] {
  const out: Move[] = [], before = tangles(f).length;
  const one = (g: Figure) => { const at = pick(r, t); return g.family === 'diagram' ? diagramMove(g, at, r) : g.family === 'chart' ? chartMove(g, r) : networkMove(g, at, r); };
  for (let i = 0; i < n * 8 && out.length < n; i++) {
    let m = one(f);
    for (let k = pick(r, [0, 0, 1, 2]); m && k > 0; k--) { const next = one(m.figure); if (next && !m.what.includes(next.what)) m = { figure: next.figure, what: `${m.what}. ${next.what}`, ids: [...m.ids, ...next.ids] }; }
    if (m && !out.some((o) => o.what === m.what) && tangles(m.figure).length <= before) out.push(m);
  }
  return out;
}

const partId = (id: string) => id.replace(/^lead:/, '');

function diagramMove(f0: Diagram, t: Trouble, r: Rng): Move | null {
  const f = clone(f0), named = t.ids.map(partId);
  const near = [...f.parts].sort((a, b) => distToPolyline(t.at, a.poly, true) - distToPolyline(t.at, b.poly, true)).slice(0, 2).map((p) => p.id);
  const p = f.parts.find((q) => q.id === pick(r, r() < 0.75 && named.length ? named : near));
  const outer = f.parts[0], ob = bbox(outer.poly);
  if (r() < 0.12) return relabel(f, r);
  if (r() < 0.12 && f.parts.some((q) => q.label && q.label.gap < 3)) { for (const q of f.parts) if (q.label) q.label.gap = Math.max(q.label.gap, 3); return { figure: f, what: 'Give every label at least 3 mm of space', ids: [] }; }
  const roll = r();
  if (roll < 0.12 && f.details.length) {
    const d = [...f.details].sort((a, b) => distToPolyline(t.at, a.pts) - distToPolyline(t.at, b.pts))[0];
    f.details = f.details.filter((x) => x !== d); f.removed.push('small unlabelled line');
    return { figure: f, what: 'Remove a small unlabelled line', ids: [d.id] };
  }
  if (!p) return null;
  if (roll < 0.27 && p.texture !== 'none') { p.texture = 'none'; return { figure: f, what: `Leave ${p.name} smooth inside`, ids: [p.id] }; }
  if (roll < 0.32) { const s = pick(r, TEXTURES.filter((x) => x !== p.texture)); if (p === outer) return null; p.texture = s; return { figure: f, what: `Fill ${p.name} with ${s}`, ids: [p.id] }; }
  if (roll < 0.47 && p !== outer) {
    const k = between(r, 1.15, 1.6), poly = scalePoly(p.poly, centroid(p.poly), k);
    if (!fits(f, p.id, poly)) return null;
    p.poly = poly; if (p.label) p.label.tip = tipOf(p, f.parts);
    return { figure: f, what: `Enlarge ${p.name} by ${Math.round((k - 1) * 100)}%`, ids: [p.id] };
  }
  if (roll < 0.6 && p !== outer) {
    const a = r() * 6.283, l = between(r, 2, 8), dx = Math.cos(a) * l, dy = Math.sin(a) * l, kids = f.parts.filter((q) => q !== p && inside(centroid(q.poly), p.poly) && q !== outer);
    const poly = shiftPoly(p.poly, dx, dy);
    if (!fits(f, p.id, poly, kids.map((k) => k.id))) return null;
    for (const q of [p, ...kids]) { q.poly = shiftPoly(q.poly, dx, dy); if (q.label) q.label.tip = [q.label.tip[0] + dx, q.label.tip[1] + dy]; }
    return { figure: f, what: `Move ${p.name} ${l.toFixed(0)} mm away from its neighbour`, ids: [p.id] };
  }
  if (!p.label) return null;
  if (roll < 0.68) { p.label.tip = (r() < 0.5 ? tipOf(p, f.parts, boxCenter(textBox(p.code, p.label.at))) : nudge(f, p.id, r)) ?? p.label.tip; return { figure: f, what: `End the line to ${p.name} at a clearer spot`, ids: [p.id] }; }
  // Move the label around the outside of the figure, with proper clear space.
  const w = labelW(p.code), tip = p.label.tip;
  for (let k = 0; k < 20; k++) {
    const a = r() < 0.5 ? Math.atan2(boxCenter(textBox(p.code, p.label.at))[1] - tip[1], boxCenter(textBox(p.code, p.label.at))[0] - tip[0]) + between(r, -0.7, 0.7) : r() * 6.283;
    const c = (ob.x0 + ob.x1) / 2, m = (ob.y0 + ob.y1) / 2;
    const rx = (ob.x1 - ob.x0) / 2 + 7 + w / 2, ry = (ob.y1 - ob.y0) / 2 + 9;
    const at: Pt = [Math.max(4 + w / 2, Math.min(196 - w / 2, c + rx * Math.cos(a))), Math.max(7, Math.min(193, m + ry * Math.sin(a)))];
    const pos = centred(p.code, at), box = textBox(p.code, pos);
    if (f.parts.some((q) => q !== p && q.label && boxGap(box, textBox(q.code, q.label.at)) < 4)) continue;
    if (inside(at, outer.poly) || distToPolyline(at, outer.poly, true) < w / 2 + 2) continue;
    p.label = { at: pos, tip: r() < 0.6 ? tipOf(p, f.parts, at) : tip, gap: 3 };
    return { figure: f, what: `Move the label for ${p.name}`, ids: [p.id] };
  }
  return null;
}

/** Lays out every label again: two columns, 12 mm apart, in the order of the spots they point at. */
function relabel(f: Diagram, r: Rng): Move | null {
  const outer = f.parts[0], ob = bbox(outer.poly), cx = (ob.x0 + ob.x1) / 2;
  const list = f.parts.filter((p) => p.label).sort((a, b) => a.label!.tip[0] - b.label!.tip[0]);
  const cut = Math.max(1, Math.min(list.length - 1, list.filter((p) => p.label!.tip[0] < cx).length + pick(r, [-1, 0, 0, 1])));
  for (const [side, k] of [[list.slice(0, cut), -1], [list.slice(cut), 1]] as const) {
    side.sort((a, b) => a.label!.tip[1] - b.label!.tip[1]);
    const ys = side.map((p) => p.label!.tip[1] + between(r, -6, 6));
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + 12);
    for (let i = ys.length - 1, top = 190; i >= 0; i--) { ys[i] = Math.min(ys[i], top); top = ys[i] - 12; }
    if (ys[0] < 8) return null;
    side.forEach((p, i) => { const w = labelW(p.code), x = k < 0 ? Math.max(4 + w / 2, ob.x0 - 7 - w / 2) : Math.min(196 - w / 2, ob.x1 + 7 + w / 2); const at: Pt = [x, ys[i]]; p.label = { at: centred(p.code, at), tip: tipOf(p, f.parts, at), gap: 3 }; });
  }
  return { figure: f, what: 'Lay out all labels again with clear space', ids: list.map((p) => p.id) };
}

function nudge(f: Diagram, id: string, r: Rng): Pt | null {
  const p = f.parts.find((q) => q.id === id)!, b = bbox(p.poly), kids = f.parts.filter((q) => q !== p && inside(centroid(q.poly), p.poly));
  for (let i = 0; i < 40; i++) {
    const q: Pt = [between(r, b.x0, b.x1), between(r, b.y0, b.y1)];
    if (inside(q, p.poly) && distToPolyline(q, p.poly, true) > Math.min(3, (b.x1 - b.x0) / 4) && !kids.some((k) => inside(q, k.poly) || distToPolyline(q, k.poly, true) < 3)) return q;
  }
  return null;
}

/** Keeps the picture true: parts stay inside what contained them and never start to overlap. */
function fits(f: Diagram, id: string, poly: Pt[], skip: string[] = []): boolean {
  const p = f.parts.find((q) => q.id === id)!;
  for (const q of f.parts) {
    if (q === p || skip.includes(q.id)) continue;
    const contained = inside(centroid(p.poly), q.poly) && bbox(q.poly).x1 - bbox(q.poly).x0 > bbox(p.poly).x1 - bbox(p.poly).x0;
    const contains = inside(centroid(q.poly), p.poly) && !contained;
    if (contained && !poly.every((z) => inside(z, q.poly) && distToPolyline(z, q.poly, true) > 2)) return false;
    if (contains && !q.poly.every((z) => inside(z, poly) && distToPolyline(z, poly, true) > 2)) return false;
    if (!contained && !contains && poly.some((z) => inside(z, q.poly) || distToPolyline(z, q.poly, true) < 2)) return false;
  }
  return true;
}

function chartMove(f0: Chart, r: Rng): Move | null {
  const f = clone(f0), l = f.layout, roll = r();
  if (r() < 0.12) { l.drop = Math.max(l.drop, 3.5); l.tickGap = Math.max(l.tickGap, 3.5); return { figure: f, what: 'Give every label at least 3 mm of space', ids: [] }; }
  if (roll < 0.16 && l.grid) { l.grid = false; f.removed.push('grid lines'); return { figure: f, what: 'Remove the grid lines', ids: [] }; }
  if (roll < 0.3 && l.texture !== 'none') { l.texture = 'none'; return { figure: f, what: 'Leave the bars smooth inside', ids: [] }; }
  if (roll < 0.5) { const v = between(r, 3, 6); l.drop = v; return { figure: f, what: `Leave ${v.toFixed(0)} mm between bars and labels`, ids: [] }; }
  if (roll < 0.64) { l.tickGap = between(r, 3, 5); return { figure: f, what: 'Move the numbers away from the axis', ids: [] }; }
  if (roll < 0.76) { const v = between(r, 0.35, 0.75); l.fill = v; return { figure: f, what: `Make bars ${v > f0.layout.fill ? 'wider' : 'narrower'}`, ids: [] }; }
  if (roll < 0.88) {
    // Fewer numbers on the axis, so each has room. Whole numbers only: our braille has no decimal point.
    const s = [2, 2.5, 5].map((k) => l.step * k).find((s) => Number.isInteger(s) && Math.abs(f.max / s - Math.round(f.max / s)) < 1e-6 && f.max / s >= 2);
    if (!s) return null;
    l.step = s; f.removed.push('some axis numbers');
    return { figure: f, what: 'Print fewer numbers on the axis', ids: [] };
  }
  const widest = Math.max(...chartGeometry(f).ticks.map((v) => (toCells(String(v)).length - 1) * CELL + DOT));
  l.left = Math.max(widest + 16, between(r, 30, 46)); l.right = between(r, 190, 197); l.top = between(r, 14, 26); l.bottom = between(r, 164, 178);
  return { figure: f, what: 'Use more of the page', ids: [] };
}

function networkMove(f0: Network, t: Trouble, r: Rng): Move | null {
  const f = clone(f0);
  const near = [...f.nodes].sort((a, b) => dist(t.at, a.at) - dist(t.at, b.at)).slice(0, 3).map((n) => n.id);
  const n = f.nodes.find((q) => q.id === pick(r, r() < 0.5 && t.ids.length ? t.ids : near));
  if (!n) return null;
  if (r() < 0.25) { const v = between(r, 10, 12.5); for (const q of f.nodes) q.r = v; return { figure: f, what: `Make every circle ${(2 * v).toFixed(0)} mm across`, ids: [] }; }
  const a = r() * 6.283, l = between(r, 4, r() < 0.3 ? 70 : 26), at: Pt = [n.at[0] + l * Math.cos(a), n.at[1] + l * Math.sin(a)];
  if (at[0] < 15 || at[1] < 15 || at[0] > 185 || at[1] > 185 || f.nodes.some((m) => m !== n && dist(m.at, at) < m.r + n.r + 9)) return null;
  n.at = at;
  const pos = new Map(f.nodes.map((m) => [m.id, m]));
  for (const [x, y] of f.links) for (const m of f.nodes) if (m.id !== x && m.id !== y && distToSegment(m.at[0], m.at[1], pos.get(x)!.at, pos.get(y)!.at) < m.r + 1) return null;
  return { figure: f, what: `Move the circle for ${n.name}`, ids: [n.id] };
}

/** Where a failed answer went wrong, and which parts were involved. */
export function troubles(f: Figure, marks: Mark[]): Trouble[] {
  return marks.filter((m) => !m.right).map((m) => {
    const id = 'target' in m.question ? m.question.target : undefined;
    const path = m.answer.path, end = path[path.length - 1];
    let at: Pt = m.answer.trouble?.at ?? end ?? [100, 100];
    if (id && f.family === 'diagram' && !end) { const l = f.parts.find((p) => p.id === id)?.label; if (l) at = l.at; }
    if (id && f.family === 'network' && !m.answer.trouble) at = f.nodes.find((n) => n.id === id)!.at;
    return { ids: id ? [id] : [], at, why: m.answer.trouble?.why ?? `answered "${m.said}"` };
  });
}

export const asTrouble = (v: Violation[]): Trouble[] => v.map((x) => ({ ids: x.ids.filter((i) => !/^(tick|grid|num|link):|^axis$/.test(i)), at: x.at, why: x.rule }));

/** How candidates are judged. The benchmark swaps this and nothing else. */
export interface Verdict { score: number; troubles: Trouble[]; marks?: Mark[] }
export type Judge = (figures: Figure[], round: number) => Promise<Verdict[]> | Verdict[];

/** Four sittings with fresh noise: two with a practised finger, two with a beginner's. */
export function touchVerdict(f: Figure, net: TouchNet, round: number): Verdict {
  const sits = [0, 1].map((k) => ({ a: sit(f, net, FINGERS.expert, 1000 + round * 7 + k).marks, b: sit(f, net, FINGERS.novice, 2000 + round * 7 + k).marks }));
  const right = (m: Mark[]) => m.filter((x) => x.right).length / m.length;
  const score = sits.reduce((s, { a, b }) => s + 0.3 * right(a) + 0.2 * right(b), 0);
  const rules = lint(f), wrong = troubles(f, sits.flatMap(({ a, b }) => [...a, ...b]));
  // What the finger gets wrong comes first. Once it gets nothing wrong, the remaining rounds go to broken spacing rules.
  return { score: score - 0.006 * rules.length, troubles: wrong.length ? wrong : asTrouble(rules), marks: sits[0].a };
}
export function ruleVerdict(f: Figure): Verdict {
  const v = lint(f);
  return { score: -v.length, troubles: asTrouble(v) };
}

export interface Round { round: number; figure: Figure; score: number; what: string; kept: boolean; marks?: Mark[]; troubles: Trouble[]; tried: number }

/** Yields after every round, so the app can show the work as it happens. */
export async function* repair(f0: Figure, judge: Judge, opts: { rounds: number; tries: number; seed: number }): AsyncGenerator<Round, Figure> {
  const r = rng(opts.seed);
  let f = f0, now = (await judge([f], 0))[0], past = [now.score], clean = now.troubles.length ? 0 : 1;
  yield { round: 0, figure: f, score: now.score, what: 'First version', kept: true, marks: now.marks, troubles: now.troubles, tried: 0 };
  // One clean exam can be luck. Two in a row end the search.
  for (let k = 1; k <= opts.rounds && clean < 2; k++) {
    const moves = now.troubles.length ? propose(f, now.troubles, r, opts.tries) : [];
    // The current figure sits the same exam as its rivals, so an easy round cannot decide.
    const [again, ...rivals] = await judge([f, ...moves.map((m) => m.figure)], k);
    past.push(again.score);
    const bar = Math.max(again.score, past.reduce((x, y) => x + y, 0) / past.length);
    let b = -1;
    rivals.forEach((v, i) => { if (v.score > (b < 0 ? bar : rivals[b].score)) b = i; });
    if (b >= 0) { f = moves[b].figure; now = rivals[b]; past = [now.score]; } else now = again;
    clean = now.troubles.length ? 0 : clean + 1;
    yield { round: k, figure: f, score: now.score, what: b >= 0 ? moves[b].what : moves.length ? 'No change helped' : 'Checked again: nothing went wrong', kept: b >= 0, marks: now.marks, troubles: now.troubles, tried: moves.length };
  }
  return f;
}
