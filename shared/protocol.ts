/** What the browser, the server and the models agree on. */
export type FingerName = 'practised' | 'beginner';
export type PageName = 'start' | 'workbench' | 'evidence' | 'guide';

/** The page as the guide knows it. It is sent fresh with every step, so the guide never works from memory. */
export interface FigureState {
  id: string; title: string; kind: 'diagram' | 'chart' | 'network'; version: 'first' | 'repaired'; finger: FingerName;
  parts: string[]; joined?: string[]; score?: { practised: string; beginner: string }; wrong?: Record<FingerName, string[]>; changes?: string[]; left_out?: string[]; rules_broken?: number;
}
export interface PageState { page: PageName; figures: { id: string; title: string; parts: string }[]; figure: FigureState | null; pointing_at: string | null; reading_aloud: boolean }

export type Job = 'open' | 'explain' | 'test' | 'make' | 'lesson' | 'practise' | 'remember' | 'chat';

export type Spec =
  | { kind: 'chart'; unit: string; bars: { name: string; value: number }[] }
  | { kind: 'network'; arrangement: 'ring' | 'web'; items: string[]; links: { from: string; to: string }[] }
  | { kind: 'rings'; parts_outside_in: string[] }
  | { kind: 'layers'; whole: string; parts_top_down: string[] }
  | { kind: 'scene'; whole: string; parts: ScenePart[] };
export interface ScenePart {
  name: string; shape: 'circle' | 'oval' | 'tall' | 'box' | 'triangle';
  place: 'top left' | 'top' | 'top right' | 'left' | 'middle' | 'right' | 'bottom left' | 'bottom' | 'bottom right';
  size: 'small' | 'medium' | 'large'; inside: string | null;
}

export type Block =
  | { type: 'text'; text: string }
  | { type: 'figure'; figure: string; version: 'first' | 'repaired'; spotlight: string[]; caption: string }
  | { type: 'compare'; figure: string; caption: string }
  | { type: 'bars'; title: string; unit: string; items: { name: string; value: number }[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | { type: 'steps'; items: string[] }
  | { type: 'key'; figure: string }
  | { type: 'note'; text: string };

/** One fast answer, as shown to people under "How this was answered". */
export interface Decided { name: string; value: string; p: number; next?: string }
export type AgentEvent =
  | { t: 'session'; id: string }
  | { t: 'reflex'; purpose: string; ms: number; answers: Decided[] }
  | { t: 'call'; id: string; name: ToolName; args: Record<string, unknown>; by: 'reflex' | 'guide' }
  | { t: 'text'; d: string }
  | { t: 'replace'; text: string }
  | { t: 'end'; more: boolean; usd: number; ms: number }
  | { t: 'error'; code: 'budget' | 'busy' | 'offline' | 'input'; message: string };

export interface Verdict { verdict: 'right' | 'partly' | 'wrong' | 'unsure'; p: number; mixed_with: string | null; ms: number }
export type CoachMove = 'label' | 'line' | 'near' | 'easier';
export interface LessonCard {
  title: string; shows: string; verdict: 'touch' | 'words' | 'skip'; scores: Decided[]; spec: Spec | null; words: string; doubts: { text: string; p: number }[];
}
export interface LessonPlan { title: string; cards: LessonCard[]; ms: number; usd: number }
export interface Learner { nickname: string; finger: FingerName; note: string }

type Schema = Record<string, unknown>;
const obj = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const str = (description?: string): Schema => ({ type: 'string', ...(description ? { description } : {}) });
const num = (description?: string): Schema => ({ type: 'number', ...(description ? { description } : {}) });
const pick = (values: readonly string[], description?: string): Schema => ({ type: 'string', enum: values, ...(description ? { description } : {}) });
const list = (items: Schema, description?: string): Schema => ({ type: 'array', items, ...(description ? { description } : {}) });
const maybe = (s: Schema): Schema => ({ anyOf: [s, { type: 'null' }] });

export const SPEC: Schema = {
  anyOf: [
    obj({ kind: { type: 'string', enum: ['chart'] }, unit: str(), bars: list(obj({ name: str(), value: num() }), '2 to 9 bars. Only values the person gave, or well known ones.') }),
    obj({ kind: { type: 'string', enum: ['network'] }, arrangement: pick(['ring', 'web'], 'ring for a cycle, read clockwise from the top; web for anything else'), items: list(str(), '3 to 8 names of one or two words'), links: list(obj({ from: str(), to: str() }), 'Use the exact item names.') }),
    obj({ kind: { type: 'string', enum: ['rings'] }, parts_outside_in: list(str(), '2 to 5 nested parts, the outermost first') }),
    obj({ kind: { type: 'string', enum: ['layers'] }, whole: str(), parts_top_down: list(str(), '2 to 5 layers from top to bottom') }),
    obj({
      kind: { type: 'string', enum: ['scene'] }, whole: str('The outline that holds every part'),
      parts: list(obj({ name: str(), shape: pick(['circle', 'oval', 'tall', 'box', 'triangle']), place: pick(['top left', 'top', 'top right', 'left', 'middle', 'right', 'bottom left', 'bottom', 'bottom right']), size: pick(['small', 'medium', 'large']), inside: maybe(str('Name of the larger part that holds this one')) }), '1 to 6 parts'),
    }),
  ],
};

const figure = str('A figure id from the page state');
const finger = pick(['practised', 'beginner', 'both']);

const BLOCK: Schema = {
  anyOf: [
    obj({ type: { type: 'string', enum: ['text'] }, text: str('One short paragraph') }),
    obj({ type: { type: 'string', enum: ['figure'] }, figure, version: pick(['first', 'repaired']), spotlight: list(str(), 'Exact part names to ring, or empty'), caption: str() }),
    obj({ type: { type: 'string', enum: ['compare'] }, figure, caption: str('What to look for before and after the repair') }),
    obj({ type: { type: 'string', enum: ['bars'] }, title: str(), unit: str(), items: list(obj({ name: str(), value: num() })) }),
    obj({ type: { type: 'string', enum: ['table'] }, columns: list(str()), rows: list(list(str())) }),
    obj({ type: { type: 'string', enum: ['steps'] }, items: list(str()) }),
    obj({ type: { type: 'string', enum: ['key'] }, figure }),
    obj({ type: { type: 'string', enum: ['note'] }, text: str('A caution or something a person must check') }),
  ],
};

export interface Tool { name: string; jobs: readonly Job[]; description: string; parameters: Schema }
/** Every tool acts on the page in front of the person. None can approve, print or send anything. */
export const TOOLS = [
  { name: 'open_page', jobs: ['open', 'chat'], description: 'Go to a page. start: feel a hidden diagram yourself. workbench: figures and repairs. evidence: test results; choose a section to scroll to. guide: the page you compose.', parameters: obj({ page: pick(['start', 'workbench', 'evidence', 'guide']), section: maybe(pick(['results', 'rulebook', 'skin', 'letters', 'school figures', 'limits'])) }) },
  { name: 'open_figure', jobs: ['open', 'explain', 'test'], description: 'Open a figure on the workbench. The finger reads it at once.', parameters: obj({ figure, version: pick(['first', 'repaired', 'keep']), view: pick(['flat', 'solid', 'keep'], 'solid shows it as a 3D sheet') }) },
  { name: 'set_finger', jobs: ['open', 'test'], description: 'Switch between the practised finger and the beginner.', parameters: obj({ finger: pick(['practised', 'beginner']) }) },
  { name: 'spotlight', jobs: ['open', 'explain', 'test'], description: 'Ring parts of the open figure while you talk about them.', parameters: obj({ parts: list(str(), 'Exact part names, or empty to clear') }) },
  { name: 'watch_finger', jobs: ['explain', 'test'], description: 'Play the path of the finger as it looks for one part, and get where it ended and why. Use this to explain a wrong answer.', parameters: obj({ figure, part: str('Exact part name'), finger: pick(['practised', 'beginner']) }) },
  { name: 'test_by_touch', jobs: ['explain', 'test', 'make'], description: 'The finger sits the exam on a figure. The only way to know what can be read by touch.', parameters: obj({ figure, finger }) },
  { name: 'repair', jobs: ['test', 'make'], description: 'Repair a figure by touch: up to 8 rounds, 10 tries each. Takes about 20 seconds. Returns the score before and after and every change.', parameters: obj({ figure }) },
  { name: 'experiment', jobs: ['explain', 'test'], description: 'Change one thing about a figure in steps, feel every version with both fingers, and draw the result. label_gap: mm between labels and lines. part_size: percent, for one part. texture: 0 removes all textures, 1 keeps them.', parameters: obj({ figure, change: pick(['label_gap', 'part_size', 'texture']), part: maybe(str('Needed for part_size')), values: list(num(), '2 to 6 values') }) },
  { name: 'find_by_touch', jobs: ['explain', 'practise'], description: 'Measured directions for a hand: where the label is, which way its line runs, what it crosses. Use it before saying where anything is.', parameters: obj({ figure, part: str('Exact part name') }) },
  { name: 'look_up', jobs: ['explain', 'chat'], description: 'Measured facts about TouchProof itself. Use before giving any number about results or how it works.', parameters: obj({ topic: pick(['results', 'charts', 'comparison with people', 'spacing', 'how it works', 'limits']) }) },
  { name: 'show_page', jobs: ['explain', 'test', 'make'], description: 'Compose a page of blocks next to the conversation. Use it for comparisons, overviews and anything too long to say. A compare block repairs the figure by itself and shows both versions with their scores.', parameters: obj({ title: str(), blocks: list(BLOCK, '2 to 6 blocks') }) },
  { name: 'tour', jobs: ['explain', 'practise'], description: 'Walk through a figure one part at a time: the page adds each part as you name it and shows the way for the finger. Exact directions are added for you, so say what the part is and does.', parameters: obj({ figure, stops: list(obj({ part: str('Exact part name'), say: str('One or two short sentences') }), '3 to 7 stops, largest part first') }) },
  { name: 'make_figure', jobs: ['make', 'lesson'], description: 'Draw a new tactile figure from a description, then let the finger read it. chart: amounts. network: things that are connected, such as a food web. Every cycle (water, rock, life, seasons) is a network with arrangement ring. rings: nested parts. layers: stacked parts. scene: parts placed inside one outline.', parameters: obj({ title: str(), subject: str(), spec: SPEC, replaces: maybe(str('Id of a figure you made earlier that this one corrects')) }) },
  { name: 'adjust_figure', jobs: ['make', 'test'], description: 'Change an existing figure on request. The finger reads it again afterwards.', parameters: obj({ figure, edits: list(obj({ action: pick(['rename', 'enlarge', 'remove', 'texture', 'value', 'join', 'unjoin']), target: str('Exact part name'), value: str('New name; percent such as 130; none, dots, stripes or diagonal; a number; or the other part to join. Empty for remove.') })) }) },
  { name: 'prepare_lesson', jobs: ['lesson'], description: 'Turn a lesson text into tactile pages: finds the visuals, decides which need touch and which are better in words, draws, tests and repairs them. Takes about a minute. Pass the text as the person gave it.', parameters: obj({ text: str(), student: str('What is known about the student, or empty') }) },
  { name: 'start_practice', jobs: ['practise'], description: 'Start a practice round on a figure. The page asks, listens and marks. The next question depends on the answers.', parameters: obj({ figure, learner: maybe(str('Nickname of a remembered student, null if the person named none')) }) },
  { name: 'start_coach', jobs: ['practise'], description: 'Go to the hidden page and coach the person while they search with one finger.', parameters: obj({ version: pick(['first', 'repaired']) }) },
  { name: 'remember', jobs: ['remember', 'practise', 'lesson'], description: 'Remember a student under a nickname, only when asked. Never store a full name, health details or contact details.', parameters: obj({ nickname: str(), finger: pick(['practised', 'beginner']), note: str('How they like to learn, or empty') }) },
  { name: 'recall', jobs: ['remember', 'practise', 'lesson'], description: 'What is remembered about the students and which parts they mixed up.', parameters: obj({ nickname: maybe(str()) }) },
  { name: 'forget', jobs: ['remember'], description: 'Delete one remembered student, or everything the guide stored. Only when asked.', parameters: obj({ nickname: maybe(str('Empty to delete everything')) }) },
  { name: 'ask_person', jobs: ['make', 'lesson', 'chat', 'practise'], description: 'Ask one question with 2 to 4 short answers to choose from, when you cannot go on without it.', parameters: obj({ question: str(), answers: list(str()) }) },
  { name: 'ask_sign_off', jobs: ['make', 'test', 'lesson'], description: 'Bring up the panel where a person checks a figure and signs it. You can never sign or export.', parameters: obj({ figure }) },
] as const satisfies readonly Tool[];
export type ToolName = (typeof TOOLS)[number]['name'];
export const toolsFor = (jobs: Job[]): readonly Tool[] => (TOOLS as readonly Tool[]).filter((t) => t.jobs.some((j) => jobs.includes(j)));
