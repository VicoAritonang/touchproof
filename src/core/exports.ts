import { DOT_RADIUS, dotsFor } from './braille';
import { STRONG_W, TEXTURE_INSET, THIN_W, heightMap, type Texture } from './drawing';
import { compile, keyOf, type Figure } from './figure';
import { bbox, type Box, type Pt } from './geom';

const n = (v: number) => +v.toFixed(2);
const path = (p: readonly Pt[], closed = false) => p.map((q, i) => `${i ? 'L' : 'M'}${n(q[0])} ${n(q[1])}`).join('') + (closed ? 'Z' : '');

/** Black artwork at true size for swell paper: print on capsule paper, then run it through the heater. */
export function toSvg(f: Figure): string {
  const d = compile(f), defs: string[] = [], fills: string[] = [];
  d.fills.forEach((t, i) => {
    if (t.texture === 'none') return;
    const id = `t${i}`, shape = [t.poly, ...t.holes].map((h) => path(h, true)).join('');
    defs.push(`<clipPath id="${id}"><path clip-rule="evenodd" d="${shape}"/></clipPath>`);
    fills.push(`<g clip-path="url(#${id})">${textureSvg(t.texture, bbox(t.poly))}<path d="${shape}" fill="none" stroke="#fff" stroke-width="${2 * TEXTURE_INSET}"/></g>`);
  });
  const lines = (list: { pts: readonly Pt[]; closed?: boolean }[], w: number) => list.map((s) => `<path d="${path(s.pts, s.closed)}" stroke-width="${w}"/>`).join('');
  const dots = d.braille.flatMap((b) => dotsFor(b.text, b.at)).map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${DOT_RADIUS}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}mm" height="${d.h}mm" viewBox="0 0 ${d.w} ${d.h}"><title>${esc(f.title)}</title><defs>${defs.join('')}</defs><rect width="100%" height="100%" fill="#fff"/>${fills.join('')}<g fill="none" stroke="#000" stroke-linejoin="round" stroke-linecap="round">${lines(d.strong, STRONG_W)}${lines(d.thin, THIN_W)}</g><g>${dots}</g></svg>`;
}
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The same bumps as `bump` in drawing.ts, as vector shapes. */
function textureSvg(t: Texture, b: Box): string {
  let out = '';
  if (t === 'stripes') for (let y = Math.floor(b.y0 / 4) * 4; y < b.y1; y += 4) out += `<rect x="${n(b.x0)}" y="${y}" width="${n(b.x1 - b.x0)}" height="1"/>`;
  if (t === 'diagonal') {
    const p = 5 * Math.SQRT2, h = b.y1 - b.y0;
    for (let s = Math.floor((b.x0 + b.y0) / p) * p; s < b.x1 + b.y1; s += p) { const x = s - b.y0, w = Math.SQRT2; out += `<path d="M${n(x)} ${n(b.y0)}h${n(w)}l${n(-h)} ${n(h)}h${n(-w)}Z"/>`; }
  }
  if (t === 'dots') {
    const p = 4.4, q = p * 0.866;
    for (let r = Math.floor(b.y0 / q); r * q < b.y1; r++) for (let c = Math.floor(b.x0 / p) - 1; c * p < b.x1; c++) out += `<circle cx="${n(c * p + (r % 2 ? p / 2 : 0))}" cy="${n(r * q)}" r="1"/>`;
  }
  return out;
}

/** A solid plate for a 3D printer: 1.2 mm base with the drawing raised up to 1 mm. Watertight binary STL. */
export function toStl(f: Figure): ArrayBuffer {
  const g = heightMap(compile(f)), step = 1, w = Math.floor(g.w / step), h = Math.floor(g.h / step), mm = g.mm * step;
  const z = (x: number, y: number) => 1.2 + g.data[y * step * g.w + x * step] * 1.0;
  const rim = 2 * (w - 1) + 2 * (h - 1), tris = 2 * (w - 1) * (h - 1) + 3 * rim;
  const buf = new ArrayBuffer(84 + 50 * tris), v = new DataView(buf);
  v.setUint32(80, tris, true);
  let o = 84;
  const tri = (a: number[], b: number[], c: number[]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const m = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], l = Math.hypot(...m) || 1;
    for (const p of [m.map((k) => k / l), a, b, c]) for (const k of p) { v.setFloat32(o, k, true); o += 4; }
    o += 2;
  };
  const P = (x: number, y: number) => [x * mm, (h - 1 - y) * mm, z(x, y)];
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { tri(P(x, y), P(x, y + 1), P(x + 1, y + 1)); tri(P(x, y), P(x + 1, y + 1), P(x + 1, y)); }
  const edge: [number, number][] = [];
  for (let y = 0; y < h - 1; y++) edge.push([0, y]);
  for (let x = 0; x < w - 1; x++) edge.push([x, h - 1]);
  for (let y = h - 1; y > 0; y--) edge.push([w - 1, y]);
  for (let x = w - 1; x > 0; x--) edge.push([x, 0]);
  const c = [((w - 1) * mm) / 2, ((h - 1) * mm) / 2, 0];
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length], A = P(...a), B2 = P(...b), a0 = [A[0], A[1], 0], b0 = [B2[0], B2[1], 0];
    tri(A, a0, b0); tri(A, b0, B2); tri(a0, c, b0);
  });
  return buf;
}

/** What a refreshable pin display would raise. Pins sit 2.5 mm apart, so most pages need panning. */
export function toPins(f: Figure, cols: number, rows: number): Uint8Array {
  const g = heightMap(compile(f)), out = new Uint8Array(cols * rows), s = 200 / Math.min(cols, rows);
  const x0 = (200 - cols * s) / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let hit = 0, all = 0;
    for (let y = r * s; y < (r + 1) * s; y += g.mm) for (let x = x0 + c * s; x < x0 + (c + 1) * s; x += g.mm) {
      if (x < 0 || x >= 200) continue;
      all++;
      if (g.data[Math.floor(y / g.mm) * g.w + Math.floor(x / g.mm)] > 0.45) hit++;
    }
    out[r * cols + c] = +(all > 0 && hit / all > 0.17);
  }
  return out;
}

/** The braille key as a .brf file, 40 cells wide, uncontracted, ready for an embosser. */
export function toBrf(f: Figure): string {
  const plain = (s: string) => s.toLowerCase().replace(/\d+/g, (d) => '#' + [...d].map((c) => 'jabcdefghi'[+c]).join('')).replace(/[^a-z# ,.-]/g, ' ').replace(/,/g, '1').replace(/\./g, '4').replace(/ +/g, ' ').trim();
  const out = [plain(f.title), ''];
  for (const { code, name } of keyOf(f)) {
    let line = `${code}  ${plain(name)}`;
    while (line.length > 40) { const cut = line.lastIndexOf(' ', 40) > 6 ? line.lastIndexOf(' ', 40) : 40; out.push(line.slice(0, cut)); line = `    ${line.slice(cut).trim()}`; }
    out.push(line);
  }
  return out.join('\r\n').toUpperCase() + '\r\n';
}
