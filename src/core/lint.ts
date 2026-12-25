import { STRONG_W, THIN_W, type Drawing, brailleBox } from './drawing';
import { compile, type Figure } from './figure';
import { bbox, boxCenter, boxGap, distToPolyline, distToSegment, inside, pointBoxGap, resample, type Pt } from './geom';

/**
 * The rulebook: spacing rules from the BANA Guidelines and Standards for Tactile Graphics that can be
 * checked with a ruler. We use it as a second opinion, and as the rival method in the benchmark.
 */
export interface Violation { rule: string; at: Pt; ids: string[] }

const CLEAR = 3; // 1/8 inch, the spacing BANA asks for almost everywhere

export function lint(f: Figure, d: Drawing = compile(f)): Violation[] {
  const out: Violation[] = [];
  const labels = d.braille.map((b) => ({ ...b, box: brailleBox(b) }));
  const lines = [...d.strong.map((s) => ({ ...s, half: STRONG_W / 2 })), ...d.thin.map((s) => ({ ...s, closed: false, half: THIN_W / 2 }))];

  // Labels stand at least 3 mm clear of everything else.
  for (const l of labels) for (const s of lines) {
    let best = Infinity, at: Pt = boxCenter(l.box);
    for (const p of resample(s.pts, 1, s.closed)) { const g = pointBoxGap(p, l.box) - s.half; if (g < best) { best = g; at = p; } }
    if (best < CLEAR - 0.35) out.push({ rule: 'Label closer than 3 mm to a line', at, ids: [l.id, s.id] });
  }
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++)
    if (boxGap(labels[i].box, labels[j].box) < CLEAR) out.push({ rule: 'Labels closer than 3 mm', at: boxCenter(labels[i].box), ids: [labels[i].id, labels[j].id] });

  // Neighbouring outlines stand 3 mm apart, unless they are meant to touch.
  for (let i = 0; i < d.strong.length; i++) for (let j = i + 1; j < d.strong.length; j++) {
    const a = d.strong[i], b = d.strong[j];
    if (f.family === 'chart' && (a.id === 'axis' || b.id === 'axis')) continue;
    let best = Infinity, at: Pt = a.pts[0];
    for (const p of resample(a.pts, 1.5, a.closed)) { const g = distToPolyline(p, b.pts, b.closed) - STRONG_W; if (g < best) { best = g; at = p; } }
    if (best < CLEAR) out.push({ rule: 'Outlines closer than 3 mm', at, ids: [a.id, b.id] });
  }

  const leads = d.thin.filter((t) => t.id.startsWith('lead:'));
  out.push(...tangles(f, d));
  // Lines stand 3 mm apart. A lead line may cross an outline, but it should not run along one.
  for (const l of leads) for (const s of d.strong) {
    const close = resample(l.pts, 1).filter((p) => distToPolyline(p, s.pts, s.closed) - (STRONG_W + THIN_W) / 2 < CLEAR);
    if (close.length > 14) out.push({ rule: 'Lead line runs along an outline', at: close[close.length >> 1], ids: [l.id, s.id] });
  }
  // Loose details keep their distance from lead lines.
  for (const t of d.thin) if (!t.id.includes(':')) for (const l of leads) {
    const g = Math.min(...resample(t.pts, 1).map((p) => distToSegment(p[0], p[1], l.pts[0], l.pts[1]))) - THIN_W;
    if (g < CLEAR) out.push({ rule: 'Detail closer than 3 mm to a lead line', at: t.pts[0], ids: [t.id, l.id] });
  }
  // Symbols and parts are at least 6 mm across.
  for (const s of d.strong) if (s.closed) {
    const b = bbox(s.pts);
    if (Math.min(b.x1 - b.x0, b.y1 - b.y0) < 6) out.push({ rule: 'Part smaller than 6 mm', at: boxCenter(b), ids: [s.id] });
  }
  // Grid lines are only used when a reader needs them.
  if (f.family === 'chart' && f.layout.grid) for (const v of new Set(d.thin.filter((t) => t.id.startsWith('grid:')).map((t) => t.id))) {
    const y = d.thin.find((t) => t.id === v)!.pts[0][1];
    for (const b of d.strong) if (b.closed && Math.abs(bbox(b.pts).y0 - y) < CLEAR) out.push({ rule: 'Grid line closer than 3 mm to the top of a bar', at: [bbox(b.pts).x0, y], ids: [v, b.id] });
  }
  return out;
}

/** Lead lines that cross each other or run through another part. A finger may cope, but the picture misleads. */
export function tangles(f: Figure, d: Drawing = compile(f)): Violation[] {
  const out: Violation[] = [], leads = d.thin.filter((t) => t.id.startsWith('lead:'));
  // Lead lines should not cross each other.
  for (let i = 0; i < leads.length; i++) for (let j = i + 1; j < leads.length; j++) {
    const x = cross(leads[i].pts[0], leads[i].pts[1], leads[j].pts[0], leads[j].pts[1]);
    if (x) out.push({ rule: 'Lead lines cross', at: x, ids: [leads[i].id, leads[j].id] });
  }
  // Lead lines should reach their part without running through another one.
  if (f.family === 'diagram') for (const p of f.parts) if (p.label) for (const q of f.parts) {
    if (q === p || boxGap(bbox([p.label.at, p.label.tip]), bbox(q.poly)) > 0 || inside(p.label.tip, q.poly)) continue;
    const at = resample([p.label.at, p.label.tip], 1).find((z) => inside(z, q.poly));
    if (at) out.push({ rule: 'Lead line runs through another part', at, ids: [p.id, q.id] });
  }
  return out;
}

export function cross(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}
