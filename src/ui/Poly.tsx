import { useEffect, useRef, useState, type RefObject } from 'react';
import { heightMap } from '../core/drawing';
import { compile, type Figure } from '../core/figure';
import type { Pt } from '../core/geom';
import type { Felt } from '../core/reader';
import { NIGHT, PolySheet, VOID, type Face } from './triangles';
import { feltImage, printed } from './render';

const kept = new WeakMap<object, Face>();
const keep = <T extends object>(key: T, make: (k: T) => Face): Face => { let f = kept.get(key); if (!f) kept.set(key, (f = make(key))); return f; };

/** Swell paper: white, with ink on everything that is raised. */
export const reliefFace = (f: Figure): Face => keep(f, () => {
  const g = heightMap(compile(f)), px = new Uint8ClampedArray(g.w * g.h * 4);
  for (let i = 0; i < g.w * g.h; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 250 - g.data[i] * 205; px[i * 4 + 3] = g.data[i] * 255; }
  return { w: g.w, h: g.h, px };
});
/** The other faces are flat, so their height is zero everywhere. */
const flat = (img: ImageData): Face => { for (let i = 3; i < img.data.length; i += 4) img.data[i] = 0; return { w: img.width, h: img.height, px: img.data }; };
export const feltFace = (felt: Felt): Face => keep(felt, () => flat(feltImage(felt)));
const prints = new WeakMap<Figure, Face>();
export const printFace = (f: Figure): Face => {
  const had = prints.get(f);
  if (had) return had;
  const c = document.createElement('canvas');
  printed(c, f);
  const face = flat(c.getContext('2d')!.getImageData(0, 0, c.width, c.height));
  // Before the typeface has loaded the words would be in the wrong one.
  if (document.fonts.check('500 12px "Atkinson Hyperlegible Next Variable"')) prints.set(f, face);
  return face;
};

/** Without WebGL the same faces are painted flat. */
function paintFace(c: HTMLCanvasElement, f: Face) {
  const img = new ImageData(new Uint8ClampedArray(f.px), f.w, f.h);
  for (let i = 0; i < img.data.length; i += 4) { img.data[i + 3] = 255; if (f.night) img.data[i] = img.data[i + 1] = img.data[i + 2] = 12; }
  if (f.none) for (let i = 3; i < img.data.length; i += 4) img.data[i] = 0;
  c.width = f.w; c.height = f.h; c.getContext('2d')!.putImageData(img, 0, 0);
}

interface Props { face: Face; from?: Pt; ms?: number; tilt?: Pt; notch?: number; label?: string; engine?: RefObject<PolySheet | null>; lamp?: boolean; enter?: boolean }
/** The sheet. Give it another face and the triangles that differ turn over. */
export function Poly({ face, from, ms, tilt, notch = 12, label, engine, lamp = true, enter }: Props) {
  const host = useRef<HTMLDivElement>(null), mine = useRef<PolySheet | null>(null), flat = useRef<HTMLCanvasElement | null>(null);
  const [plain, setPlain] = useState(false), fresh = useRef(true);
  useEffect(() => {
    // A canvas that has lost its WebGL cannot get it back, so every start brings its own.
    const c = document.createElement('canvas');
    host.current!.append(c);
    if (plain) { flat.current = c; return () => { flat.current = null; c.remove(); }; }
    fresh.current = true;
    let p: PolySheet;
    try { p = new PolySheet(c, notch); } catch { c.remove(); setPlain(true); return; }
    mine.current = p;
    if (engine) engine.current = p;
    const lost = (e: Event) => { e.preventDefault(); if (mine.current === p) setPlain(true); };
    c.addEventListener('webglcontextlost', lost);
    return () => { c.removeEventListener('webglcontextlost', lost); mine.current = null; if (engine) engine.current = null; p.dispose(); c.remove(); };
  }, [plain, notch, engine]);
  useEffect(() => {
    if (flat.current) return paintFace(flat.current, face);
    if (enter && fresh.current) mine.current?.show(VOID);
    fresh.current = false;
    mine.current?.show(face, from, ms);
  }, [face, plain, notch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { mine.current?.tilt(tilt?.[0] ?? 0, tilt?.[1] ?? 0); }, [tilt?.[0], tilt?.[1], plain, notch]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(); mine.current?.touch([((e.clientX - b.left) / b.width) * 200, ((e.clientY - b.top) / b.height) * 200]); };
  return <div ref={host} className={`poly ${plain ? 'plain' : ''}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} onPointerMove={lamp ? move : undefined} onPointerLeave={lamp ? () => mine.current?.touch(null) : undefined} />;
}
export { NIGHT, VOID };
