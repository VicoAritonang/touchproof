import type { Figure } from '../core/figure';
import { sit } from '../core/exam';
import { FINGERS } from '../core/finger';
import { EXAMINER, READER } from '../core/nets';
import { touchVerdict } from '../core/repair';

export type Job =
  | { id: number; kind: 'judge'; figure: Figure; round: number }
  | { id: number; kind: 'sit'; figure: Figure; who: 'reader' | 'examiner'; finger: 'expert' | 'novice'; seed: number };

self.onmessage = (e: MessageEvent<Job>) => {
  const j = e.data;
  const out = j.kind === 'judge' ? touchVerdict(j.figure, READER, j.round) : sit(j.figure, j.who === 'reader' ? READER : EXAMINER, FINGERS[j.finger], j.seed);
  self.postMessage({ id: j.id, out });
};
