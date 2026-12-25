/** A fix can set the same thing twice, such as filling a part and then leaving it smooth. Only the last one counts. */
export function tidy(what: string): string {
  const steps = what.split('. ');
  const topic = (s: string) => /^Fill (.+) with \w+$/.exec(s)?.[1] ?? /^Leave (.+) smooth inside$/.exec(s)?.[1];
  return steps.filter((s, i) => { const t = topic(s); return !t || !steps.slice(i + 1).some((z) => topic(z) === t); }).join('. ');
}
