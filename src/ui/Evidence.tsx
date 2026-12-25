import { useState } from 'react';
import results from '../data/results.json';
import grating from '../data/grating.json';
import talk from '../data/guide.json';
import humans from '../data/humans.json';
import limits from '../data/limits.json';
import netReport from '../data/networks.json';
import { GALLERY } from '../core/gallery';
import { Field } from './Dots';

type Method = 'straight' | 'rulebook' | 'touch';
type Finger = 'expert' | 'novice';
interface Cell { figures: number; expert: number; expertCI: number[]; novice: number; noviceCI: number[]; rules: number; chance: number }
interface Gain { mean: number; ci: number[]; better: number; same: number; worse: number }
interface Results { settings: { rounds: number; tries: number; perFamily: number }; all: Record<Method, Cell>; families: Record<string, Record<Method, Cell>>; gains: Record<'touchOverStraight' | 'touchOverRulebook', Record<Finger, Gain>>; gallery: { figure: string; method: Method; expert: number; novice: number }[] }
const R = results as unknown as Results;
const NAMES: Record<Method, string> = { straight: 'Straight conversion', rulebook: 'Repaired by the rulebook', touch: 'Repaired by touch' };
const COLOR: Record<Method, string> = { straight: '#6d726f', rulebook: '#0074b2', touch: '#d53f18' };
const METHODS: Method[] = ['straight', 'rulebook', 'touch'];
const near = (gap: number) => (limits.braille as unknown as Row[]).find((r) => r.gap === gap)!.novice;
const one = (v: number) => `${(100 * v).toFixed(1)}%`;
const pc = (v: number) => `${Math.round(100 * v)}%`;

export function Evidence() {
  const [who, setWho] = useState<Finger>('expert');
  const g = R.gains.touchOverRulebook[who], s = R.all;
  const groups: [string, Record<Method, Cell>][] = [['All figures', R.all], ['Labelled diagrams', R.families.diagram], ['Bar charts', R.families.chart], ['Networks', R.families.network]];
  return (
    <main className="evidence">
      <section className="lead">
        <h1>Wrong answers fell from {one(1 - s.straight.expert)} to {one(1 - s.touch.expert)}</h1>
        <p>We generated {s.touch.figures} figures the system had never seen, prepared each one three ways, and let a separate examiner network answer every question by touch alone. The headline is for a practised finger. For a beginner, wrong answers fell from {one(1 - s.straight.novice)} to {one(1 - s.touch.novice)}.</p>
        <div className="fields">
          <Field wrong={Math.round(200 * (1 - s.straight.expert))}>Straight conversion. Of every 200 questions, {Math.round(200 * (1 - s.straight.expert))} are answered wrong.</Field>
          <Field wrong={Math.round(200 * (1 - s.touch.expert))}>After repair by touch, {Math.round(200 * (1 - s.touch.expert))} are.</Field>
        </div>
      </section>
      <section id="results">
        <div className="bar"><h2>Questions answered by touch</h2>
          <div className="toggle" role="group" aria-label="Finger"><button aria-pressed={who === 'expert'} onClick={() => setWho('expert')}>Practised finger</button><button aria-pressed={who === 'novice'} onClick={() => setWho('novice')}>Beginner</button></div>
        </div>
        <Dots groups={groups} who={who} />
        <table><caption>The same numbers. Brackets show the 95% interval, resampled by figure.</caption>
          <thead><tr><th>Figures</th>{METHODS.map((m) => <th key={m}>{NAMES[m]}</th>)}<th>Guessing</th></tr></thead>
          <tbody>{groups.map(([n, b]) => <tr key={n}><th>{n} ({b.touch.figures})</th>{METHODS.map((m) => { const ci = who === 'expert' ? b[m].expertCI : b[m].noviceCI; return <td key={m}>{(100 * b[m][who]).toFixed(1)}% <small>({(100 * ci[0]).toFixed(0)} to {(100 * ci[1]).toFixed(0)})</small></td>; })}<td>{(100 * b.touch.chance).toFixed(0)}%</td></tr>)}</tbody>
        </table>
      </section>
      <section className="two" id="rulebook">
        <div><h2>Is touch better than the rulebook?</h2>
          <p>The rulebook repair uses the same moves and the same number of attempts. Only the judge differs: spacing rules from the BANA guidelines instead of the finger. Judging by touch changed the score by <b>{(100 * g.mean).toFixed(1)} points</b> (95% interval {(100 * g.ci[0]).toFixed(1)} to {(100 * g.ci[1]).toFixed(1)}). It did better on {g.better} figures, the same on {g.same} and worse on {g.worse}.</p>
          <p>The gain is in diagrams and networks. Bar charts gain nothing. There a beginner answered {one(R.families.chart.touch.novice)} after the touch repair, {one(R.families.chart.rulebook.novice)} after the rulebook repair and {one(R.families.chart.straight.novice)} with no repair at all.</p>
          <p>Spacing rules broken per figure: {s.straight.rules.toFixed(1)} after straight conversion, {s.rulebook.rules.toFixed(1)} after the rulebook repair and {s.touch.rules.toFixed(1)} after the touch repair. The networks broke none, so there the rulebook had nothing to repair.</p></div>
        <div><h2>Does it fail where people do?</h2>
          <p>We set the skin blur so the finger drops to 75% on a ridge test at the width where people do: 1.04 mm for blind braille readers and 1.46 mm for sighted people (Van Boven et al., 2000). That is the left chart, and it fits because we made it fit. The right chart is a result. Nobody told the networks a spacing rule. For a beginner, a line 5 mm away does no harm, and reading gets steadily harder as the line comes closer: {pc(near(3))} at the 3 mm the BANA guidelines ask for, {pc(near(1))} at 1 mm, {pc(near(0))} when it touches.</p></div>
      </section>
      <section className="two" id="skin">
        <Curve title="Which way do the ridges run?" x="Ridge width, in mm" rows={grating} marks={[[1.04, 'Blind readers', 'left'], [1.46, 'Sighted', 'right']]} from={0.5} />
        <Curve title="Reading a label with a line beside it" x="Gap between the braille and the line, in mm" rows={limits.braille as unknown as Row[]} marks={[[3, 'BANA: 3 mm', 'right']]} from={0.5} />
      </section>
      <section className="two" id="letters">
        <div><h2>Do the same letters feel alike?</h2>
          <p>This check uses data we never used to build the finger. In a 2026 study, {humans.readers} blind braille readers compared all {humans.pairs} pairs of letters (<a href="https://doi.org/10.1186/s41235-025-00690-x">Özkan et al.</a>). We asked which pairs feel most alike to our finger, and compared the two rankings.</p>
          <p>They agree in part. The match is better than chance for every version we tried, and at best a little better than counting how many dots differ. The mix-up people make most, n with o, is not the one our finger makes most. The skin model gets some of human touch right, not all of it.</p></div>
        <div><table><caption>Rank correlation with human errors. 0 is no relation, 1 is the same order.</caption>
          <thead><tr><th>What we compared</th><th>Match</th></tr></thead>
          <tbody>{([['dots', 'Number of dots that differ (no touch model)'], ['skin, practised', 'Pressure on the skin, practised finger'], ['skin, beginner', 'Pressure on the skin, beginner'], ['network, practised', 'What the network reads, practised finger'], ['network, beginner', 'What the network reads, beginner']] as const).map(([k, t]) => <tr key={k}><th>{t}</th><td>{humans.measures[k].rho.toFixed(2)}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section id="school">
        <h2>The six school figures</h2>
        <table><caption>Average over three sittings, {who === 'expert' ? 'practised finger' : 'beginner'}. These figures were drawn by hand and are not part of the numbers above.</caption>
          <thead><tr><th>Figure</th>{METHODS.map((m) => <th key={m}>{NAMES[m]}</th>)}</tr></thead>
          <tbody>{GALLERY.map((f) => <tr key={f.id}><th><a href={`#/workbench/${f.id}`}>{f.title}</a></th>{METHODS.map((m) => <td key={m}>{pc(R.gallery.find((r) => r.figure === f.id && r.method === m)?.[who] ?? 0)}</td>)}</tr>)}</tbody>
        </table>
      </section>
      <section className="two" id="guide-test">
        <div><h2>How well does the guide understand people?</h2>
          <p>Two OpenAI models share that work. GPT-4o mini talks and plans. A fast decision model reads every message first. When it is sure, it opens the right figure by itself. When it is not, the chat model decides. It also compares each reply with the page before the reply counts as finished.</p>
          <p>We wrote 60 messages in English and Indonesian, set the thresholds on half of them and ran the other half once. The fast model answered in about half the time and was far better at telling which finger a message is about. GPT-4o mini was a little better at telling what a person wants.</p>
          <p>We also wrote replies that state something false about the page. The check stopped {talk.check.caught[0]} of the {talk.check.caught[1]} false ones and {talk.check.false_alarms[0]} of the {talk.check.false_alarms[1]} true ones. All these sets are small and ours, so they show that it works, not how often it errs.</p></div>
        <div><table><caption>Answers that were right, on the {talk.messages} messages we held back</caption>
          <thead><tr><th>What the model had to tell</th><th>Fast model</th><th>GPT-4o mini</th></tr></thead>
          <tbody>{([['job', 'What the person wants'], ['figure', 'Which figure is meant'], ['finger', 'Which finger is meant'], ['opens_alone', 'Whether opening a page is enough'], ['flags', 'Harmful or manipulative messages']] as const).map(([k, t]) => <tr key={k}><th>{t}</th><td>{talk.fast[k].join(' of ')}</td><td>{talk.chat[k].join(' of ')}</td></tr>)}
            <tr><th>Usual time to answer</th><td>{(talk.fast.median_ms / 1000).toFixed(1)} s</td><td>{(talk.chat.median_ms / 1000).toFixed(1)} s</td></tr></tbody>
        </table></div>
      </section>
      <section className="two prose">
        <div><h2>What the AI is</h2>
          <p>Two small neural networks per reader, {netReport.parameters.toLocaleString('en')} numbers in total. One feels a patch of page 8.8 mm wide and says what is there: outline, thin line, texture, braille or nothing. The other reads one braille cell. We trained both from scratch on simulated pages. They see no picture, no colour and no words, so they cannot guess from biology that a round thing in a cell is the nucleus.</p>
          <p>Following a line, counting bars and choosing repairs is ordinary code that works only from what the networks felt. All of this runs in your browser. Only the guide needs a server, and it has no say in any score on this page.</p></div>
        <div id="limits"><h2>What this does not show</h2>
          <ul>
            <li>No blind reader has tested it yet. That is the next step, and the only test that settles the matter.</li>
            <li>The finger models skin, not strategy, memory or fatigue. Real readers use several fingers and both hands.</li>
            <li>The test figures are generated. They cover three kinds of figure, not maps, graphs of functions or photographs.</li>
            <li>A figure that passes can still be scientifically wrong. A teacher has to approve it.</li>
          </ul></div>
      </section>
    </main>
  );
}

function Dots({ groups, who }: { groups: [string, Record<Method, Cell>][]; who: Finger }) {
  const [tip, setTip] = useState<string | null>(null);
  const W = 900, L = 170, rowH = 78, H = groups.length * rowH + 34, lo = 0.6, x = (v: number) => L + ((v - lo) / (1 - lo)) * (W - L - 24);
  return (
    <div className="chart">
      <ul className="key">{METHODS.map((m) => <li key={m}><Mark m={m} x={9} y={9} svg />{NAMES[m]}</li>)}</ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Share of questions answered by touch, by kind of figure and by repair method. The table below has the same numbers.">
        {[0.6, 0.7, 0.8, 0.9, 1].map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={0} y2={H - 26} className="grid" /><text x={x(v)} y={H - 8} textAnchor="middle">{pc(v)}</text></g>)}
        {groups.map(([name, b], i) => (
          <g key={name}>
            {i > 0 && <line x1={0} x2={W} y1={i * rowH} y2={i * rowH} className="grid" />}
            <text x={0} y={i * rowH + rowH / 2 + 5} className="name">{name}</text>
            {METHODS.map((m, k) => {
              const y = i * rowH + 18 + k * 21, ci = who === 'expert' ? b[m].expertCI : b[m].noviceCI, v = b[m][who];
              return <g key={m} onPointerEnter={() => setTip(`${name}, ${NAMES[m].toLowerCase()}: ${(100 * v).toFixed(1)}%, 95% interval ${(100 * ci[0]).toFixed(1)} to ${(100 * ci[1]).toFixed(1)}`)} onPointerLeave={() => setTip(null)}>
                <rect x={L} y={y - 10} width={W - L} height={20} fill="transparent" />
                <line x1={x(ci[0])} x2={x(ci[1])} y1={y} y2={y} stroke={COLOR[m]} strokeWidth={2} strokeLinecap="round" />
                <Mark m={m} x={x(v)} y={y} />
              </g>;
            })}
          </g>
        ))}
      </svg>
      <p className="tip" aria-live="polite">{tip ?? 'Dots show the average. Lines show the 95% interval. The scale starts at 60%.'}</p>
    </div>
  );
}

/** Colour and shape both carry the method. */
function Mark({ m, x, y, svg }: { m: Method; x: number; y: number; svg?: boolean }) {
  const c = COLOR[m], s = m === 'straight' ? <circle cx={x} cy={y} r={5.5} fill="#fff" stroke={c} strokeWidth={2.5} /> : m === 'rulebook' ? <rect x={x - 5.5} y={y - 5.5} width={11} height={11} rx={1.5} fill={c} stroke="#fff" strokeWidth={1.5} /> : <circle cx={x} cy={y} r={7} fill={c} stroke="#fff" strokeWidth={1.5} />;
  return svg ? <svg width={18} height={18} aria-hidden>{s}</svg> : s;
}

interface Row { gap: number; expert: number; novice: number }
function Curve({ title, x: label, rows, marks, from }: { title: string; x: string; rows: Row[]; marks: [number, string, 'left' | 'right'][]; from: number }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 460, H = 270, L = 44, T = 14, B = 46, max = rows[rows.length - 1].gap, min = Math.floor(rows[0].gap);
  const step = max > 3 ? 1 : 0.5;
  const x = (v: number) => L + ((v - min) / (max - min)) * (W - L - 92), y = (v: number) => T + ((1 - v) / (1 - from)) * (H - T - B);
  const path = (k: Finger) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.gap)} ${y(r[k])}`).join('');
  const end = rows[rows.length - 1], near = at === null ? null : rows[at];
  const split = Math.abs(y(end.expert) - y(end.novice)) < 18;
  return (
    <figure className="chart">
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${rows.map((r) => `${r.gap} mm: practised ${pc(r.expert)}, beginner ${pc(r.novice)}`).join('; ')}`}
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), v = ((e.clientX - b.left) / b.width) * W; setAt(rows.reduce((m, r, i) => (Math.abs(x(r.gap) - v) < Math.abs(x(rows[m].gap) - v) ? i : m), 0)); }} onPointerLeave={() => setAt(null)}>
        {[from, (1 + from) / 2, 1].map((v) => <g key={v}><line x1={L} x2={x(max)} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 8} y={y(v) + 5} textAnchor="end">{pc(v)}</text></g>)}
        {Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step).map((v) => <text key={v} x={x(v)} y={H - B + 20} textAnchor="middle">{v}</text>)}
        <text x={x((min + max) / 2)} y={H - 6} textAnchor="middle">{label}</text>
        {marks.map(([v, t, side]) => <g key={t}><line x1={x(v)} x2={x(v)} y1={T} y2={y(from)} className="rule3" /><text x={x(v) + (side === 'left' ? -7 : 7)} y={y(from + (side === 'left' ? 0.7 : 0.3) * (1 - from))} textAnchor={side === 'left' ? 'end' : 'start'}>{t}</text></g>)}
        {near && <line x1={x(near.gap)} x2={x(near.gap)} y1={T} y2={y(from)} className="hair" />}
        <path d={path('novice')} fill="none" stroke="#6d726f" strokeWidth={2} strokeDasharray="5 4" /><path d={path('expert')} fill="none" stroke="#d53f18" strokeWidth={2.5} />
        {near && (['novice', 'expert'] as const).map((k) => <circle key={k} cx={x(near.gap)} cy={y(near[k])} r={5} fill={k === 'expert' ? '#d53f18' : '#6d726f'} stroke="#fff" strokeWidth={2} />)}
        <text x={x(max) + 8} y={y(end.expert) + (split ? -2 : 5)}>Practised</text><text x={x(max) + 8} y={y(end.novice) + (split ? 16 : 5)}>Beginner</text>
      </svg>
      <p className="tip" aria-live="polite">{near ? `${near.gap} mm: practised ${pc(near.expert)}, beginner ${pc(near.novice)}` : 'Move over the chart to read values.'}</p>
    </figure>
  );
}
