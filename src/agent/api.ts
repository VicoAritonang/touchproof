import type { AgentEvent } from '../../shared/protocol';

export class Refused extends Error { constructor(readonly code: 'budget' | 'busy' | 'offline' | 'input', message: string) { super(message); } }

/** Small answers that belong to a recorded conversation, so it can be played without a server. */
export interface Kept { path: string; kind: string; answer: unknown }
export const tape: { kept: Kept[]; play: Kept[] | null } = { kept: [], play: null };

export async function post<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
  const kind = String((body as { kind?: string }).kind ?? ''), at = tape.play?.findIndex((k) => k.path === path && k.kind === kind) ?? -1;
  if (at >= 0) return tape.play!.splice(at, 1)[0].answer as T;
  let r: Response;
  try { r = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); } catch (e) { if (signal?.aborted) throw e; throw new Refused('offline', 'The guide is not connected here.'); }
  const j = await r.json().catch(() => null) as (T & { error?: { code: Refused['code']; message: string } }) | null;
  if (!j || j.error) throw new Refused(j?.error?.code ?? 'offline', j?.error?.message ?? 'The guide is not connected here.');
  if (kind) tape.kept.push({ path, kind, answer: j });
  return j;
}

/** One step of the conversation, event by event. */
export async function* stream(body: unknown, signal: AbortSignal): AsyncGenerator<AgentEvent> {
  let r: Response;
  try { r = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); } catch (e) { if (signal.aborted) throw e; throw new Refused('offline', 'The guide is not connected here.'); }
  if (!r.ok || !r.body || !r.headers.get('content-type')?.includes('event-stream')) { const j = await r.json().catch(() => null) as { error?: { code: Refused['code']; message: string } } | null; throw new Refused(j?.error?.code ?? 'offline', j?.error?.message ?? 'The guide is not connected here.'); }
  const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await read.read();
    if (done) return;
    rest += value;
    const parts = rest.split('\n\n');
    rest = parts.pop()!;
    for (const p of parts) if (p.startsWith('data: ')) yield JSON.parse(p.slice(6)) as AgentEvent;
  }
}
