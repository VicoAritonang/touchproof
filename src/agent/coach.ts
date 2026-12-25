import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CoachMove } from '../../shared/protocol';
import { textBox } from '../core/braille';
import type { Diagram, Figure } from '../core/figure';
import { boxCenter, dist, distToPolyline, distToSegment, inside, type Pt } from '../core/geom';
import { post } from './api';
import { directions } from './figures';
import { say } from './speech';
import { stage } from './stage';

const EVERY = 5000;

/**
 * Watches a finger search and decides, every few seconds, whether to speak. The fast model chooses the moment
 * and the kind of help. The words come from the geometry of the page, so a hint can never point the wrong way.
 */
export function useCoach(on: boolean, figure: Figure, target: string, finger: RefObject<Pt>, heard: string, easier: () => void): string {
  const [hint, setHint] = useState('');
  const seen = useRef({ start: 0, label: 0, hinted: 0, hints: 0, moved: 0, far: 999, at: [0, 0] as Pt });
  const simpler = useRef(easier);
  simpler.current = easier;
  const part = figure.family === 'diagram' ? (figure as Diagram).parts.find((p) => p.id === target) : undefined;

  useEffect(() => { seen.current = { start: Date.now(), label: 0, hinted: 0, hints: 0, moved: 0, far: 999, at: [...(finger.current ?? [0, 0])] as Pt }; setHint(''); }, [on, figure, target, finger]);
  useEffect(() => { if (part && heard.replaceAll(' ', '') === part.code) seen.current.label = Date.now(); }, [heard, part]);
  useEffect(() => {
    if (!on || !part?.label) return;
    let busy = false;
    const look = async () => {
      const s = seen.current, p = finger.current!, now = Date.now(), ago = (t: number) => (t ? Math.round((now - t) / 1000) : null);
      if (busy || dist(p, s.at) < 1) return;
      const c = boxCenter(textBox(part.code, part.label!.at)), tip = part.label!.tip, far = inside(p, part.poly) ? 0 : distToPolyline(p, part.poly, true);
      const on = far === 0 ? 'on the part itself' : distToSegment(p[0], p[1], c, tip) < 4 ? 'on the line' : far < 8 ? 'on paper right beside the part' : `on paper, ${(dist(p, c) / 10).toFixed(0)} cm from the label and ${(far / 10).toFixed(0)} cm from the part`;
      const state = `Someone searches a hidden tactile page with one finger. They need the label "${part.code}", then follow its line to the ${part.name}. They have been searching for ${ago(s.start)} seconds. ${s.label ? `They touched the label ${ago(s.label)} seconds ago.` : 'They have not touched the label yet.'} The finger is ${on}, ${far < s.far ? 'closer than' : 'no closer than'} a few seconds ago. ${s.hints ? `They have had ${s.hints} ${s.hints === 1 ? 'hint' : 'hints'}, the last one ${ago(s.hinted)} seconds ago.` : 'They have had no hint yet.'}`;
      s.far = far; s.at = p; busy = true;
      try {
        const { stuck, move } = await post<{ stuck: number; move: CoachMove }>('reflex', { kind: 'coach', seen: state });
        // People learn by finding things themselves, so hints keep their distance.
        if (stuck < 0.5 || now - s.hinted < 9000) return;
        const [label, ...line] = directions(figure, part, finger.current!).split('. ');
        const text = move === 'label' ? `${label}.` : move === 'line' ? line.slice(0, 1).join('. ') + '.' : move === 'near' ? 'You are almost on it. Feel for its edge, then answer.' : 'Let us start with a larger part.';
        s.hinted = Date.now(); s.hints++;
        setHint(text);
        // Directions start at the finger, so they are only true for a moment.
        setTimeout(() => setHint((h) => (h === text ? '' : h)), 7000);
        if (stage.get().aloud) void say(text, 'english');
        if (move === 'easier') simpler.current();
      } catch { stage.set({ coach: false }); setHint('The coach is not connected now.'); } finally { busy = false; }
    };
    const t = setInterval(look, EVERY);
    return () => clearInterval(t);
  }, [on, part, figure, finger]);
  return hint;
}
