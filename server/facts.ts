import type { Spec } from '../shared/protocol.js';

/** What each kind of figure can show. The fast model picks one from the subject alone, before anything is drawn. */
export const SHAPES: { value: Spec['kind']; description: string }[] = [
  { value: 'chart', description: 'Amounts to compare: heights, temperatures, counts, shares.' },
  { value: 'network', description: 'Things that lead to, eat, feed or connect to each other: a cycle, a food web, a circuit, a family tree, steps in a process.' },
  { value: 'rings', description: 'Real parts that lie inside each other like an onion: the layers of a planet, a tree trunk cut across.' },
  { value: 'layers', description: 'Real parts stacked on top of each other: soil, the atmosphere, an ocean from surface to floor.' },
  { value: 'scene', description: 'Real parts at different places inside one outline: a cell, an eye, a flower, a machine.' },
];

/** What a figure says, as plain sentences that can be checked one by one. */
export function statements(title: string, s: Spec): string[] {
  if (s.kind === 'chart') return s.bars.map((b) => `${title}: ${b.name} is ${b.value} ${s.unit}`.trim());
  if (s.kind === 'network') return s.links.map((l) => `${title}: ${l.from} is directly connected to ${l.to}`);
  if (s.kind === 'rings') return s.parts_outside_in.slice(1).map((p, i) => `${title}: ${p} lies directly inside ${s.parts_outside_in[i]}`);
  if (s.kind === 'layers') return [...s.parts_top_down.map((p) => `${p} is a layer of ${s.whole}`), ...s.parts_top_down.slice(1).map((p, i) => `${title}: ${p} lies directly below ${s.parts_top_down[i]}`)];
  return s.parts.map((p) => `${p.name} is a part of ${p.inside ?? s.whole}`);
}
