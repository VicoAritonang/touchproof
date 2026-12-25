import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { Mark } from '../core/exam';
import { GALLERY } from '../core/gallery';
import type { Pt } from '../core/geom';
import { ROUNDS, TRIES, benchOf, exam, putOnShelf, shelf, useStore, type Sat } from './bench';
import { Cell } from './Dots';
import { Felt, Printed, Relief, Sheet, Spots } from './Sheets';
import { guide } from '../agent/guide';
import { toBrf, toPins, toStl, toSvg } from '../core/exports';
import { keyOf, type Figure } from '../core/figure';
import { randomFigure } from '../core/generate';
import { lint } from '../core/lint';
import type { Round } from '../core/repair';
import { FELT } from './render';
import { OwnChart, OwnPicture } from './OwnFigure';
import { tidy } from './words';
import { reportHtml, right, save } from './report';

const Relief3D = lazy(() => import('./Relief3D'));

export function Workbench({ start }: { start: string }) {
  const { own } = useStore(shelf);
  const figure = GALLERY.find((f) => f.id === start) ?? own.find((f) => f.id === start) ?? GALLERY[0];
  const [seed, setSeed] = useState(1);
  const add = (f: Figure) => { putOnShelf(f, { madeBy: 'person' }); location.hash = `#/workbench/${f.id}`; };
  const random = () => { const family = (['diagram', 'chart', 'network'] as const)[seed % 3]; add(randomFigure(family, 90000 + seed)); setSeed(seed + 1); };
  const tile = (id: string, title: string, f?: Figure) => { const on = start === id || (figure.id === id && start !== 'data' && start !== 'picture'); return <a key={id} className={on ? 'tile on' : 'tile'} aria-current={on ? 'true' : undefined} href={`#/workbench/${id}`}><span className="thumb make" aria-hidden>{f ? <Printed figure={f} /> : <Cell ch={title[5]} />}</span>{title}</a>; };

  return (
    <main className="bench">
      <nav className="shelf" aria-label="Choose a figure">
        {[...GALLERY, ...own].map((f) => tile(f.id, f.title, f))}
        {tile('data', 'Your data')}{tile('picture', 'Your picture')}
        <button className="tile" onClick={random}><span className="thumb make" aria-hidden><Cell ch="s" /></span>Surprise me</button>
      </nav>
      {start === 'data' ? <OwnChart onMake={add} /> : start === 'picture' ? <OwnPicture onMake={add} /> : <Table key={figure.id} figure={figure} />}
    </main>
  );
}

function Table({ figure }: { figure: Figure }) {
  const bench = benchOf(figure), { rounds, busy, shown, first, last, during, qi, turn, who, solid, spot } = useStore(bench);
  const about = useStore(shelf).about[figure.id];
  const sheets = useRef<HTMLElement>(null);
  useEffect(() => { bench.read(); }, [bench]);
  // The finger moves on the sheets above the questions, so bring them back into view.
  useEffect(() => { if (qi !== null || spot.length) sheets.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [qi, turn, spot]);

  const current = bench.current, sat = bench.sat;
  const marks = sat?.[who].marks, felt = busy ? during : sat?.[who];
  const rulesBefore = useMemo(() => lint(figure).length, [figure]), rulesNow = useMemo(() => lint(current).length, [current]);
  const trouble = busy ? rounds[rounds.length - 1]?.troubles : undefined;
  // The sheet turns over from the place that was in trouble.
  const from = useRef<Pt>([100, 100]);
  if (trouble?.[0]) from.current = trouble[0].at;

  return (
    <>
      <header className="title">
        <h1>{figure.title}</h1>
        <div className="verdict" aria-live="polite">
          {busy ? <Busy rounds={rounds} /> : !sat ? <p>The finger is reading the page…</p> : (
            <p><b>{right(sat[who].marks)} of {sat[who].marks.length}</b> questions answered by touch{shown === 'last' && first ? <>, up from <b>{right(first[who].marks)}</b></> : null}</p>
          )}
        </div>
        <div className="actions">
          {last && <div className="toggle" role="group" aria-label="Version"><button aria-pressed={shown === 'first'} onClick={() => bench.show('first')}>First version</button><button aria-pressed={shown === 'last'} onClick={() => bench.show('last')}>Repaired</button></div>}
          <button className="primary" disabled={busy || !first} onClick={() => { bench.repair(); }}><Cell ch="r" />{busy ? 'Repairing…' : last ? 'Repair again' : 'Repair by touch'}</button>
        </div>
      </header>

      <section className="sheets" ref={sheets}>
        <figure><Sheet figure={figure}><Printed figure={figure} /><Spots figure={figure} ids={spot} /></Sheet><figcaption>In print</figcaption></figure>
        <figure>
          {solid && !busy && qi === null ? <div className="sheet"><Suspense fallback={null}><Relief3D figure={current} /></Suspense></div> : <Sheet figure={current}><Relief figure={current} live from={from.current} />{marks && qi !== null && <Path mark={marks[qi]} key={`${turn}-${shown}-${who}`} />}<Spots figure={current} ids={spot} />{trouble?.slice(0, 6).map((t, i) => <span key={i} className="ping" style={{ left: `${t.at[0] / 2}%`, top: `${t.at[1] / 2}%` }} />)}</Sheet>}
          <figcaption>On raised paper <button className="quiet" aria-pressed={solid} onClick={() => bench.set({ solid: !solid, qi: null })}>{solid ? 'Show flat' : 'Pick it up'}</button></figcaption>
        </figure>
        <figure>
          <Sheet figure={current}><Felt sitting={felt ?? undefined} from={from.current} />{felt?.felt.labels.map((l, i) => <span key={i} className="read" style={{ left: `${l.box.x0 / 2}%`, top: `${l.box.y1 / 2}%` }}>{l.text}</span>)}<Spots figure={current} ids={spot} /></Sheet>
          <figcaption>What the finger felt</figcaption>
        </figure>
      </section>
      <ul className="legend" aria-label="Colours in the felt map">
        {([['strong', 'outline'], ['thin', 'thin line'], ['braille', 'braille'], ['dots', 'dot texture'], ['stripes', 'striped texture'], ['diagonal', 'slanted texture']] as const).map(([k, t]) => <li key={k}><i style={{ background: `rgb(${FELT[k]})` }} />{t}</li>)}
      </ul>

      <section className="lower">
        <div className="exam">
          <div className="bar"><h2>The exam</h2>
            <div className="toggle" role="group" aria-label="Finger"><button aria-pressed={who === 'expert'} onClick={() => bench.set({ who: 'expert' })}>Practised finger</button><button aria-pressed={who === 'novice'} onClick={() => bench.set({ who: 'novice' })}>Beginner</button></div>
          </div>
          <p className="hint">Choose a question to watch the finger look for the answer.</p>
          <ol>{figure.questions.map((q, i) => {
            const m = marks?.[i];
            return <li key={q.id}><button className={qi === i ? 'on' : ''} disabled={!m} onClick={() => bench.watch(qi === i ? null : i)}>
              <span className={`mark ${m ? (m.right ? 'yes' : 'no') : ''}`}>{m ? (m.right ? 'Right' : 'Wrong') : '…'}</span><span>{q.text}</span>{m && !m.right && <em>{saidText(m)}</em>}</button>{m && !m.right && <button className="quiet why" onClick={() => { bench.watch(i); guide.ask(`Why does the ${who === 'expert' ? 'practised finger' : 'beginner'} get this wrong: ${q.text}`); }}>Ask why</button>}</li>;
          })}</ol>
        </div>
        <div className="changes">
          <h2>What was changed</h2>
          {rounds.length < 2 ? <p className="hint">Nothing yet. When you start a repair, each round feels up to {TRIES} possible fixes, with a practised finger and a beginner's, and keeps the one that answers more questions.</p> : (
            <ol>{rounds.slice(1).map((r) => <li key={r.round} className={r.kept ? '' : 'idle'}><span>{tidy(r.what)}</span><small>{r.tried} fixes felt</small></li>)}</ol>
          )}
          <p className="hint">Spacing rules broken (BANA): {rulesBefore} at first{current !== figure && <>, {rulesNow} now</>}.</p>
        </div>
        {first && <Handover doubts={about?.doubts} first={figure} last={current} before={first} after={shown === 'last' && last ? last : first} rounds={rounds} />}
      </section>
    </>
  );
}

const saidText = (m: Mark) => (!m.answer.ok ? m.said : m.question.kind === 'point' ? `Finger ended on ${m.said === 'empty paper' ? 'empty paper' : `the ${m.said}`}` : `Said ${m.said || 'nothing'}, the answer is ${m.expected}`);

function Busy({ rounds }: { rounds: Round[] }) {
  const r = rounds[rounds.length - 1];
  return <p>Round {Math.min(ROUNDS, (r?.round ?? 0) + 1)} of {ROUNDS} at most. {r && r.round > 0 ? tidy(r.what) : 'Feeling the first version'}…</p>;
}

/** Plays back where the finger went. */
function Path({ mark }: { mark: Mark }) {
  const line = useRef<SVGPolylineElement>(null), tip = useRef<SVGCircleElement>(null);
  const pts = mark.answer.path;
  useEffect(() => {
    const p = line.current, t = tip.current;
    if (!p || !t || pts.length < 2) return;
    const total = p.getTotalLength(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = Math.min(4200, 700 + total * 14);
    let raf = 0, t0 = 0;
    const put = (k: number) => { const q = p.getPointAtLength(total * k); t.setAttribute('cx', String(q.x)); t.setAttribute('cy', String(q.y)); p.style.strokeDashoffset = String(total * (1 - k)); };
    p.style.strokeDasharray = String(total);
    if (still) { put(1); return; }
    const step = (now: number) => { t0 ||= now; const k = Math.min(1, (now - t0) / ms); put(k); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [pts]);
  const at = mark.answer.trouble && !mark.right ? mark.answer.trouble.at : null;
  return (
    <svg className="path" viewBox="0 0 200 200" aria-hidden>
      {pts.length > 1 && <polyline ref={line} points={pts.map((p) => p.join()).join(' ')} />}
      {pts.length > 0 && <circle ref={tip} cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={5} />}
      {at && <path className="cross" d={`M${at[0] - 5} ${at[1] - 5}l10 10m0 -10l-10 10`} />}
    </svg>
  );
}

function Handover({ doubts, first, last, before, after, rounds }: { doubts?: { text: string }[]; first: Figure; last: Figure; before: Sat; after: Sat; rounds: Round[] }) {
  const [name, setName] = useState('');
  const [ok, setOk] = useState(false);
  const [pins, setPins] = useState<[number, number]>([96, 40]);
  const c = useRef<HTMLCanvasElement>(null);
  const file = last.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  useEffect(() => { setOk(false); }, [last]);
  useEffect(() => {
    const el = c.current;
    if (!el) return;
    const [w, h] = pins, p = toPins(last, w, h), s = 6;
    el.width = w * s; el.height = h * s;
    const x = el.getContext('2d')!;
    x.fillStyle = '#111312'; x.fillRect(0, 0, el.width, el.height);
    for (let i = 0; i < p.length; i++) { x.beginPath(); x.arc((i % w + 0.5) * s, (((i / w) | 0) + 0.5) * s, p[i] ? 2.3 : 0.8, 0, 7); x.fillStyle = p[i] ? '#ffc800' : '#4a4e4b'; x.fill(); }
  }, [last, pins]);
  const wrong = after.expert.marks.length - right(after.expert.marks);
  return (
    <div className="handover" id="sign-off">
      <h2>Hand over</h2>
      <p>{wrong ? `${wrong} ${wrong === 1 ? 'question still fails' : 'questions still fail'} by touch. Repair the graphic, or tell the student in words.` : 'Every question can be answered by touch.'} The finger cannot tell whether the science is right. You can.</p>
      {!!doubts?.length && <div className="doubts"><p>Check these first. The AI that drew this figure is not sure they are right:</p><ul>{doubts.map((d) => <li key={d.text}>{d.text}</li>)}</ul></div>}
      <label>Your name <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
      <label className="check"><input type="checkbox" checked={ok} disabled={!name.trim()} onChange={(e) => setOk(e.target.checked)} /> I checked this graphic against the lesson{wrong > 0 && `, and I will explain the ${wrong === 1 ? 'failed question' : `${wrong} failed questions`} in words`}</label>
      <div className="files">
        <button disabled={!ok} onClick={() => save(`${file}.svg`, toSvg(last), 'image/svg+xml')}>Swell paper (SVG)</button>
        <button disabled={!ok} onClick={() => save(`${file}.stl`, toStl(last), 'model/stl')}>3D print (STL)</button>
        <button disabled={!ok} onClick={() => save(`${file}-key.brf`, toBrf(last), 'text/plain')}>Braille key (BRF)</button>
        <button onClick={() => save(`${file}-touch-report.html`, reportHtml(first, last, exam(before), exam(after), rounds, ok ? name.trim() : ''), 'text/html')}>Touch report</button>
      </div>
      {last.removed.length > 0 && <p className="hint">Left out to make room: {[...new Set(last.removed)].join(', ')}.</p>}
      <details><summary>Preview on a pin display</summary>
        <div className="toggle" role="group" aria-label="Pin display size"><button aria-pressed={pins[0] === 96} onClick={() => setPins([96, 40])}>96 × 40 pins</button><button aria-pressed={pins[0] === 60} onClick={() => setPins([60, 40])}>60 × 40 pins</button></div>
        <canvas ref={c} role="img" aria-label="Which pins would be raised" />
        <p className="hint">Whole page at once. Braille does not survive at this scale, so labels need zooming.</p>
      </details>
      <details><summary>Braille key</summary><dl>{keyOf(last).map((k) => <div key={k.code}><dt>{k.code}</dt><dd>{k.name}</dd></div>)}</dl></details>
    </div>
  );
}
