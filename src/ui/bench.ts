import { useSyncExternalStore } from 'react';
import type { Mark, Sitting } from '../core/exam';
import type { Figure } from '../core/figure';
import { GALLERY } from '../core/gallery';
import { repair, type Round } from '../core/repair';
import { pool } from './pool';
import type { Exam } from './report';

export const ROUNDS = 8, TRIES = 10;
export type Who = 'expert' | 'novice';
export interface Sat { expert: Sitting; novice: Sitting }
export const exam = (s: Sat): Exam => ({ expert: s.expert.marks, novice: s.novice.marks });

/** The final exam is marked by the examiner network, which never takes part in repairs. */
export const sitBoth = async (f: Figure): Promise<Sat> => {
  const [expert, novice] = await Promise.all([pool.sit(f, 'examiner', 'expert', 501), pool.sit(f, 'examiner', 'novice', 502)]);
  return { expert, novice };
};

/** A value outside React that components can follow. */
export class Store<T extends object> {
  private subs = new Set<() => void>();
  constructor(private value: T) {}
  get = (): T => this.value;
  follow = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  set(p: Partial<T>) { this.value = { ...this.value, ...p }; for (const f of this.subs) f(); }
}
export const useStore = <T extends object>(s: Store<T>): T => useSyncExternalStore(s.follow, s.get);

export interface BenchState {
  rounds: Round[]; busy: boolean; shown: 'first' | 'last'; first: Sat | null; last: Sat | null; during: Sitting | null;
  /** The question whose path is playing. `turn` starts it again for the same question. */
  qi: number | null; turn: number; who: Who; solid: boolean; spot: string[];
}

let queue: Promise<unknown> = Promise.resolve();

/** One figure on the workbench. People and the guide work it through the same few methods. */
export class Bench extends Store<BenchState> {
  private reading: Promise<Sat> | null = null;
  private fixing: Promise<Sat> | null = null;
  constructor(readonly figure: Figure) { super({ rounds: [], busy: false, shown: 'first', first: null, last: null, during: null, qi: null, turn: 0, who: 'expert', solid: false, spot: [] }); }

  get current(): Figure { const s = this.get(); return s.busy || s.shown === 'last' ? s.rounds[s.rounds.length - 1]?.figure ?? this.figure : this.figure; }
  get repaired(): Figure | null { const s = this.get(); return s.last ? s.rounds[s.rounds.length - 1].figure : null; }
  get sat(): Sat | null { const s = this.get(); return s.busy ? null : s.shown === 'last' ? s.last : s.first; }

  read = (): Promise<Sat> => (this.reading ??= sitBoth(this.figure).then((first) => { this.set({ first }); return first; }));

  /** Repairs wait for each other, because each one uses every worker. */
  repair = (): Promise<Sat> => (this.fixing ??= this.run().finally(() => { this.fixing = null; }));
  private async run(): Promise<Sat> {
    const first = await this.read();
    this.set({ busy: true, qi: null, last: null, rounds: [], during: first.expert, spot: [] });
    const work = queue.then(async () => {
      const list: Round[] = [];
      for await (const r of repair(this.figure, pool.judge, { rounds: ROUNDS, tries: TRIES, seed: 7 })) {
        list.push(r); this.set({ rounds: [...list] });
        if (r.kept) pool.sit(r.figure, 'examiner', 'expert', 501).then((during) => { if (this.get().busy) this.set({ during }); });
      }
      const last = await sitBoth(list[list.length - 1].figure);
      this.set({ last, shown: 'last', busy: false });
      return last;
    });
    queue = work.catch(() => {});
    return work;
  }

  show(shown: 'first' | 'last') { if (shown === 'first' || this.get().last) this.set({ shown, qi: null }); }
  watch(qi: number | null) { this.set({ qi, turn: this.get().turn + 1, ...(qi === null ? {} : { solid: false }) }); }
  marks(who: Who = this.get().who): Mark[] | undefined { return this.sat?.[who].marks; }
}

const benches = new Map<string, Bench>();
export function benchOf(f: Figure): Bench {
  const b = benches.get(f.id);
  if (b?.figure === f) return b;
  const n = new Bench(f);
  benches.set(f.id, n);
  return n;
}

/** What the guide or a person knows about a figure beside its shape. */
export interface About { doubts?: { text: string; p: number }[]; checked?: number; madeBy?: 'guide' | 'person' }
export const shelf = new Store<{ own: Figure[]; about: Record<string, About> }>({ own: [], about: {} });
export const figures = () => [...GALLERY, ...shelf.get().own];
export const figureOf = (id: string) => figures().find((f) => f.id === id);
/** Adds a figure, or replaces the one with the same id. */
export function putOnShelf(f: Figure, about: About = {}) {
  const { own, about: a } = shelf.get();
  shelf.set({ own: own.some((x) => x.id === f.id) ? own.map((x) => (x.id === f.id ? f : x)) : [...own, f].slice(-12), about: { ...a, [f.id]: { ...a[f.id], ...about } } });
}
