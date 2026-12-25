import { useEffect, useState } from 'react';
import type { Figure } from '../core/figure';
import { GALLERY } from '../core/gallery';
import repaired from '../data/repaired.json';
import { Blindfold } from './Blindfold';
import { Evidence } from './Evidence';
import { Workbench } from './Workbench';

const FIXED = (repaired as unknown as { figures: Figure[] }).figures;
const PAGES = [['', 'Try it blind'], ['workbench', 'Workbench'], ['evidence', 'Evidence']] as const;
const here = () => location.hash.replace(/^#\/?/, '').split('/');

export function App() {
  const [[page, arg], go] = useState(here);
  useEffect(() => { const f = () => { go(here()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return (
    <>
      <header className="top">
        <a className="logo" href="#/"><svg viewBox="0 0 20 28" aria-hidden><g><circle cx="5" cy="4" r="3.4" /><circle cx="15" cy="4" r="3.4" className="off" /><circle cx="5" cy="14" r="3.4" className="off" /><circle cx="15" cy="14" r="3.4" /><circle cx="5" cy="24" r="3.4" /><circle cx="15" cy="24" r="3.4" /></g></svg>TouchProof</a>
        <nav aria-label="Main">{PAGES.map(([id, name]) => <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}>{name}</a>)}</nav>
      </header>
      {page === 'workbench' ? <Workbench key={arg ?? 'cell'} gallery={GALLERY} start={arg ?? 'cell'} /> : page === 'evidence' ? <Evidence /> : <Start />}
      <footer className="foot"><p>The finger is a computer model set to measured human touch limits. It has not been tested with blind readers yet, and a person approves every graphic.</p></footer>
    </>
  );
}

function Start() {
  const [version, setVersion] = useState<'first' | 'repaired'>('first');
  const [tries, setTries] = useState(0);
  const fixed = FIXED.find((f) => f.id === 'cell');
  const figure = version === 'repaired' && fixed ? fixed : GALLERY[0];
  return (
    <main className="start">
      <section className="pitch">
        <h1>Can you read this diagram with one finger?</h1>
        <p>A student who is blind has to. Software can turn a picture into raised lines in seconds. Whether a finger can read the result is a different question.</p>
        <p>TouchProof checks first. An AI that can only touch sits an exam on every diagram, and what it cannot find gets repaired before anything is printed.</p>
        {fixed && (
          <div className="toggle big" role="group" aria-label="Which page is under your finger">
            <button aria-pressed={version === 'first'} onClick={() => setVersion('first')}>Straight conversion</button>
            <button aria-pressed={version === 'repaired'} onClick={() => setVersion('repaired')}>After TouchProof</button>
          </div>
        )}
        <a className="primary link" href="#/workbench/cell">{tries ? 'See what the AI felt' : 'Watch the AI try it'}</a>
      </section>
      <Blindfold figure={figure} onAnswer={() => setTries((n) => n + 1)} />
    </main>
  );
}
