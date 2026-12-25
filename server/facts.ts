import type { Spec } from '../shared/protocol.js';

/** What a figure says, as plain sentences that can be checked one by one. */
export function statements(title: string, s: Spec): string[] {
  if (s.kind === 'chart') return s.bars.map((b) => `${title}: ${b.name} is ${b.value} ${s.unit}`.trim());
  if (s.kind === 'network') return s.links.map((l) => `${title}: ${l.from} is directly connected to ${l.to}`);
  if (s.kind === 'rings') return s.parts_outside_in.slice(1).map((p, i) => `${title}: ${p} lies directly inside ${s.parts_outside_in[i]}`);
  if (s.kind === 'layers') return [...s.parts_top_down.map((p) => `${p} is a layer of ${s.whole}`), ...s.parts_top_down.slice(1).map((p, i) => `${title}: ${p} lies directly below ${s.parts_top_down[i]}`)];
  return s.parts.map((p) => `${p.name} is a part of ${p.inside ?? s.whole}`);
}
