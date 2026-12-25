import { FINGERS, type Finger } from './finger';
import { compile, type Figure, type Question } from './figure';
import { area, distToPolyline, inside, type Pt } from './geom';
import type { TouchNet } from './net';
import { answer, feelPage, type Answer, type Felt } from './reader';

/** Marks answers against the figure. The reader never has access to anything in this file. */
export interface Mark { question: Question; answer: Answer; right: boolean; said: string; expected: string }

export function codeFor(f: Figure, q: Question): string | undefined {
  if (q.kind === 'tallest') return undefined;
  const list = f.family === 'diagram' ? f.parts : f.family === 'chart' ? f.bars : f.nodes;
  return (list as { id: string; code: string }[]).find((x) => x.id === q.target)?.code;
}

/** The innermost part under a finger. */
export function partAt(f: Figure, p: Pt): string | null {
  if (f.family !== 'diagram') return null;
  let best: string | null = null, ba = Infinity;
  for (const q of f.parts) if (inside(p, q.poly) && area(q.poly) < ba) { ba = area(q.poly); best = q.id; }
  return best;
}

export function mark(f: Figure, q: Question, a: Answer): Mark {
  const done = (right: boolean, said: string, expected: string): Mark => ({ question: q, answer: a, right: a.ok && right, said: a.ok ? said : a.trouble?.why ?? 'no answer', expected });
  if (f.family === 'diagram' && q.kind === 'point') {
    const t = f.parts.find((p) => p.id === q.target)!;
    const hit = a.point ? partAt(f, a.point) : null, h = f.parts.find((p) => p.id === hit);
    // A fingertip is not a pin: just outside the outline still counts, unless it is on something smaller.
    const near = !!a.point && distToPolyline(a.point, t.poly, true) < 1.5 && (!h || area(h.poly) > area(t.poly));
    return done(hit === t.id || near, h ? h.name : 'empty paper', t.name);
  }
  if (f.family === 'chart' && q.kind === 'value') {
    const b = f.bars.find((x) => x.id === q.target)!;
    return done(a.value !== undefined && Math.abs(a.value - b.value) <= f.max * 0.04, a.value === undefined ? '' : a.value.toFixed(f.max >= 50 ? 0 : 1), String(b.value));
  }
  if (f.family === 'chart' && q.kind === 'tallest') {
    const b = f.bars.reduce((p, c) => (c.value > p.value ? c : p));
    return done(a.text === b.code, a.text ?? '', b.code);
  }
  if (f.family === 'network' && q.kind === 'joined') {
    const want = f.links.filter((l) => l.includes(q.target)).map((l) => f.nodes.find((n) => n.id === (l[0] === q.target ? l[1] : l[0]))!.code).sort();
    return done((a.set ?? []).join() === want.join(), (a.set ?? []).join(', ') || 'none', want.join(', '));
  }
  throw new Error(`question ${q.id} does not fit a ${f.family}`);
}

/** How often blind guessing would be right, for the same question. */
export function chance(f: Figure, q: Question): number {
  if (f.family === 'diagram') return 1 / f.parts.length;
  if (f.family === 'chart') return q.kind === 'tallest' ? 1 / f.bars.length : 0.08;
  return f.family === 'network' ? 1 / (2 ** (f.nodes.length - 1) - 1) : 0;
}

export interface Sitting { felt: Felt; marks: Mark[] }
export function sit(f: Figure, net: TouchNet, finger: Finger = FINGERS.expert, seed = 1): Sitting {
  const felt = feelPage(compile(f), finger, net, seed);
  return { felt, marks: f.questions.map((q) => mark(f, q, answer(felt, q, codeFor(f, q)))) };
}

/** 0 means touch added nothing over guessing, 1 means every question was answered. */
export const touchScore = (accuracy: number, guess: number) => (accuracy - guess) / (1 - guess);
