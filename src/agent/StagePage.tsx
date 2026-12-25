import { useMemo, useState } from 'react';
import type { Block, LessonCard } from '../../shared/protocol';
import { keyOf, type Figure } from '../core/figure';
import { benchOf, figureOf, shelf, useStore, type Bench, type Who } from '../ui/bench';
import { right } from '../ui/report';
import { Printed, Relief, Sheet, Spots, partAt, pointOn } from '../ui/Sheets';
import { Cell } from '../ui/Dots';
import { find, named, partial } from './figures';
import { STARTERS, guide } from './guide';
import { answer, mastery, pointed } from './practice';
import { canListen, listen, say, stopListening } from './speech';
import { moveTour, stage, type Trial, type View, type Work } from './stage';

/** The page the guide composes. Everything on it is live: figures open, tours play, experiments can be read. */
export function StagePage() {
  const { view: v } = useStore(stage);
  return <main className="stage">{v.kind === 'empty' ? <Empty /> : v.kind === 'page' ? <Composed v={v} /> : v.kind === 'tour' ? <Tour v={v} /> : v.kind === 'experiment' ? <Experiment v={v} /> : v.kind === 'lesson' ? <Lesson v={v} /> : <Practice key={v.figure.id} v={v} />}</main>;
}

function Empty() {
  return (
    <section className="empty">
      <h1>Ask, and this page fills up</h1>
      <p>The guide builds pages here while it talks: tours of a figure, comparisons, experiments, practice rounds and whole lessons. Everything it says about touch comes from the simulated finger.</p>
      <ul className="starters">{STARTERS.map((q) => <li key={q.ask}><button onClick={() => { void guide.ask(q.ask); }}><Cell ch={q.short} />{q.short}</button></li>)}</ul>
    </section>
  );
}

const Open = ({ f }: { f: Figure }) => <a href={`#/workbench/${f.id}`}>Open on the workbench</a>;
const spots = (f: Figure, names: string[]) => names.map((n) => find(f, n)?.id).filter((x): x is string => !!x);

function Composed({ v }: { v: Extract<View, { kind: 'page' }> }) {
  return <><h1>{v.title}</h1><div className="blocks">{v.blocks.map((b, i) => <BlockView key={i} b={b} />)}</div></>;
}
function BlockView({ b }: { b: Block }) {
  useStore(shelf);
  if (b.type === 'text') return <p className="block words">{b.text}</p>;
  if (b.type === 'note') return <p className="block note">{b.text}</p>;
  if (b.type === 'steps') return <ol className="block steps">{b.items.map((x) => <li key={x}>{x}</li>)}</ol>;
  if (b.type === 'table') return <div className="block wide scroll"><table><thead><tr>{b.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, k) => (k ? <td key={k}>{c}</td> : <th key={k}>{c}</th>))}</tr>)}</tbody></table></div>;
  if (b.type === 'bars') { const top = Math.max(...b.items.map((x) => x.value), 1e-9); return <figure className="block bars"><h2>{b.title}</h2><dl>{b.items.map((x) => <div key={x.name}><dt>{x.name}</dt><dd><i style={{ width: `${Math.max(0, (100 * x.value) / top)}%` }} /><span>{x.value}{b.unit === '%' ? '%' : b.unit ? ` ${b.unit}` : ''}</span></dd></div>)}</dl></figure>; }
  const f = figureOf(b.figure);
  if (!f) return null;
  if (b.type === 'key') return <div className="block"><h2>Braille labels</h2><dl className="codes">{keyOf(benchOf(f).current).map((k) => <div key={k.code}><dt>{k.code}</dt><dd>{k.name}</dd></div>)}</dl></div>;
  return b.type === 'compare' ? <Compare bench={benchOf(f)} caption={b.caption} /> : <One bench={benchOf(f)} b={b} />;
}
function One({ bench, b }: { bench: Bench; b: Extract<Block, { type: 'figure' }> }) {
  useStore(bench);
  const f = b.version === 'repaired' ? bench.repaired ?? bench.figure : bench.figure;
  return <figure className="block"><Sheet figure={f}><Relief figure={f} /><Spots figure={f} ids={spots(f, b.spotlight)} /></Sheet><figcaption><span>{b.caption}</span><Open f={bench.figure} /></figcaption></figure>;
}
function Compare({ bench, caption }: { bench: Bench; caption: string }) {
  const s = useStore(bench), last = bench.repaired;
  const line = (sat: typeof s.first) => sat && `Practised ${right(sat.expert.marks)}, beginner ${right(sat.novice.marks)} of ${sat.expert.marks.length}`;
  return (
    <figure className="block wide">
      <div className="pair">
        <div><Sheet figure={bench.figure}><Relief figure={bench.figure} /></Sheet><p><b>First version.</b> {line(s.first)}</p></div>
        <div>{last ? <Sheet figure={last}><Relief figure={last} /></Sheet> : <div className="sheet waiting">Repairing…</div>}<p><b>Repaired.</b> {line(s.last)}</p></div>
      </div>
      <figcaption><span>{caption}</span><Open f={bench.figure} /></figcaption>
    </figure>
  );
}

function Tour({ v }: { v: Extract<View, { kind: 'tour' }> }) {
  const { aloud } = useStore(stage), stop = v.stops[v.at], end = v.at === v.stops.length - 1;
  // Parts arrive one at a time, the way teachers layer tactile diagrams.
  const f = useMemo(() => partial(v.figure, v.stops.slice(0, v.at + 1).map((s) => s.id)), [v.figure, v.stops, v.at]);
  return (
    <>
      <h1>{v.figure.title}, one part at a time</h1>
      <div className="tour">
        <div className="twin"><Sheet figure={f}><Printed figure={f} label={`${v.figure.title} with ${v.at + 1} of ${v.stops.length} parts`} /><Spots figure={f} ids={[stop.id]} /></Sheet><Sheet figure={f}><Relief figure={f} live /><Spots figure={f} ids={[stop.id]} /></Sheet></div>
        <div className="told">
          <div aria-live={aloud ? 'off' : 'polite'}><h2>{stop.name}</h2><p>{stop.say}</p><p className="way">{stop.way}</p></div>
          <div className="actions">
            <button className="primary" onClick={() => moveTour({ playing: !v.playing, at: v.playing ? v.at : end ? 0 : v.at })}>{v.playing ? 'Pause' : end ? 'Play again' : 'Go on'}</button>
            <button className="quiet" disabled={!v.at} onClick={() => moveTour({ at: v.at - 1 })}>Back</button>
            <button className="quiet" disabled={end} onClick={() => moveTour({ at: v.at + 1 })}>Next</button>
          </div>
          <ol className="stops">{v.stops.map((s, i) => <li key={s.id}><button aria-current={i === v.at ? 'step' : undefined} onClick={() => moveTour({ at: i })}>{s.name}</button></li>)}</ol>
          <Open f={v.figure} />
        </div>
      </div>
    </>
  );
}

const FINGER: Record<Who, { name: string; color: string }> = { expert: { name: 'Practised finger', color: '#7b3fb5' }, novice: { name: 'Beginner', color: '#c2570c' } };
function Experiment({ v }: { v: Extract<View, { kind: 'experiment' }> }) {
  const [at, setAt] = useState<number | null>(null), t = v.trials, pick = t[at ?? t.length - 1];
  const W = 640, H = 300, L = 46, R = 130, B = 46, T = 16, x = (i: number) => (v.of < 2 ? L : L + ((W - L - R) * i) / (v.of - 1)), y = (p: number) => T + (H - T - B) * (1 - p);
  const unit = v.unit ? ` ${v.unit}` : '', name = (r: Trial) => (v.name === 'Textures' ? (r.value ? 'With' : 'Without') : `${r.value}${unit}`);
  const apart = pick ? Math.abs(y(t[t.length - 1].expert) - y(t[t.length - 1].novice)) : 99;
  return (
    <>
      <h1>{v.title}</h1>
      <p className="lede" aria-live="polite">{t.length < v.of ? `Feeling version ${t.length + 1} of ${v.of}…` : 'Each point is the average of six sittings on one figure. Differences below 10 points mean nothing.'}</p>
      <div className="lab">
        <div className="chart">
          <h2>Questions answered by touch</h2>
          <ul className="key">{(['expert', 'novice'] as const).map((w) => <li key={w}><svg viewBox="0 0 18 18" aria-hidden>{w === 'expert' ? <circle cx="9" cy="9" r="6" fill={FINGER[w].color} /> : <rect x="3.5" y="3.5" width="11" height="11" fill={FINGER[w].color} />}</svg>{FINGER[w].name}</li>)}</ul>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${v.title}. The numbers are in the table below.`}>
            {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><line className="grid" x1={L} x2={W - R} y1={y(p)} y2={y(p)} /><text x={L - 8} y={y(p) + 5} textAnchor="end">{100 * p}%</text></g>)}
            {t.map((r, i) => <text key={i} x={x(i)} y={H - B + 22} textAnchor="middle">{name(r)}</text>)}
            {at !== null && t[at] && <line className="hair" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
            {(['expert', 'novice'] as const).map((w) => (
              <g key={w}>
                <polyline points={t.map((r, i) => `${x(i)},${y(r[w])}`).join(' ')} fill="none" stroke={FINGER[w].color} strokeWidth="2" />
                {t.map((r, i) => (w === 'expert' ? <circle key={i} cx={x(i)} cy={y(r[w])} r="5" fill={FINGER[w].color} stroke="#fff" strokeWidth="2" /> : <rect key={i} x={x(i) - 5} y={y(r[w]) - 5} width="10" height="10" fill={FINGER[w].color} stroke="#fff" strokeWidth="2" />))}
                {!!t.length && apart > 20 && <text className="name" x={x(t.length - 1) + 14} y={y(t[t.length - 1][w]) + 5}>{w === 'expert' ? 'Practised' : 'Beginner'}</text>}
              </g>
            ))}
            {t.map((_, i) => <rect key={i} x={x(i) - (W - L - R) / Math.max(1, v.of - 1) / 2} y={T} width={(W - L - R) / Math.max(1, v.of - 1)} height={H - T} fill="transparent" onPointerEnter={() => setAt(i)} onClick={() => setAt(i)} />)}
          </svg>
          <table><thead><tr><th>{v.name}</th><th>Practised</th><th>Beginner</th></tr></thead><tbody>{t.map((r, i) => <tr key={i}><th><button className="quiet" onClick={() => setAt(i)}>{name(r)}</button></th><td>{Math.round(100 * r.expert)}%</td><td>{Math.round(100 * r.novice)}%</td></tr>)}</tbody></table>
        </div>
        {pick && <figure><Sheet figure={pick.figure}><Relief figure={pick.figure} live /></Sheet><figcaption>{name(pick)}</figcaption></figure>}
      </div>
    </>
  );
}

const STATE: Record<Work['state'], string> = { waiting: 'Waiting', drawing: 'Drawing…', feeling: 'The finger is reading it…', repairing: 'Repairing by touch…', ready: 'Ready for you to check', words: 'Better in words', skip: 'Not needed', failed: 'Could not be drawn' };
const WHY: Record<LessonCard['verdict'], string> = { touch: 'The student needs its shape or layout.', words: 'A short description gives the student everything.', skip: 'It repeats the text or only decorates.' };
function Lesson({ v }: { v: Extract<View, { kind: 'lesson' }> }) {
  const p = v.plan, n = (s: string) => p?.cards.filter((c) => c.verdict === s).length ?? 0;
  if (!p) return <><h1>Reading the lesson</h1><p className="lede">Looking for the visuals it needs, and asking of each one whether a finger needs it.</p></>;
  return (
    <>
      <h1>{p.title}</h1>
      <p className="lede">{p.cards.length ? `${[n('touch') && `${n('touch')} ${n('touch') === 1 ? 'page' : 'pages'} to feel`, n('words') && `${n('words')} better in words`, n('skip') && `${n('skip')} left out`].filter(Boolean).join(', ')}.` : 'This lesson needs no visuals.'}</p>
      <div className="board">{p.cards.map((c, i) => <Card key={c.title} c={c} w={v.work[i]} />)}</div>
    </>
  );
}
function Card({ c, w }: { c: LessonCard; w: Work }) {
  const f = w.id ? figureOf(w.id) : undefined;
  return (
    <article className={w.state}>
      <header><h2>{c.title}</h2><p className="state" aria-live="polite">{STATE[w.state]}</p></header>
      {f && <Best bench={benchOf(f)} />}
      <p>{c.shows}</p>
      <p className="hint">{WHY[c.verdict]}</p>
      {w.before !== undefined && <p><b>{w.after ?? w.before} of {w.of}</b> by touch{w.after !== undefined && w.after !== w.before ? `, up from ${w.before}` : ''}. Beginner {w.beginner} of {w.of}.</p>}
      {w.why && <p className="error">{w.why}</p>}
      {!!c.doubts.length && <div className="doubts"><p>Check this first:</p><ul>{c.doubts.map((d) => <li key={d.text}>{d.text}</li>)}</ul></div>}
      <details open={c.verdict === 'words' || w.state === 'failed'}><summary>In words</summary><p>{c.words}</p><button className="quiet" onClick={() => { void say(c.words, stage.get().tongue); }}>Read aloud</button></details>
      {f && w.state === 'ready' && <a className="primary link" href={`#/workbench/${f.id}`}>Check and sign</a>}
    </article>
  );
}
function Best({ bench }: { bench: Bench }) {
  useStore(bench);
  return <Sheet figure={bench.current}><Relief figure={bench.current} /></Sheet>;
}

function Practice({ v }: { v: Extract<View, { kind: 'practice' }> }) {
  const [text, setText] = useState(''), [hearing, setHearing] = useState(false), q = v.now, last = v.tried[v.tried.length - 1];
  const known = mastery(v.tried, named(v.figure).map((x) => x.name)), score = v.tried.filter((t) => t.verdict === 'right').length;
  const missed = v.tried.slice(-2).filter((t) => t.verdict !== 'right').length === 2 && v.tried.length > 1;
  const send = (t: string) => { setText(''); void answer(t); };
  const mic = async () => { if (hearing) return stopListening(); setHearing(true); const h = await listen(stage.get().tongue, setText); setHearing(false); if (h) send(h); };
  return (
    <>
      <h1>Practice: {v.figure.title}</h1>
      <div className="practice">
        <div>
          <div className={`sheet ${q?.kind === 'point' ? 'askable' : ''}`} onClick={(e) => q?.kind === 'point' && pointed(partAt(v.figure, pointOn(e)))}><Relief figure={v.figure} />{q?.kind === 'name' && <Spots figure={v.figure} ids={[q.id]} />}</div>
          <p className="hint">{q?.kind === 'point' ? 'Click the part on the sheet, or feel it on your printed page.' : 'Use your printed page, or this one.'}</p>
        </div>
        <div className="round">
          <div aria-live="polite">
            {last && <p className={`mark ${last.verdict === 'right' ? 'yes' : last.verdict === 'partly' ? '' : 'no'}`}>{last.feedback}</p>}
            {q ? <p className="ask">{q.ask}</p> : <p className="ask">Done. {score} of {v.tried.length} answers were right.</p>}
          </div>
          {q && q.kind !== 'point' && (
            <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text.trim()); }}>
              <label className="sr" htmlFor="reply">Your answer</label>
              <input id="reply" autoComplete="off" value={text} disabled={v.busy} onChange={(e) => setText(e.target.value)} placeholder={hearing ? 'Listening…' : 'Your answer'} />
              <div className="actions"><button className="primary" disabled={v.busy || !text.trim()}>{v.busy ? 'Marking…' : 'Answer'}</button>{canListen && <button type="button" className="quiet" aria-pressed={hearing} onClick={mic}>{hearing ? 'Stop listening' : 'Speak'}</button>}<button type="button" className="quiet" disabled={v.busy} onClick={() => send('')}>I don't know</button></div>
            </form>
          )}
          {missed && last && <button className="quiet" onClick={() => { void guide.ask(`I keep getting the ${last.ask.part} wrong in ${v.figure.title}. Explain it another way.`); }}>Ask the guide to explain the {last.ask.part}</button>}
          <h2>What you know</h2>
          <ul className="known">{known.map((k) => <li key={k.part}><span>{k.part}</span><span>{k.asked ? `${k.right} of ${k.asked}` : 'Not asked yet'}</span></li>)}</ul>
          <p className="hint">The next question is always about the part you know least.</p>
        </div>
      </div>
    </>
  );
}
