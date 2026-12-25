import type { Learner } from '../shared/protocol.js';
import { db, known } from '../server/db.js';
import { guarded, json, problem, visitorOf } from '../server/http.js';

/** What the guide has stored about this browser: read it, add to it, or delete all of it. */
export async function GET(req: Request): Promise<Response> {
  const { who, cookie } = visitorOf(req);
  try {
    const sql = db();
    const [figures, learners, items, room] = await Promise.all([
      sql`select figure, meta from guide.figures where visitor = ${who.visitor} order by updated_at desc limit 12`,
      sql`select nickname, finger, note from guide.learners where visitor = ${who.visitor} order by updated_at desc`,
      sql`with s as (select id from guide.sessions where visitor = ${who.visitor} and updated_at > now() - interval '12 hours' order by updated_at desc limit 1) select i.session, i.item from guide.items i join s on s.id = i.session where i.item ? 'role' order by i.id desc limit 30`,
      sql`select coalesce(sum(usd), 0)::float8 as used from guide.spend`,
    ]);
    return json({ on: !!process.env.OPENAI_API_KEY, left: Math.max(0, 1 - room[0].used / Number(process.env.GUIDE_BUDGET_USD ?? 0.45)), session: items[0]?.session ?? null, said: items.reverse().map((i) => i.item), figures, learners }, cookie);
  } catch (e) { problem(e); return json({ on: false, left: 0, session: null, said: [], figures: [], learners: [] }, cookie); }
}

type Body =
  | { op: 'remember'; learner: Learner } | { op: 'recall'; nickname: string | null } | { op: 'forget'; nickname: string | null }
  | { op: 'figure'; figure: { id: string; title: string }; meta: Record<string, unknown> };
const cut = (x: unknown, n: number) => String(x ?? '').trim().slice(0, n);

export const POST = (req: Request) => guarded<Body>(req, async (who, b) => {
  const sql = db(), me = who.visitor;
  await known(me);
  if (b.op === 'remember') {
    const name = cut(b.learner.nickname, 40), finger = b.learner.finger === 'beginner' ? 'beginner' : 'practised';
    if (!name) return { ok: false };
    await sql`insert into guide.learners (visitor, nickname, finger, note) values (${me}, ${name}, ${finger}, ${cut(b.learner.note, 400)}) on conflict (visitor, nickname) do update set finger = excluded.finger, note = excluded.note, updated_at = now()`;
    return { ok: true };
  }
  if (b.op === 'recall') {
    const learners = await sql`select nickname, finger, note from guide.learners where visitor = ${me} and (${b.nickname}::text is null or lower(nickname) = lower(${b.nickname})) order by updated_at desc limit 10`;
    const practice = await sql`select learner, figure, part, count(*)::int as asked, count(*) filter (where verdict = 'right')::int as right, mode() within group (order by mixed_with) as mixed_with from guide.attempts where visitor = ${me} and (${b.nickname}::text is null or lower(learner) = lower(${b.nickname})) group by 1, 2, 3 order by 5::float / count(*) limit 20`;
    return { learners, practice };
  }
  if (b.op === 'forget') {
    if (b.nickname) { await sql`delete from guide.attempts where visitor = ${me} and lower(learner) = lower(${b.nickname})`; const gone = await sql`delete from guide.learners where visitor = ${me} and lower(nickname) = lower(${b.nickname}) returning nickname`; return { deleted: gone.length }; }
    // Conversations, students, answers and figures go with the visitor. Only the cost of the calls stays, linked to nobody.
    await sql`delete from guide.visitors where id = ${me}`;
    return { deleted: 'everything' };
  }
  if (JSON.stringify(b.figure).length > 50_000) return { ok: false };
  await sql`insert into guide.figures (visitor, id, title, figure, meta) values (${me}, ${cut(b.figure.id, 80)}, ${cut(b.figure.title, 120)}, ${JSON.stringify(b.figure)}, ${JSON.stringify(b.meta ?? {})}) on conflict (visitor, id) do update set title = excluded.title, figure = excluded.figure, meta = excluded.meta, updated_at = now()`;
  return { ok: true };
});
