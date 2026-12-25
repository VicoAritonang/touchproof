import { Fragment } from 'react';
import { cellOf } from '../core/braille';

const AT = [[5, 5], [5, 15], [5, 25], [15, 5], [15, 15], [15, 25]];
const nth = (i: number) => ({ '--i': i }) as React.CSSProperties;

/** The first letter of a button, in braille. Its dots rise one after another under the pointer. */
export function Cell({ ch }: { ch: string }) {
  const on = cellOf(ch.charAt(0).toLowerCase());
  return <svg className="cell" viewBox="0 0 20 30" aria-hidden>{AT.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={on[i] ? 4 : 1.4} className={on[i] ? 'on' : ''} style={nth(i)} />)}</svg>;
}

/** Tactile paving that spells the name. The studs give way under the pointer. */
export function Paving() {
  return (
    <div className="paving" aria-hidden>
      {[...'touchproof'].map((ch, k) => <span key={k} className="slab">{cellOf(ch).map((on, i) => <i key={i} className={on ? 'stud' : 'flat'} style={{ gridArea: `${(i % 3) + 1} / ${i < 3 ? 1 : 2}` }} />)}</span>)}
    </div>
  );
}

/** A headline whose words rise into place once. Screen readers get it whole. */
export function Rise({ text }: { text: string }) {
  return <h1 className="rise" aria-label={text}>{text.split(' ').map((w, i) => <Fragment key={i}><span aria-hidden><i style={nth(i)}>{w}</i></span>{' '}</Fragment>)}</h1>;
}

/** Repeatable chance, so that a triangle is where it was the last time. */
const chance = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const W = 40, H = W * 0.866;
const triangle = (k: number, r: number, up: boolean) => { const x = (k * W) / 2; return up ? `M${x} ${(r + 1) * H}l${W / 2} ${-H}l${W / 2} ${H}z` : `M${x} ${r * H}h${W}l${-W / 2} ${H}z`; };

/** Where one floor ends and the next begins: the new one arrives in triangles. */
const FILL = [0.1, 0.3, 0.62, 0.92];
const ROWS = FILL.map((p, r) => Array.from({ length: 90 }, (_, k) => (chance(r * 97 + k) < p ? triangle(k - 1, r, (k + r) % 2 === 0) : '')).join(''));
export function Edge({ to }: { to: string }) {
  return <svg className="edge" viewBox={`0 0 1700 ${4 * H}`} preserveAspectRatio="xMidYMax slice" aria-hidden fill={to}>{ROWS.map((d, i) => <g key={i}><path d={d} /></g>)}</svg>;
}

/** Two hundred questions, one triangle each. The wrong ones are black. */
export function Field({ wrong, children }: { wrong: number; children: React.ReactNode }) {
  const cols = 25, n = 200, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => chance(a + 7) - chance(b + 7)).slice(0, wrong);
  return (
    <figure className="field">
      <svg viewBox={`-1 -1 ${((cols + 1) * W) / 2 + 2} ${8 * H + 2}`} role="img" aria-label={`${wrong} of 200 triangles are black`}>
        {Array.from({ length: n }, (_, i) => { const k = i % cols, r = Math.floor(i / cols), bad = order.indexOf(i); return <path key={i} d={triangle(k, r, (k + r) % 2 === 0)} stroke="var(--ground)" strokeWidth={2.5} className={bad >= 0 ? 'wrong' : ''} style={bad >= 0 ? nth(bad) : undefined} />; })}
      </svg>
      <figcaption>{children}</figcaption>
    </figure>
  );
}
