import { useEffect, useRef, useState } from 'react';
import { useStore } from '../ui/bench';
import { Cell } from '../ui/Dots';
import { STARTERS, guide, type Entry } from './guide';
import { canListen, canSpeak, hush, listen, stopListening } from './speech';
import { stage } from './stage';

const FIELD: Record<string, string> = {
  job: 'What it is about', figure: 'Figure', go_to: 'Page', version: 'Version', finger: 'Finger', view: 'View', only_open: 'Only opens something', language: 'Language', unsafe: 'Harmful', steering: 'Tries to change the rules',
  unsupported: 'States something it did not measure', overclaims: 'Promises too much', answers: 'Answers the question',
};
const PURPOSE: Record<string, string> = { understand: 'Understood your message', check: 'Checked the reply against the page' };

/** The conversation beside the page. The words are here, the work happens on the page. */
export function GuidePanel() {
  const s = useStore(guide), { aloud, tongue } = useStore(stage);
  const [text, setText] = useState(''), [hearing, setHearing] = useState(false);
  const log = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const last = s.entries[s.entries.length - 1];
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [s.entries, s.ask, s.problem]);
  useEffect(() => { if (matchMedia('(min-width: 62rem)').matches) box.current?.focus({ preventScroll: true }); }, []);
  const send = (t: string) => { setText(''); void guide.ask(t); };
  const mic = async () => {
    if (hearing) return stopListening();
    setHearing(true);
    const heard = await listen(tongue, setText);
    setHearing(false);
    if (heard) send(heard);
  };
  return (
    <aside className="guide" aria-label="Guide">
      <header>
        <h2>Guide</h2>
        {canSpeak && <button className="quiet" aria-pressed={aloud} onClick={() => { if (aloud) hush(); stage.set({ aloud: !aloud }); }}>{aloud ? 'Reading aloud' : 'Read aloud'}</button>}
        <button className="quiet" onClick={() => guide.toggle(false)}>Close</button>
      </header>
      <div className="log" ref={log} tabIndex={0} role="group" aria-label="Conversation">
        {!s.entries.length && <p className="intro">Ask about a figure, or describe one you need. The guide works on the page in front of you: it opens figures, tests them by touch, draws new ones and shows you around.</p>}
        {s.entries.map((e) => (e.from === 'person' ? <p key={e.key} className="me">{e.text}</p> : <Reply key={e.key} e={e} live={s.busy && e.key === last?.key} />))}
        {s.ask && !s.busy && <div className="choices" role="group" aria-label={s.ask.question}>{s.ask.answers.map((a) => <button key={a} onClick={() => send(a)}>{a}</button>)}</div>}
        {s.problem && <p className="problem" role="alert">{s.problem}</p>}
        {(!s.entries.length || (!s.on && !s.busy)) && <ul className="starters">{STARTERS.map((q) => <li key={q.ask}><button disabled={s.busy} onClick={() => send(q.ask)}><Cell ch={q.short} />{q.short}</button></li>)}</ul>}
      </div>
      <p className="sr" role="status">{!s.busy && last?.from === 'guide' ? last.text : s.busy ? 'The guide is working.' : ''}</p>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
        {s.pointing && <p className="pointing">You are pointing at <b>{s.pointing}</b> <button type="button" className="quiet" onClick={() => guide.set({ pointing: null })}>Clear</button></p>}
        <label className="sr" htmlFor="say">Message to the guide</label>
        <textarea id="say" ref={box} rows={2} maxLength={6000} value={text} placeholder={hearing ? 'Listening…' : 'Ask, or paste a lesson'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
        <div className="row">
          {canListen ? <button type="button" className="quiet" aria-pressed={hearing} onClick={mic}>{hearing ? 'Stop listening' : 'Speak'}</button> : <span />}
          {s.busy ? <button type="button" className="primary" onClick={() => guide.stop()}>Stop</button> : <button className="primary" disabled={!text.trim()}>Send</button>}
        </div>
        <Small on={s.on} left={s.left} />
      </form>
    </aside>
  );
}

function Small({ on, left }: { on: boolean; left: number }) {
  const [sure, setSure] = useState(false);
  if (!on) return <p className="small">The guide is not connected now. The questions above play real conversations we recorded, and the page does the work live.</p>;
  return (
    <p className="small">Messages go to OpenAI and are kept for this browser. Don't enter names or health details of students. {left < 0.25 && `${Math.round(100 * left)}% of the shared budget is left. `}
      {sure ? <>Delete it all? <button type="button" className="quiet" onClick={() => { setSure(false); void guide.forget(); }}>Yes, delete</button> <button type="button" className="quiet" onClick={() => setSure(false)}>No</button></> : <button type="button" className="quiet" onClick={() => setSure(true)}>Delete my data</button>}
    </p>
  );
}

function Reply({ e, live }: { e: Extract<Entry, { from: 'guide' }>; live: boolean }) {
  const fast = e.steps.reduce((t, s) => t + s.ms, 0);
  return (
    <div className="reply" aria-busy={live}>
      {!!e.acts.length && <ol className="acts">{e.acts.map((a) => <li key={a.key} className={a.state}>{a.label}{a.state === 'doing' ? '…' : ''}{a.by === 'reflex' && <small>fast model</small>}</li>)}</ol>}
      {e.text ? e.text.replace(/\*\*|^#+ /gm, '').split('\n').filter(Boolean).map((p, i) => <p key={i}>{p}</p>) : live && !e.acts.some((a) => a.state === 'doing') && <p className="thinking">Thinking…</p>}
      {!!e.steps.length && !live && (
        <details>
          <summary>{e.recorded ? 'Recorded answer. ' : ''}{e.checked === 'rewritten' ? 'Corrected before you saw the end' : 'How this was answered'}</summary>
          {e.steps.map((s, i) => (
            <div key={i}>
              <p>{PURPOSE[s.purpose] ?? s.purpose} in {s.ms} ms</p>
              <table><tbody>{s.answers.filter((a) => !['none', 'keep'].includes(a.value)).map((a) => <tr key={a.name}><th>{FIELD[a.name] ?? a.name}</th><td>{a.value}</td><td>{Math.round(100 * a.p)}%</td></tr>)}</tbody></table>
            </div>
          ))}
          <p>{fast} ms of fast decisions, {e.usd < 0.0005 ? 'under $0.001' : `$${e.usd.toFixed(4)}`} in all.</p>
        </details>
      )}
    </div>
  );
}
