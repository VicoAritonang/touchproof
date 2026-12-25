import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLASSES, K } from '../core/drawing';
import { mark, codeFor } from '../core/exam';
import { FINGERS, blur, pressure } from '../core/finger';
import { compile, type Figure } from '../core/figure';
import { heightMap } from '../core/drawing';
import { pointBoxGap, type Pt } from '../core/geom';
import { NIGHT, Poly, reliefFace } from './Poly';
import type { PolySheet } from './triangles';
import { TouchSound } from './sound';
import { useSitting } from './useFelt';
import { useCoach } from '../agent/coach';
import { stage } from '../agent/stage';
import { guide } from '../agent/guide';
import { useStore } from './bench';

const PAD = 6.5; // fingertip contact radius on screen, mm

/**
 * A page you cannot see. The pointer is your finger: you feel only what is under it, as sound and as a
 * small smudge of pressure. It uses the same skin model as the reader, so you get what the reader gets.
 */
export function Blindfold({ figure, onAnswer }: { figure: Figure; onAnswer?: (right: boolean) => void }) {
  const questions = useMemo(() => figure.questions.filter((q) => q.kind === 'point'), [figure]);
  const [qi, setQi] = useState(2);
  const q = questions[Math.min(qi, questions.length - 1)];
  const [done, setDone] = useState<{ right: boolean; said: string; at: Pt } | null>(null);
  const [sound, setSound] = useState(false);
  const [heard, setHeard] = useState('');
  const pad = useRef<HTMLCanvasElement>(null), sheet = useRef<PolySheet>(null);
  const audio = useRef<TouchSound>(null);
  const finger = useRef<Pt>([100, 100]);
  const sitting = useSitting(figure);
  const skin = useMemo(() => blur(heightMap(compile(figure)), FINGERS.expert.sigma), [figure]);

  useEffect(() => { setDone(null); setQi(2); }, [figure]);
  useEffect(() => { audio.current = new TouchSound(); return () => audio.current?.stop(); }, []);

  const feel = useCallback((p: Pt) => {
    finger.current = p;
    sheet.current?.touch(p);
    const c = pad.current;
    if (c) {
      const n = 34, g = c.getContext('2d')!, img = g.createImageData(n, n);
      c.width = c.height = n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dx = ((i + 0.5) / n - 0.5) * 2 * PAD, dy = ((j + 0.5) / n - 0.5) * 2 * PAD, r = Math.hypot(dx, dy) / PAD;
        const v = Math.max(0, pressure(skin, p[0] + dx, p[1] + dy) + (Math.random() - 0.5) * 0.16), k = (j * n + i) * 4;
        img.data[k] = 255; img.data[k + 1] = 200; img.data[k + 2] = 0;
        img.data[k + 3] = r > 1 ? 0 : 255 * Math.min(1, 0.07 + v * 1.25) * (1 - r ** 4);
      }
      g.putImageData(img, 0, 0);
      c.style.left = `${p[0] / 2}%`; c.style.top = `${p[1] / 2}%`;
    }
    const f = sitting?.felt;
    if (!f) return;
    const i = Math.min(f.h - 1, Math.max(0, Math.floor(p[1] / f.mm))) * f.w + Math.min(f.w - 1, Math.max(0, Math.floor(p[0] / f.mm)));
    let k = 0;
    for (let c2 = 1; c2 < K; c2++) if (f.probs[i * K + c2] > f.probs[i * K + k]) k = c2;
    audio.current?.feel(CLASSES[k], pressure(skin, p[0], p[1]));
    const label = f.labels.find((l) => pointBoxGap(p, l.box) < 1.5);
    const text = label ? [...label.text].join(' ') : '';
    setHeard(text);
    audio.current?.say(text);
  }, [skin, sitting]);

  useEffect(() => { feel(finger.current); }, [feel]);
  const target = q && 'target' in q ? q.target : '';
  const { coach } = useStore(stage), { on } = useStore(guide);
  const hint = useCoach(coach && !done, figure, target, finger, heard, () => setQi(0));

  const at = (e: React.PointerEvent): Pt => { const b = e.currentTarget.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 200, ((e.clientY - b.top) / b.height) * 200]; };
  const submit = (p: Pt) => {
    if (done || !q) return;
    const m = mark(figure, q, { ok: true, point: p, path: [p] });
    setDone({ right: m.right, said: m.said, at: p });
    audio.current?.feel('blank', 0);
    onAnswer?.(m.right);
  };
  const key = (e: React.KeyboardEvent) => {
    const s = e.shiftKey ? 5 : 1.2, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (d) { e.preventDefault(); if (!done) feel([Math.max(0, Math.min(200, finger.current[0] + d[0])), Math.max(0, Math.min(200, finger.current[1] + d[1]))]); }
    if (e.key === 'Enter') { e.preventDefault(); submit(finger.current); }
  };
  const toggle = async () => { if (sound) audio.current?.stop(); else await audio.current?.start(); setSound(!sound); };
  if (!q) return null;
  const code = codeFor(figure, q)!;

  return (
    <div className="blindfold">
      <div className="task">
        <p className="ask">Find the label <kbd>{code}</kbd> and follow its line to the <strong>{figure.family === 'diagram' ? figure.parts.find((p) => 'target' in q && p.id === q.target)!.name : ''}</strong>.</p>
        <div className="actions">
          {(on || coach) && <button className="quiet" onClick={() => stage.set({ coach: !coach })} aria-pressed={coach}>{coach ? 'Coach is on' : 'Coach me'}</button>}
          <button className="quiet" onClick={toggle} aria-pressed={sound}>{sound ? 'Sound is on' : 'Turn sound on'}</button>
        </div>
      </div>
      <div className={`page ${done ? 'open' : ''}`} role="application" tabIndex={0} onKeyDown={key}
        aria-label={`Hidden tactile page. Move with the arrow keys, hold Shift to move faster, press Enter to answer. Task: find the label ${code}, then follow its line.`}
        onPointerMove={(e) => { if (done) sheet.current?.touch(at(e)); else feel(at(e)); }} onPointerLeave={() => sheet.current?.touch(null)} onPointerDown={(e) => { feel(at(e)); if (e.pointerType === 'mouse') submit(at(e)); }}>
        <Poly face={done ? reliefFace(figure) : NIGHT} from={done?.at ?? [100, 100]} ms={1150} engine={sheet} lamp={false} enter />
        <canvas ref={pad} className="fingertip" aria-hidden width={34} height={34} />
        {done && <span className={`pin ${done.right ? 'yes' : 'no'}`} style={{ left: `${done.at[0] / 2}%`, top: `${done.at[1] / 2}%` }} />}
        {!sitting && <span className="wait">Warming up the finger…</span>}
      </div>
      <div className="answer" aria-live="polite">
        {done ? (
          <>
            <p><strong>{done.right ? 'Right.' : 'Not there.'}</strong> Your finger was on {done.said === 'empty paper' ? 'empty paper' : `the ${done.said}`}.</p>
            <button className="quiet" onClick={() => { setDone(null); setQi((qi + 1) % questions.length); }}>Try another part</button>
          </>
        ) : (
          <>
            <p>{heard ? <>Under your finger: braille <kbd>{heard}</kbd></> : 'Move over the black page. Click where you think the answer is.'}{hint && <span className="hinted">{hint}</span>}</p>
            <button className="touch-only" onClick={() => submit(finger.current)}>My finger is on it</button>
          </>
        )}
      </div>
    </div>
  );
}
