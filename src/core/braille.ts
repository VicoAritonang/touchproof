import type { Box, Pt } from './geom';

/**
 * Uncontracted literary braille. Sizes follow NLS Specification 800, the common
 * standard for braille on paper (dot spacing 2.34 mm, cell spacing 6.22 mm).
 */
export const DOT = 2.34;
export const CELL = 6.22;
export const DOT_RADIUS = 0.72;

const LETTERS: Record<string, string> = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245',
  k: '13', l: '123', m: '134', n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345',
  u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356', '#': '3456',
};
const DIGITS = 'jabcdefghi';

/** Text to cells. Each cell is six booleans for dots 1-6. A run of digits starts with the number sign. */
export function toCells(text: string): boolean[][] {
  const chars: string[] = [];
  let number = false;
  for (const ch of text.toLowerCase()) {
    if (ch >= '0' && ch <= '9') {
      if (!number) chars.push('#');
      number = true;
      chars.push(DIGITS[+ch]);
    } else if (LETTERS[ch]) {
      number = false;
      chars.push(ch);
    }
  }
  return chars.map((c) => [1, 2, 3, 4, 5, 6].map((d) => LETTERS[c].includes(String(d))));
}

/** Position of dot 1-6 (index 0-5) relative to dot 1 of its cell. */
export const dotOffset = (i: number): Pt => [i < 3 ? 0 : DOT, (i % 3) * DOT];

/** Raised dot centres for `text` whose first cell has dot 1 at `at`. */
export function dotsFor(text: string, at: Pt): Pt[] {
  const out: Pt[] = [];
  toCells(text).forEach((cell, c) =>
    cell.forEach((up, d) => {
      if (up) { const [dx, dy] = dotOffset(d); out.push([at[0] + c * CELL + dx, at[1] + dy]); }
    }),
  );
  return out;
}

export function textBox(text: string, at: Pt): Box {
  const n = toCells(text).length;
  return { x0: at[0] - DOT_RADIUS, y0: at[1] - DOT_RADIUS, x1: at[0] + (n - 1) * CELL + DOT + DOT_RADIUS, y1: at[1] + 2 * DOT + DOT_RADIUS };
}

export const ALPHABET = Object.keys(LETTERS);
export const cellOf = (ch: string): boolean[] => [1, 2, 3, 4, 5, 6].map((d) => LETTERS[ch].includes(String(d)));

/** Log-likelihood of a character given the felt probability of each dot. */
export function charScore(ch: string, dots: ArrayLike<number>): number {
  let s = 0;
  for (let d = 0; d < 6; d++) {
    const p = Math.min(0.999, Math.max(0.001, dots[d]));
    s += Math.log(LETTERS[ch].includes(String(d + 1)) ? p : 1 - p);
  }
  return s;
}

/** Turns felt cells back into text: the likeliest character per cell, digits after a number sign. */
export function fromCells(cells: ArrayLike<number>[]): { text: string; confidence: number } {
  let text = '', number = false, worst = 1;
  for (const cell of cells) {
    let best = '?', bs = -Infinity;
    for (const ch of ALPHABET) { const s = charScore(ch, cell); if (s > bs) { bs = s; best = ch; } }
    worst = Math.min(worst, Math.exp(bs));
    if (best === '#') { number = true; continue; }
    const d = DIGITS.indexOf(best);
    text += number && d >= 0 ? String(d) : best;
  }
  return { text, confidence: worst };
}
