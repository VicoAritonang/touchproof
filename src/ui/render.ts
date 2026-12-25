import { CLASSES, K, heightMap, type Grid } from '../core/drawing';
import { textBox } from '../core/braille';
import { chartGeometry, compile, type Figure } from '../core/figure';
import { boxCenter, type Pt } from '../core/geom';
import type { Felt } from '../core/reader';

export const INK = '#111312', PAPER = '#ffffff', YELLOW = '#ffc800';

/** Colours for what the reader felt. */
export const FELT: Record<(typeof CLASSES)[number], [number, number, number]> = {
  blank: [255, 255, 255], strong: [17, 19, 18], thin: [0, 116, 178], dots: [205, 214, 196], stripes: [214, 205, 226], diagonal: [240, 214, 190], braille: [213, 63, 24],
};

function image(w: number, h: number, px: (i: number, out: Uint8ClampedArray) => void): ImageData {
  const d = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) { d.data[i * 4 + 3] = 255; px(i, d.data); }
  return d;
}

/** Raised paper lit from the top left, with the ink of swell paper on the ridges. */
export function relief(f: Figure): ImageData {
  const g = heightMap(compile(f));
  return image(g.w, g.h, (i, o) => {
    const x = i % g.w, y = (i / g.w) | 0;
    const a = g.data[i], b = g.data[Math.min(g.h - 1, y + 1) * g.w + Math.min(g.w - 1, x + 1)], c = g.data[Math.max(0, y - 1) * g.w + Math.max(0, x - 1)];
    const v = 250 - a * 205 + (b - c) * 34;
    o[i * 4] = v; o[i * 4 + 1] = v; o[i * 4 + 2] = v;
  });
}

export function feltImage(f: Pick<Felt, 'w' | 'h' | 'probs'>): ImageData {
  return image(f.w, f.h, (i, o) => {
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < K; k++) { const p = f.probs[i * K + k], c = FELT[CLASSES[k]]; r += p * c[0]; g += p * c[1]; b += p * c[2]; }
    o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b;
  });
}

export function paint(c: HTMLCanvasElement, img: ImageData) {
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.putImageData(img, 0, 0);
}

/** The figure as a sighted student would see it in a textbook. */
export function printed(c: HTMLCanvasElement, f: Figure) {
  const S = 3.2;
  c.width = c.height = 200 * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = PAPER; g.fillRect(0, 0, 200, 200);
  g.lineJoin = 'round';
  const font = (n: number, w = 500) => { g.font = `${w} ${n}px "Atkinson Hyperlegible Next Variable", sans-serif`; };
  const poly = (p: readonly Pt[]) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); };
  g.strokeStyle = '#3b3f3d'; g.lineWidth = 0.7;
  if (f.family === 'diagram') {
    const cols = ['#f3e3d0', '#b9a7d6', '#e39b83', '#9bcfe3', '#f1c56b', '#8dbf9c', '#d98fae'];
    f.parts.forEach((p, i) => { poly(p.poly); g.fillStyle = p.color ?? cols[i % cols.length]; g.fill(); g.stroke(); });
    for (const d of f.details) { g.beginPath(); d.pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); }
    font(5.4);
    for (const p of f.parts) if (p.label) {
      const b = boxCenter(textBox(p.code, p.label.at)), left = b[0] < 100, x = left ? 3 : 197;
      const words = p.name.split(' '), lines = words.length > 1 && p.name.length > 9 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [p.name];
      const w = Math.max(...lines.map((t) => g.measureText(t).width));
      g.lineWidth = 0.45; g.beginPath(); g.moveTo(left ? x + w + 1.5 : x - w - 1.5, b[1]); g.lineTo(p.label.tip[0], p.label.tip[1]); g.stroke();
      g.fillStyle = INK; g.textAlign = left ? 'left' : 'right'; g.textBaseline = 'middle';
      lines.forEach((t, i) => g.fillText(t, x, b[1] + (i - (lines.length - 1) / 2) * 5.4));
    }
  } else if (f.family === 'chart') {
    const { bars, ticks, y } = chartGeometry(f), l = f.layout;
    g.textBaseline = 'middle'; font(6);
    for (const v of ticks) { g.strokeStyle = '#d3d7d5'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(l.left, y(v)); g.lineTo(l.right, y(v)); g.stroke(); g.fillStyle = INK; g.textAlign = 'right'; g.fillText(String(v), l.left - 3, y(v)); }
    for (const b of bars) { g.fillStyle = '#2f7f79'; g.fillRect(b.x0, b.y, b.x1 - b.x0, l.bottom - b.y); g.save(); g.translate(b.cx, l.bottom + 4); g.rotate(-0.6); g.fillStyle = INK; g.textAlign = 'right'; font(5.6); g.fillText(b.bar.name, 0, 1); g.restore(); }
    g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.moveTo(l.left, l.top - 4); g.lineTo(l.left, l.bottom); g.lineTo(l.right, l.bottom); g.stroke();
    font(6); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(f.unit, l.left + 2, l.top - 8);
  } else {
    const at = new Map(f.nodes.map((n) => [n.id, n.at]));
    g.strokeStyle = '#3b3f3d'; g.lineWidth = 0.8;
    for (const [a, b] of f.links) { g.beginPath(); g.moveTo(...(at.get(a) as [number, number])); g.lineTo(...(at.get(b) as [number, number])); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const n of f.nodes) { g.beginPath(); g.arc(n.at[0], n.at[1], n.r + 3.5, 0, 7); g.fillStyle = '#e3f0e6'; g.fill(); g.stroke(); g.fillStyle = INK; let z = 5.6; font(z); while (g.measureText(n.name).width > 2 * n.r + 4 && z > 3.2) font(z -= 0.2); g.fillText(n.name, n.at[0], n.at[1]); }
  }
}

export const sample = (g: Grid, x: number, y: number) => { const i = Math.floor(x / g.mm), j = Math.floor(y / g.mm); return i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : g.data[j * g.w + i]; };
