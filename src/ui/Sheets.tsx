import { useEffect, useRef, type ReactNode } from 'react';
import type { Sitting } from '../core/exam';
import type { Figure } from '../core/figure';
import { boxPoly, dist, inside, type Pt } from '../core/geom';
import { textBox } from '../core/braille';
import { guide } from '../agent/guide';
import { named, shapeOf } from '../agent/figures';
import { Poly, VOID, feltFace, reliefFace } from './Poly';
import { paint, printed, relief } from './render';
import { useStore } from './bench';

/** The named part under a point on the sheet. Smaller parts win over the ones around them. */
export function partAt(f: Figure, p: Pt): string | null {
  const label = f.family === 'diagram' ? f.parts.find((x) => x.label && inside(p, boxPoly(textBox(x.code, x.label.at)))) : undefined;
  if (label) return label.name;
  const hit = named(f).map((x) => ({ x, s: shapeOf(f, x.id)! })).filter(({ s }) => inside(p, s));
  const size = (s: Pt[]) => Math.max(...s.map((q) => dist(q, s[0])));
  return hit.sort((a, b) => size(a.s) - size(b.s))[0]?.x.name ?? null;
}
export const pointOn = (e: React.MouseEvent): Pt => { const b = e.currentTarget.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 200, ((e.clientY - b.top) / b.height) * 200]; };

/** Rings around parts the guide is talking about, on whichever sheet they are drawn. */
export function Spots({ figure, ids }: { figure: Figure; ids: string[] }) {
  if (!ids.length) return null;
  return (
    <svg className="spots" viewBox="0 0 200 200" aria-hidden>
      {ids.map((id) => ({ id, pts: shapeOf(figure, id)?.map((p) => p.join()).join(' ') })).map(({ id, pts }) => pts && <g key={id}><polygon className="under" points={pts} /><polygon className="over" points={pts} /></g>)}
    </svg>
  );
}

/** A square sheet. While the guide is open, a click on a part tells it what "this" means. */
export function Sheet({ figure, children }: { figure: Figure; children: ReactNode }) {
  const { open } = useStore(guide);
  return <div className={`sheet ${open ? 'askable' : ''}`} onClick={open ? (e) => guide.set({ pointing: partAt(figure, pointOn(e)) }) : undefined}>{children}</div>;
}
export function Printed({ figure, label }: { figure: Figure; label?: string }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const draw = () => c.current && printed(c.current, figure); draw(); document.fonts?.ready.then(draw); }, [figure]);
  return <canvas ref={c} role="img" aria-label={label ?? `${figure.title}, as printed`} />;
}
/** One sheet of raised paper. A live one is made of triangles, and only those that differ turn over when the figure changes. */
export function Relief({ figure, live, from }: { figure: Figure; live?: boolean; from?: Pt }) {
  return live ? <Poly face={reliefFace(figure)} from={from} label={`${figure.title}, as a tactile graphic`} enter /> : <Flat figure={figure} />;
}
function Flat({ figure }: { figure: Figure }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (c.current) paint(c.current, relief(figure)); }, [figure]);
  return <canvas ref={c} role="img" aria-label={`${figure.title}, as a tactile graphic`} />;
}
export function Felt({ sitting, from }: { sitting?: Sitting; from?: Pt }) {
  return <Poly face={sitting ? feltFace(sitting.felt) : VOID} from={from} label="Map of what the simulated finger felt" />;
}
