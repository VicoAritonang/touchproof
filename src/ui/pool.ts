import type { Sitting } from '../core/exam';
import type { Figure } from '../core/figure';
import type { Verdict } from '../core/repair';
import type { Job } from '../workers/touch.worker';

/** A few fingers working at once: candidates are felt in parallel, off the main thread. */
class Pool {
  private workers: { w: Worker; busy: number }[] = [];
  private waiting = new Map<number, (v: unknown) => void>();
  private next = 1;

  private worker() {
    const max = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
    const idle = this.workers.find((x) => x.busy === 0);
    if (idle) return idle;
    if (this.workers.length < max) {
      const w = new Worker(new URL('../workers/touch.worker.ts', import.meta.url), { type: 'module' });
      const slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<{ id: number; out: unknown }>) => { slot.busy--; this.waiting.get(e.data.id)?.(e.data.out); this.waiting.delete(e.data.id); };
      this.workers.push(slot);
      return slot;
    }
    return this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
  }

  private run<T>(job: Record<string, unknown>): Promise<T> {
    const id = this.next++, slot = this.worker();
    slot.busy++;
    return new Promise<T>((done) => { this.waiting.set(id, done as (v: unknown) => void); slot.w.postMessage({ ...job, id } as Job); });
  }

  judge = (figures: Figure[], round: number) => Promise.all(figures.map((figure) => this.run<Verdict>({ kind: 'judge', figure, round })));
  sit = (figure: Figure, who: 'reader' | 'examiner', finger: 'expert' | 'novice', seed: number) => this.run<Sitting>({ kind: 'sit', figure, who, finger, seed });
}
export const pool = new Pool();
