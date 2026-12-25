import { useEffect, useState } from 'react';
import { GuidePanel } from '../agent/GuidePanel';
import { StagePage } from '../agent/StagePage';
import { guide } from '../agent/guide';
import { useStore } from './bench';
import { Cell, Edge, Paving } from './Dots';
import { Evidence } from './Evidence';
import { change, pick } from './move';
import { Start } from './Start';
import { Workbench } from './Workbench';

const PAGES = [['', 'Try it blind'], ['workbench', 'Workbench'], ['guide', 'Guide\'s page'], ['evidence', 'Evidence']] as const;
const here = () => location.hash.replace(/^#\/?/, '').split('/');

export function App() {
  const [[page, arg], go] = useState(here), { open } = useStore(guide);
  const [shown, setShown] = useState(open);
  useEffect(() => { void guide.wake(); }, []);
  useEffect(() => {
    let now = here();
    const f = () => {
      const next = here(), was = now;
      now = next;
      if (next[0] !== was[0]) change('page', () => { go(next); window.scrollTo(0, 0); });
      else if (next[0] === 'workbench' && next[1] !== was[1]) pick(next[1] ?? 'cell', () => go(next));
      else go(next);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { if (open !== shown) change('panel', () => setShown(open)); }, [open, shown]);
  return (
    <div className={shown ? 'app guided' : 'app'}>
      <div className="room">
        <header className={page ? 'top' : 'top sunny'}>
          <a className="logo" href="#/"><Cell ch="t" />TouchProof</a>
          <nav aria-label="Main">
            {PAGES.map(([id, name]) => <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}>{name}{page === id && <i className="here" />}</a>)}
            <button className="primary" aria-expanded={open} onClick={() => guide.toggle()}><Cell ch="a" />{open ? 'Close the guide' : 'Ask the guide'}</button>
          </nav>
        </header>
        {page === 'workbench' ? <Workbench start={arg ?? 'cell'} /> : page === 'guide' ? <StagePage /> : page === 'evidence' ? <Evidence /> : <Start />}
        {page && <Edge to="var(--yellow)" />}
        <footer className="foot"><Paving /><p>The finger is a computer model set to measured human touch limits. It has not been tested with blind readers yet, and a person approves every graphic.</p></footer>
      </div>
      {shown && <GuidePanel />}
    </div>
  );
}
