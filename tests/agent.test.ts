import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOLS, toolsFor, type Spec } from '../shared/protocol';
import { statements } from '../server/facts';
import { build, directions, edit, find, named, partial, shapeOf, vary, whereLost } from '../src/agent/figures';
import { nextQuestion, plainQuestions, type Tried } from '../src/agent/stage';
import { textBox } from '../src/core/braille';
import { heightMap } from '../src/core/drawing';
import { compile, type Diagram, type Figure, type Part } from '../src/core/figure';
import { sit } from '../src/core/exam';
import { FINGERS } from '../src/core/finger';
import { GALLERY } from '../src/core/gallery';
import { bbox, boxCenter } from '../src/core/geom';
import { lint } from '../src/core/lint';
import { READER } from '../src/core/nets';

const SPECS: [string, Spec][] = [
  ['Rainfall', { kind: 'chart', unit: 'mm', bars: [{ name: 'May', value: 40 }, { name: 'June', value: 12.5 }, { name: 'July', value: 3 }] }],
  ['Water cycle', { kind: 'network', arrangement: 'ring', items: ['ocean', 'cloud', 'rain', 'river'], links: [{ from: 'ocean', to: 'cloud' }, { from: 'cloud', to: 'rain' }, { from: 'rain', to: 'river' }, { from: 'river', to: 'ocean' }] }],
  ['Food web', { kind: 'network', arrangement: 'web', items: ['grass', 'rabbit', 'fox', 'owl', 'mouse'], links: [{ from: 'grass', to: 'rabbit' }, { from: 'grass', to: 'mouse' }, { from: 'rabbit', to: 'fox' }, { from: 'mouse', to: 'owl' }, { from: 'mouse', to: 'fox' }] }],
  ['Atom', { kind: 'rings', parts_outside_in: ['outer shell', 'inner shell', 'nucleus'] }],
  ['Soil', { kind: 'layers', whole: 'soil', parts_top_down: ['humus', 'topsoil', 'subsoil', 'bedrock'] }],
  ['Plant cell', { kind: 'scene', whole: 'cell wall', parts: [
    { name: 'nucleus', shape: 'circle', place: 'left', size: 'medium', inside: null }, { name: 'nucleolus', shape: 'circle', place: 'left', size: 'small', inside: 'nucleus' },
    { name: 'vacuole', shape: 'oval', place: 'right', size: 'large', inside: null }, { name: 'chloroplast', shape: 'oval', place: 'bottom', size: 'medium', inside: null }] }],
];
const made = SPECS.map(([t, s]) => build(`made-${t}`, t, '', s));
const get = (f: Figure, n: string) => find(f, n)!;

describe('figures drawn from a description', () => {
  it.each(made.map((f) => [f.title, f] as const))('%s fits on the page and has something to feel', (_, f) => {
    for (const x of named(f)) { const b = bbox(shapeOf(f, x.id)!); expect(Math.min(b.x0, b.y0)).toBeGreaterThanOrEqual(0); expect(Math.max(b.x1, b.y1)).toBeLessThanOrEqual(200); }
    expect(heightMap(compile(f)).data.some((v) => v > 0)).toBe(true);
    expect(f.questions.length).toBeGreaterThan(0);
    expect(new Set(named(f).map((x) => x.code)).size).toBe(named(f).length);
  });
  it('keeps every value and link it was given', () => {
    expect((made[0] as Extract<Figure, { family: 'chart' }>).bars.map((b) => [b.name, b.value])).toEqual([['May', 40], ['June', 12.5], ['July', 3]]);
    expect((made[1] as Extract<Figure, { family: 'network' }>).links).toHaveLength(4);
  });
  it('gives a cycle a page without spacing errors', () => { expect(lint(made[1])).toEqual([]); });
  it('refuses what cannot be felt on one page', () => {
    expect(() => build('x', 'x', '', { kind: 'chart', unit: '', bars: [{ name: 'only', value: 1 }] })).toThrow(/2 to 9/);
    expect(() => build('x', 'x', '', { kind: 'rings', parts_outside_in: ['core', 'Core'] })).toThrow(/same name/);
    expect(() => build('x', 'x', '', { kind: 'network', arrangement: 'web', items: ['a', 'b', 'c'], links: [{ from: 'a', to: 'z' }] })).toThrow(/exact names/);
  });
});

describe('changes a person asks for', () => {
  const cell = GALLERY[0], before = JSON.stringify(cell);
  it('does what it says and leaves the original alone', () => {
    const { figure, done, failed } = edit(cell, 'copy', [{ action: 'rename', target: 'the nucleus', value: 'control centre' }, { action: 'remove', target: 'vacuole', value: '' }, { action: 'enlarge', target: 'dragon', value: '120' }]);
    expect(done).toHaveLength(2); expect(failed).toEqual(['No part is called "dragon"']);
    expect(find(figure, 'control centre')).toBeTruthy(); expect(find(figure, 'vacuole')).toBeUndefined();
    expect(figure.questions.some((q) => q.text.includes('vacuole'))).toBe(false);
    expect(JSON.stringify(cell)).toBe(before);
  });
  it('varies one thing at a time in an experiment', () => {
    const a = vary(cell, 'label_gap', null, 1) as Extract<Figure, { family: 'diagram' }>;
    expect(a.parts.filter((p) => p.label).every((p) => p.label!.gap === 1)).toBe(true);
    expect(a.parts.map((p) => p.poly)).toEqual((cell as typeof a).parts.map((p) => p.poly));
  });
  it('shows a figure in layers without changing it', () => {
    const one = partial(cell, [get(cell, 'nucleus').id]);
    expect(named(one)).toHaveLength(1); expect(JSON.stringify(cell)).toBe(before);
  });
});

describe('directions for a hand', () => {
  it('names the label, the way and the part', () => {
    for (const f of [...GALLERY, ...made]) for (const x of named(f)) { const d = directions(f, x); expect(d).toContain([...x.code].join(' ')); expect(d).not.toMatch(/undefined|NaN/); }
  });
});

describe('tools', () => {
  const walk = (s: Record<string, unknown>, at: string): void => {
    if (s.type === 'object') { expect(s.additionalProperties, at).toBe(false); expect(s.required, at).toEqual(Object.keys(s.properties as object)); for (const [k, v] of Object.entries(s.properties as Record<string, Record<string, unknown>>)) walk(v, `${at}.${k}`); }
    if (s.items) walk(s.items as Record<string, unknown>, `${at}[]`);
    for (const x of (s.anyOf as Record<string, unknown>[] | undefined) ?? []) walk(x, `${at}|`);
  };
  it('have strict schemas, so a call can only have the shape we expect', () => { for (const t of TOOLS) walk(t.parameters, t.name); });
  it('each have code behind them', () => {
    const src = readFileSync(new URL('../src/agent/tools.ts', import.meta.url), 'utf8');
    for (const t of TOOLS) expect(src).toMatch(new RegExp(`\\n  (async )?${t.name}[(:]`));
  });
  it('cannot sign, print or send', () => { for (const t of TOOLS) expect(t.name).not.toMatch(/approve|print|export|send|^sign/); });
  it('are only offered for the job at hand', () => { expect(toolsFor(['remember']).map((t) => t.name)).not.toContain('make_figure'); expect(toolsFor(['make']).length).toBeLessThan(TOOLS.length); });
});

it('splits a figure into statements that can be checked one by one', () => {
  expect(statements('Soil', SPECS[4][1])).toHaveLength(4 + 3);
  expect(statements('Rainfall', SPECS[0][1])[1]).toBe('Rainfall: June is 12.5 mm');
});

it('asks next about the part that is known least, never twice in a row', () => {
  const bank = plainQuestions(GALLERY[0]), tried: Tried[] = [];
  let last = '';
  for (let i = 0; i < 12; i++) {
    const q = nextQuestion(bank, tried)!;
    expect(q.part).not.toBe(last); last = q.part;
    tried.push({ ask: q, said: '', verdict: q.part === 'nucleus' ? 'wrong' : 'right', feedback: '', ms: 0 });
  }
  expect(tried.filter((t) => t.ask.part === 'nucleus').length).toBeGreaterThan(1);
});

it('plays back recordings that end and that call real tools only', () => {
  const list = JSON.parse(readFileSync(new URL('../src/agent/recorded.json', import.meta.url), 'utf8')) as { ask: string; steps: { t: string; name?: string; more?: boolean }[][] }[];
  const names = new Set<string>(TOOLS.map((t) => t.name));
  expect(list).toHaveLength(6);
  for (const r of list) { for (const e of r.steps.flat()) if (e.t === 'call') expect(names).toContain(e.name); expect(r.steps.at(-1)!.some((e) => e.t === 'end' && !e.more)).toBe(true); }
});

describe('why the finger got lost', () => {
  const volcano = GALLERY.find((g) => g.id === 'volcano')! as Diagram, part = (name: string) => find(volcano, name)! as Part;
  const start = (p: Part) => boxCenter(textBox(p.code, p.label!.at));

  it('names the label line the finger really went on along', () => {
    const lost = sit(volcano, READER, FINGERS.novice, 1).marks.find((m) => !m.right && 'target' in m.question && m.question.target === part('rock').id)!;
    expect(lost.said).toBe('magma chamber');
    expect(whereLost(volcano, part('rock'), lost.answer.path)).toMatch(/followed the line for .* cm and then left it\. The line of the label for magma chamber/);
  });
  it('says so when the finger stops halfway', () => {
    const p = part('crater'), c = start(p), t = p.label!.tip;
    expect(whereLost(volcano, p, [c, [(c[0] + t[0]) / 2, (c[1] + t[1]) / 2]])).toMatch(/stayed on the line but stopped/);
  });
  it('does not blame anything when the finger arrives', () => {
    const p = part('crater');
    expect(whereLost(volcano, p, [start(p), p.label!.tip])).toBe('It followed the line to its end.');
  });
  it('names the nearest thing when the label could not be read', () => {
    expect(whereLost(volcano, part('rock'), [])).toMatch(/could not read the braille/);
  });
});
