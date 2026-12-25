import { flushSync } from 'react-dom';

/** The edge of the new page: a row of triangles that crosses the window, each tooth a little out of step. */
function edge(lead: number, ahead: boolean): Keyframe[] {
  const teeth = 8, late = [0.13, 0.03, 0.1, 0.05, 0.15, 0, 0.11, 0.04, 0.09];
  return Array.from({ length: 25 }, (_, f) => {
    const pts = Array.from({ length: 2 * teeth + 1 }, (_, i) => {
      const t = Math.max(0, Math.min(1, ((f / 24) * (1 + lead) + (ahead ? 0 : -lead) - (i % 2 ? late[i >> 1] : Math.max(late[i >> 1], late[Math.max(0, (i >> 1) - 1)]))) / 0.85)), p = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      return `${(p * 118 - (i % 2 ? 4 : 14)).toFixed(2)}% ${((50 * i) / teeth).toFixed(2)}%`;
    });
    return { clipPath: `polygon(${ahead ? '130% 0%' : '-30% 0%'}, ${pts.join(', ')}, ${ahead ? '130% 100%' : '-30% 100%'})` };
  });
}

let done: Promise<unknown> = Promise.resolve();
/** Resolves once the page that was asked for is there, though it may still be sliding into view. */
export const settled = () => Promise.race([done, new Promise((r) => setTimeout(r, 600))]);

/** Lays one page over another. Browsers that cannot do this just change it. */
export function change(kind: 'page' | 'figure' | 'panel', update: () => void) {
  const root = document.documentElement;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return update();
  root.dataset.move = kind;
  const t = document.startViewTransition(() => flushSync(update));
  done = t.updateCallbackDone.catch(() => {});
  t.ready.then(() => {
    if (kind !== 'page') return;
    const o = { duration: 820, fill: 'both' as const };
    root.animate(edge(0.16, true), { ...o, pseudoElement: '::view-transition-old(root)' });
    root.animate(edge(0.16, false), { ...o, pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  t.finished.finally(() => { if (root.dataset.move === kind) delete root.dataset.move; });
}

const tag = (el: Element | null, v: string) => { if (el) (el as HTMLElement).style.viewTransitionName = v; };
/** The small sheet on the shelf grows into the large one on the bench. */
export function pick(id: string, update: () => void) {
  const tile = document.querySelector(`.tile[href="#/workbench/${CSS.escape(id)}"] .thumb`);
  tag(tile, 'picked');
  change('figure', () => { flushSync(update); tag(tile, ''); const big = document.querySelector('.sheets .sheet'); tag(big, 'picked'); setTimeout(() => tag(big, ''), 900); });
  if (!document.documentElement.dataset.move) tag(tile, '');
}
