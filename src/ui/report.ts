import type { Mark } from '../core/exam';
import { tidy } from './words';
import { esc, toSvg } from '../core/exports';
import { keyOf, type Figure } from '../core/figure';
import type { Round } from '../core/repair';

export interface Exam { expert: Mark[]; novice: Mark[] }
export const right = (m: Mark[]) => m.filter((x) => x.right).length;

export function save(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** A page a teacher can print and keep with the graphic. */
export function reportHtml(first: Figure, last: Figure, before: Exam, after: Exam, rounds: Round[], approvedBy: string): string {
  const row = (m: Mark, i: number) => `<tr><td>${esc(m.question.text)}</td><td>${esc(m.expected)}</td><td>${before.expert[i].right ? 'Right' : `Wrong: ${esc(before.expert[i].said)}`}</td><td>${m.right ? 'Right' : `Wrong: ${esc(m.said)}`}</td><td>${after.novice[i].right ? 'Right' : `Wrong: ${esc(after.novice[i].said)}`}</td></tr>`;
  const kept = rounds.filter((r) => r.kept && r.round);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Touch report: ${esc(last.title)}</title>
<style>body{font:16px/1.5 "Atkinson Hyperlegible",system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;color:#111312}figure{display:inline-block;width:47%;margin:0 1% 1rem 0;vertical-align:top}svg{width:100%;height:auto;border:1.5px solid #111312}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #999;padding:.4rem .5rem;text-align:left;vertical-align:top}</style>
<h1>Touch report: ${esc(last.title)}</h1>
<p>${approvedBy ? `Approved for printing by <strong>${esc(approvedBy)}</strong> on ${new Date().toLocaleDateString('en-GB', { dateStyle: 'long' })}.` : '<strong>Not approved yet.</strong> A person who knows the subject must check this graphic before a student uses it.'}</p>
<p>The simulated practised finger answered <strong>${right(before.expert)} of ${before.expert.length}</strong> questions on the first version and <strong>${right(after.expert)} of ${after.expert.length}</strong> on this one. The simulated beginner answered ${right(before.novice)} and ${right(after.novice)}.</p>
<figure>${toSvg(first)}<figcaption>First version</figcaption></figure><figure>${toSvg(last)}<figcaption>This version</figcaption></figure>
<h2>Questions, answered by touch alone</h2><table><tr><th>Question</th><th>Answer</th><th>First version</th><th>This version</th><th>This version, beginner</th></tr>${after.expert.map(row).join('')}</table>
<h2>What was changed</h2>${kept.length ? `<ol>${kept.map((r) => `<li>${esc(tidy(r.what))}</li>`).join('')}</ol>` : '<p>Nothing.</p>'}
${last.removed.length ? `<p><strong>Left out:</strong> ${esc([...new Set(last.removed)].join(', '))}. Tell the student if it matters for the lesson.</p>` : ''}
<h2>Braille key</h2><ul>${keyOf(last).map((k) => `<li><strong>${k.code}</strong> ${esc(k.name)}</li>`).join('')}</ul>
<h2>Limits</h2><p>The finger is a computer model. It is set to the average touch limits measured by Van Boven et al. (2000), and it was not tested with blind readers. It checks whether information can be found by touch. It does not check whether the picture is scientifically correct or whether it suits this student.</p></html>`;
}
