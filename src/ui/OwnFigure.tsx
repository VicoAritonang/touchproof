import { useEffect, useRef, useState } from 'react';
import { chartFrom } from '../core/generate';
import type { Figure } from '../core/figure';
import { codeOf, colorAt, flood, outline, silhouette, toDiagram, type Picture, type Traced, samePart } from '../core/tracing';
import type { Pt } from '../core/geom';

const nice = (v: number) => { const e = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map((k) => k * e).find((k) => k >= v)!; };

export function OwnChart({ onMake }: { onMake: (f: Figure) => void }) {
  const [title, setTitle] = useState('Books read by class 7B');
  const [unit, setUnit] = useState('books');
  const [rows, setRows] = useState('January, 21\nFebruary, 34\nMarch, 28\nApril, 12\nMay, 40\nJune, 17');
  const [error, setError] = useState('');
  const make = () => {
    const used: string[] = [];
    const bars = rows.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const cut = Math.max(l.lastIndexOf(','), l.lastIndexOf('\t'), l.lastIndexOf(';')), name = l.slice(0, cut).trim(), value = Number(l.slice(cut + 1));
      const code = codeOf(name, used);
      used.push(code);
      return { id: `b${i}`, name, code, value };
    });
    if (bars.length < 2 || bars.length > 9) return setError('Enter 2 to 9 rows.');
    const bad = bars.findIndex((b) => !b.name || !Number.isFinite(b.value) || b.value < 0);
    if (bad >= 0) return setError(`Row ${bad + 1} needs a name, a comma and a number that is not negative.`);
    const top = Math.max(...bars.map((b) => b.value));
    if (!top) return setError('At least one value must be more than zero.');
    // Axis numbers are printed as whole braille numbers.
    let step = nice(top / 5);
    if (step < 1) step = 1;
    if (step % 1) step = Math.ceil(step);
    const max = Math.max(2, Math.ceil(top / step)) * step;
    setError('');
    onMake(chartFrom(`own-${Date.now()}`, title || 'Your chart', 'Your data', bars, max, step, unit, 'dots'));
  };
  return (
    <form className="own" onSubmit={(e) => { e.preventDefault(); make(); }}>
      <h1 className="wide">Make a chart from your data</h1>
      <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Unit <input value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
      <label className="wide">Rows: name, value <small>2 to 9 rows. These numbers are an example.</small> <textarea rows={7} value={rows} onChange={(e) => setRows(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary">Make the chart</button>
    </form>
  );
}

const SIZE = 420;
export function OwnPicture({ onMake }: { onMake: (f: Figure) => void }) {
  const [pic, setPic] = useState<Picture | null>(null);
  const [parts, setParts] = useState<Traced[]>([]);
  const [tolerance, setTolerance] = useState(26);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);

  const load = (src: string, outer = '') => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(SIZE / img.width, SIZE / img.height, 1.5), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height), p = { w: c.width, h: c.height, data: d.data };
      const o = outline(silhouette(p, 26), p.w, p.h);
      if (!o) return setError('No shape found. Use a picture with a plain background.');
      setError(''); setPic(p); const top = o.reduce((a, b) => (b[1] < a[1] ? b : a));
      setParts([{ name: outer, px: o, color: colorAt(p, top[0], top[1] + 8) }]);
    };
    img.onerror = () => setError('That file could not be opened as a picture.');
    img.src = src;
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !pic) return;
    c.width = pic.w; c.height = pic.h;
    const g = c.getContext('2d')!;
    g.putImageData(new ImageData(new Uint8ClampedArray(pic.data), pic.w, pic.h), 0, 0);
    parts.forEach((p, i) => {
      g.beginPath(); p.px.forEach((q, j) => (j ? g.lineTo(...q) : g.moveTo(...q))); g.closePath();
      g.lineWidth = 5; g.strokeStyle = '#111312'; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#ffc800'; g.stroke();
      const top = p.px.reduce((a, b) => (b[1] < a[1] ? b : a));
      g.fillStyle = '#111312'; g.fillRect(top[0] - 10, top[1] - 9, 20, 18); g.fillStyle = '#ffc800'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), top[0], top[1]);
    });
  }, [pic, parts]);

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!pic) return;
    const b = e.currentTarget.getBoundingClientRect(), p: Pt = [((e.clientX - b.left) / b.width) * pic.w, ((e.clientY - b.top) / b.height) * pic.h];
    const o = outline(flood(pic, p[0], p[1], tolerance), pic.w, pic.h);
    if (!o) return setError('That area is too small to trace. Raise the colour range or click elsewhere.');
    const twin = parts.findIndex((q) => samePart(q.px, o));
    if (twin >= 0) return setError(`That part is already number ${twin + 1}. Click another colour.`);
    if (parts.length >= 7) return setError('Seven parts is the most that fits on one page. Make a second graphic for the rest.');
    setError(''); setParts([...parts, { name: '', px: o, color: colorAt(pic, p[0], p[1]) }]);
  };
  const make = () => {
    if (parts.length < 2) return setError('Click at least one part inside the shape.');
    if (parts.some((p) => !p.name.trim())) return setError('Give every part a name.');
    onMake(toDiagram(title || 'Your picture', parts));
  };

  return (
    <div className="own picture">
      <h1 className="wide">Trace your own picture</h1>
      <div className="wide row">
        <label className="file">Choose a picture <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(URL.createObjectURL(f)); }} /></label>
        <button className="quiet" onClick={() => { setTitle('Layers of the Earth'); load('./sample-earth.svg', 'crust'); }}>Use our sample picture</button>
        <span className="hint">Works best with flat colours and a plain background. The picture stays on this device.</span>
      </div>
      {pic && (
        <>
          <canvas ref={canvas} onClick={click} aria-label="Your picture. Click a part to trace it." />
          <div className="names">
            <p>Click each part in the picture, then name it.</p>
            <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            {parts.map((p, i) => (
              <label key={i} className="part"><span>{i + 1}</span>
                <input value={p.name} placeholder={i ? 'Name of this part' : 'Name of the outermost part'} autoFocus={i > 0 && !p.name} onChange={(e) => setParts(parts.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)))} />
                {i > 0 && <button className="quiet" aria-label={`Remove part ${i + 1}`} onClick={() => setParts(parts.filter((_, j) => j !== i))}>Remove</button>}
              </label>
            ))}
            <label>Colour range <input type="range" min={6} max={70} value={tolerance} onChange={(e) => setTolerance(+e.target.value)} /></label>
            <button className="primary" onClick={make}>Make the graphic</button>
          </div>
        </>
      )}
      {error && <p className="error wide" role="alert">{error}</p>}
    </div>
  );
}
