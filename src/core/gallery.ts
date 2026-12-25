import { chartFrom, autoLabel, networkFrom } from './generate';
import type { Diagram, Figure, Part, Question } from './figure';
import { bbox, blob, type Pt } from './geom';

/** School figures drawn for this project. Shapes are simplified by hand and carry no third-party artwork. */
type P = Omit<Part, 'id' | 'texture' | 'label'> & { texture?: Part['texture'] };

function diagram(id: string, title: string, subject: string, list: P[], details: Diagram['details'], ask: Record<string, string> = {}): Diagram {
  const parts: Part[] = list.map((p, i) => ({ id: `p${i}`, texture: 'none', ...p }));
  autoLabel(parts, bbox(parts[0].poly));
  const questions: Question[] = parts.map((p) => ({ id: `q-${p.id}`, kind: 'point', target: p.id, text: ask[p.code] ?? `Put your finger on the ${p.name}.` }));
  return { family: 'diagram', id, title, subject, parts, details, questions, removed: [] };
}

const line = (id: string, ...pts: Pt[]) => ({ id, pts });

const cell = diagram('cell', 'Animal cell', 'Biology', [
  { name: 'cytoplasm', code: 'cy', poly: blob(100, 100, 68, 62, 0.03, 1), color: '#f7dfc8' },
  { name: 'nucleus', code: 'nu', poly: blob(94, 94, 23, 21, 0.02, 2), color: '#a48bc7', texture: 'dots' },
  { name: 'nucleolus', code: 'no', poly: blob(98, 90, 6.5, 6), color: '#5b3f8c' },
  { name: 'mitochondrion', code: 'mi', poly: blob(137, 78, 14, 6.5, 0.03, 0, 0.6), color: '#e07a5f', texture: 'stripes' },
  { name: 'vacuole', code: 'va', poly: blob(128, 126, 9, 8, 0.05, 3), color: '#8ecae6' },
  { name: 'Golgi body', code: 'go', poly: blob(72, 133, 15, 5.5, 0.1, 2, -0.35), color: '#f2b134', texture: 'diagonal' },
  { name: 'lysosome', code: 'ly', poly: blob(116, 118, 3.6, 3.6), color: '#4c956c' },
], [line('d1', [58, 78], [65, 72]), line('d2', [104, 144], [113, 147]), line('d3', [60, 112], [68, 113])], { cy: 'Put your finger on the cytoplasm, outside every organelle.' });

const eye = diagram('eye', 'The human eye', 'Biology', [
  { name: 'vitreous body', code: 'vb', poly: blob(104, 100, 60, 58, 0), color: '#e8f1f5' },
  { name: 'lens', code: 'le', poly: blob(59, 100, 6.5, 15), color: '#9ad1d4', texture: 'dots' },
  { name: 'macula', code: 'ma', poly: blob(155, 98, 3.4, 5.5), color: '#e9c46a' },
  { name: 'optic disc', code: 'od', poly: blob(149, 121, 4, 6, 0, 0, 0.45), color: '#e76f51' },
  { name: 'ciliary muscle, top', code: 'ct', poly: blob(66, 72, 8, 4.5, 0.05, 0, -0.75), color: '#c1666b', texture: 'stripes' },
  { name: 'ciliary muscle, bottom', code: 'cb', poly: blob(66, 128, 8, 4.5, 0.05, 0, 0.75), color: '#c1666b', texture: 'stripes' },
], [line('d1', [62, 84], [65, 78]), line('d2', [62, 116], [65, 122])]);

const volcano = diagram('volcano', 'Inside a volcano', 'Earth science', [
  { name: 'rock', code: 'ro', poly: [[28, 168], [28, 142], [58, 126], [88, 50], [112, 50], [142, 126], [172, 142], [172, 168]], color: '#c9ada7' },
  { name: 'magma chamber', code: 'mc', poly: blob(100, 150, 32, 11, 0.05, 1), color: '#e63946', texture: 'dots' },
  { name: 'main vent', code: 'mv', poly: [[97, 135], [97.5, 66], [102.5, 66], [103, 135]], color: '#f3722c' },
  { name: 'crater', code: 'cr', poly: [[92, 54], [108, 54], [103, 62], [97, 62]], color: '#ffb703' },
  { name: 'side vent', code: 'sv', poly: [[107, 122], [128, 104], [131, 108], [109, 128]], color: '#f3722c' },
], [line('d1', [46, 146], [60, 141]), line('d2', [140, 143], [154, 148]), line('d3', [80, 104], [90, 101])]);

const gravity = chartFrom('gravity', 'Gravity on the planets', 'Physics', [
  { id: 'b0', name: 'Mercury', code: 'me', value: 3.7 }, { id: 'b1', name: 'Venus', code: 've', value: 8.9 },
  { id: 'b2', name: 'Earth', code: 'ea', value: 9.8 }, { id: 'b3', name: 'Mars', code: 'ma', value: 3.7 },
  { id: 'b4', name: 'Jupiter', code: 'ju', value: 23.1 }, { id: 'b5', name: 'Saturn', code: 'sa', value: 9 },
  { id: 'b6', name: 'Uranus', code: 'ur', value: 8.7 }, { id: 'b7', name: 'Neptune', code: 'ne', value: 11 },
], 25, 2.5, 'm/s²', 'dots');
gravity.layout.step = 5;

const foodweb = networkFrom('foodweb', 'A meadow food web', 'Ecology', [
  { id: 'gr', name: 'grass', code: 'gr', at: [96, 180], r: 9.5 }, { id: 'ra', name: 'rabbit', code: 'ra', at: [38, 128], r: 9.5 },
  { id: 'gh', name: 'grasshopper', code: 'gh', at: [150, 142], r: 9.5 }, { id: 'fr', name: 'frog', code: 'fr', at: [176, 92], r: 9.5 },
  { id: 'fo', name: 'fox', code: 'fo', at: [30, 58], r: 9.5 }, { id: 'sn', name: 'snake', code: 'sn', at: [118, 78], r: 9.5 },
  { id: 'ha', name: 'hawk', code: 'ha', at: [98, 22], r: 9.5 },
], [['gr', 'ra'], ['gr', 'gh'], ['gh', 'fr'], ['fr', 'sn'], ['ra', 'fo'], ['ra', 'ha'], ['sn', 'ha'], ['ra', 'sn'], ['fr', 'ha']]);

const circuit = networkFrom('circuit', 'Lamps in a circuit', 'Physics', [
  { id: 'ba', name: 'battery', code: 'ba', at: [32, 100], r: 9.5 }, { id: 'sw', name: 'switch', code: 'sw', at: [74, 34], r: 9.5 },
  { id: 'jl', name: 'left junction', code: 'jl', at: [112, 66], r: 9.5 }, { id: 'jr', name: 'right junction', code: 'jr', at: [112, 148], r: 9.5 },
  { id: 'la', name: 'lamp 1', code: 'la', at: [96, 106], r: 9.5 }, { id: 'lb', name: 'lamp 2', code: 'lb', at: [140, 108], r: 9.5 },
  { id: 'lc', name: 'lamp 3', code: 'lc', at: [176, 104], r: 9.5 },
], [['ba', 'sw'], ['sw', 'jl'], ['jl', 'la'], ['jl', 'lb'], ['jl', 'lc'], ['la', 'jr'], ['lb', 'jr'], ['lc', 'jr'], ['jr', 'ba']]);

export const GALLERY: Figure[] = [cell, eye, volcano, gravity, foodweb, circuit];
