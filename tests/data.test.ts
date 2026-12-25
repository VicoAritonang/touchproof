import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('shows measured results, never layout placeholders', () => {
  for (const f of ['results', 'limits', 'networks', 'repaired', 'grating', 'humans']) {
    const t = readFileSync(new URL(`../src/data/${f}.json`, import.meta.url), 'utf8');
    expect(t).not.toContain('PLACEHOLDER');
    expect(t).not.toContain('null');
  }
});
it('reports the same numbers as the raw benchmark rows', () => {
  const s = JSON.parse(readFileSync(new URL('../src/data/results.json', import.meta.url), 'utf8')), raw = JSON.parse(readFileSync(new URL('../bench/results.json', import.meta.url), 'utf8'));
  const rows = raw.rows.filter((r: { gallery: boolean }) => !r.gallery);
  for (const m of ['straight', 'rulebook', 'touch']) for (const who of ['expert', 'novice']) {
    const v = rows.filter((r: { method: string }) => r.method === m).map((r: Record<string, number>) => r[who]);
    expect(s.all[m][who]).toBeCloseTo(v.reduce((a: number, b: number) => a + b, 0) / v.length, 9);
  }
});
