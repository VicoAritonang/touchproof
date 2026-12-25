import { useEffect, useState } from 'react';
import type { Sitting } from '../core/exam';
import type { Figure } from '../core/figure';
import { pool } from './pool';

/** Lets the reader sit the exam for a figure, and hands back the result when it is done. */
export function useSitting(figure: Figure, finger: 'expert' | 'novice' = 'expert', who: 'reader' | 'examiner' = 'examiner', seed = 501): Sitting | null {
  const [state, set] = useState<{ figure: Figure; finger: string; sitting: Sitting } | null>(null);
  useEffect(() => {
    let live = true;
    pool.sit(figure, who, finger, seed).then((sitting) => { if (live) set({ figure, finger, sitting }); });
    return () => { live = false; };
  }, [figure, finger, who, seed]);
  return state && state.figure === figure && state.finger === finger ? state.sitting : null;
}
