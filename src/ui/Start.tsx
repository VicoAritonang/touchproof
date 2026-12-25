import { useEffect, useMemo, useRef, useState } from 'react';
import type { Figure } from '../core/figure';
import { GALLERY } from '../core/gallery';
import film from '../data/film.json';
import repaired from '../data/repaired.json';
import { STARTERS, guide } from '../agent/guide';
import { start } from '../agent/tools';
import { Blindfold } from './Blindfold';
import { Cell, Edge, Rise } from './Dots';
import { Poly, feltFace, printFace, reliefFace } from './Poly';
import { NIGHT } from './triangles';
import { right } from './report';
import { useSitting } from './useFelt';

const CELL = GALLERY[0], FIXED = (repaired as unknown as { figures: Figure[] }).figures.find((f) => f.id === 'cell') ?? CELL;

export function Start() {
  const [version, setVersion] = useState<'first' | 'repaired'>('first');
  const [tries, setTries] = useState(0);
  useEffect(() => { start.set = setVersion; return () => { start.set = undefined; }; }, []);
  return (
    <main className="home">
      <section className="hero">
        <div className="pitch">
          <Rise text="Can you read this diagram with one finger?" />
          <p>A student who is blind has to. Software can turn a picture into raised lines in seconds. Whether a finger can read the result is a different question.</p>
          <p>TouchProof checks first. An AI that can only touch sits an exam on every diagram, and what it cannot find gets repaired before anything is printed.</p>
          <div className="toggle" role="group" aria-label="Which page is under your finger">
            <button aria-pressed={version === 'first'} onClick={() => setVersion('first')}>Straight conversion</button>
            <button aria-pressed={version === 'repaired'} onClick={() => setVersion('repaired')}>After TouchProof</button>
          </div>
          <div className="first">
            <a className="primary" href="#/workbench/cell"><Cell ch="w" />{tries ? 'See what the AI felt' : 'Watch the AI try it'}</a>
            <button className="quiet" onClick={() => document.getElementById('film')?.scrollIntoView({ block: 'center' })}>Watch the film</button>
          </div>
        </div>
        <Blindfold figure={version === 'repaired' ? FIXED : CELL} onAnswer={() => setTries((n) => n + 1)} />
      </section>
      <div style={{ background: 'var(--yellow)' }}><Edge to="var(--night)" /></div>
      <Film />
      <div style={{ background: 'var(--night)' }}><Edge to="var(--ground)" /></div>
      <Story />
      <Edge to="var(--night)" />
      <section className="asks">
        <div><h2>Ask, and it works on the page</h2><p>The guide opens figures, follows the finger, draws new pages, runs experiments and quizzes students. Whatever it says about touch, the finger has felt first.</p></div>
        <ul>{STARTERS.map((q) => <li key={q.ask}><button onClick={() => { void guide.ask(q.ask); }}><Cell ch={q.short} /><span>{q.short}</span></button></li>)}</ul>
      </section>
      <div style={{ background: 'var(--night)' }}><Edge to="var(--yellow)" /></div>
    </main>
  );
}

/** The film. Nothing is asked of YouTube until somebody presses play. */
function Film() {
  const [on, play] = useState(false);
  return (
    <section className="film" id="film">
      <div className="about">
        <h2>In this town, the pictures take the exam</h2>
        <p>The whole project as a film, in three minutes. Pressing play loads YouTube.</p>
        <details><summary>Read it instead</summary><div className="script">{film.map(([who, text]) => <p key={text}>{who && <b>{who}: </b>}{text}</p>)}</div></details>
      </div>
      <div className="reel">
        {on
          ? <iframe ref={(el) => el?.focus()} title="The TouchProof film" src="https://www.youtube-nocookie.com/embed/PFkQgi2gqns?autoplay=1&rel=0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : <button aria-label="Play the film, 3 minutes 20 seconds" onClick={() => play(true)}><img src="/film.jpg" alt="" width={1600} height={900} decoding="async" /><svg viewBox="0 0 100 100" aria-hidden><path d="M22 8L92 50L22 92z" /></svg><span aria-hidden>3:20</span></button>}
      </div>
    </section>
  );
}

/** One sheet, five states. The page scrolls, the sheet stays and turns into the next state. */
function Story() {
  const [at, setAt] = useState(-1), box = useRef<HTMLElement>(null);
  const before = useSitting(CELL), after = useSitting(FIXED), [fonts, setFonts] = useState(false);
  useEffect(() => { document.fonts?.load('500 12px "Atkinson Hyperlegible Next Variable"').then(() => setFonts(true)); }, []);
  useEffect(() => {
    const steps = [...box.current!.querySelectorAll('.step')];
    const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setAt(steps.indexOf(e.target)); }, { rootMargin: matchMedia('(max-width: 50rem)').matches ? '-72% 0px -24% 0px' : '-48% 0px -48% 0px' });
    steps.forEach((s) => see.observe(s));
    return () => see.disconnect();
  }, []);
  // First the raised page comes back, then the repair turns over only what it changed.
  const [mended, setMended] = useState(false);
  useEffect(() => { if (at < 3) return setMended(false); const t = setTimeout(() => setMended(true), at === 3 ? 1500 : 0); return () => clearTimeout(t); }, [at]);
  const fixed = reliefFace(mended ? FIXED : CELL);
  const print = useMemo(() => printFace(CELL), [fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const felt = before ? feltFace(before.felt) : reliefFace(CELL);
  const face = at < 0 ? NIGHT : [print, reliefFace(CELL), felt, fixed, fixed][at];
  const tilt = ([[0, 0], [-0.72, 0.24], [0, 0], [-0.34, -0.14], [0, 0]] as const)[Math.max(0, at)];
  const n = CELL.questions.length;
  return (
    <section className="story" ref={box}>
      <div className="steps">
        <Step on={at === 0} h="The picture in the textbook">Colour, thin lines and small type. A finger gets none of it.</Step>
        <Step on={at === 1} h="The same picture, raised">The conversion takes seconds. It keeps every outline, and it looks finished.</Step>
        <Step on={at === 2} h="What one finger gets from it" big={before ? `${right(before.marks)} of ${n}` : '…'}>The AI has no eyes. It slides a simulated fingertip across the page, with the limits measured in blind braille readers, and sits an exam. Red is where it feels braille, blue is a thin line.</Step>
        <Step on={at === 3} h="Repaired by touch" big={after ? `${right(after.marks)} of ${n}` : '…'}>Each round feels up to ten changes and keeps the one that answers more questions. Only the pieces it changed turn over.</Step>
        <Step on={at === 4} h="Then a person signs">The finger cannot tell whether the science is right. A teacher checks the page and signs it. Only then can it be printed.<a className="primary" href="#/workbench/volcano"><Cell ch="r" />Repair one yourself</a></Step>
      </div>
      <div className="held"><Poly face={face} from={at === 3 ? [100, 100] : [0, 200]} ms={at < 0 ? 700 : 1100} tilt={[...tilt]} label={['The cell as printed', 'The cell as raised lines', 'What the finger felt', 'The repaired cell', 'The repaired cell'][Math.max(0, at)]} /></div>
    </section>
  );
}
function Step({ on, h, big, children }: { on: boolean; h: string; big?: string; children: React.ReactNode }) {
  return <div className={`step ${on ? 'on' : ''}`}><h2>{h}</h2>{big && <p className="big">{big}</p>}<div>{children}</div></div>;
}
