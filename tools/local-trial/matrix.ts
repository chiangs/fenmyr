// Which calls the trial makes: each is one model, run one way, on one task, for the nth time. Stage 2 changes one thing at a
// time from the base case, so a difference has one cause.
import { z } from 'zod/mini';
import { FIGURES } from './figures.ts';
import { EDITS, type EditTask, LINES, type LineTask, REWRITES, type RewriteTask } from './tasks.ts';

const CLASSES = ['4b', '8b', '14b', '32b'] as const;

const modelSchema = z.object({
  /** The exact name it is pulled by. */
  tag: z.string(),
  family: z.string(),
  class: z.enum(CLASSES),
  quant: z.enum(['4bit', '8bit']),
  /** Billions of parameters, as `ollama show` gives them. The number in a tag can be another. */
  params: z.optional(z.number()),
  /** For one in 8 bits: the tag of the same model in 4. */
  of: z.optional(z.string()),
});
export type TrialModel = z.infer<typeof modelSchema>;
/** The models a trial runs, as `models.json` lists them. Throws when the file isn't a list of them. */
export const readModels = (json: unknown): TrialModel[] => z.parse(z.array(modelSchema), json);

export const callSchema = z.object({
  tag: z.string(),
  window: z.number(),
  /** `short` is the app's own for local models, and `full` the one Claude is sent. */
  prompt: z.enum(['short', 'full']),
  think: z.boolean(),
  temperature: z.number(),
  job: z.enum(['rewrite', 'ask', 'line']),
  task: z.string(),
  run: z.number(),
});
export type Call = z.infer<typeof callSchema>;
type Way = Pick<Call, 'window' | 'prompt' | 'think'> & { temperatures: Record<Call['job'], number> };

/** The same call as another, whatever else is kept of them. */
export const keyOf = ({ tag, window, prompt, think, temperature, job, task, run }: Call) =>
  JSON.stringify([tag, window, prompt, think, temperature, job, task, run]);

const RUNS = 5;
const { rewrite, ask } = FIGURES.jobs;
const BASE: Way = {
  window: 16_000,
  prompt: 'short',
  think: false,
  temperatures: { rewrite: rewrite.temperature, ask: ask.temperature, line: rewrite.temperature },
};

export const isBase = ({ window, prompt, think, temperature, job }: Omit<Call, 'tag' | 'task' | 'run'>) =>
  window === BASE.window && prompt === BASE.prompt && think === BASE.think && temperature === BASE.temperatures[job];

type Task = RewriteTask | EditTask | LineTask;
/** What a prompt begins with after the app's own words: its board, which other tasks have too, or words of its own. */
const startOf = (t: Task) => (t.job === 'ask' ? t.board : t.id);

// A server keeps the prompt it read last, and one that begins the same is then read in no time, which makes the model look
// faster than it is. So no two edits on one board stand side by side, and every task is done once before any is again.
function mixed(tasks: readonly Task[]): Task[] {
  const left = new Map<string, Task[]>();
  for (const t of tasks) left.set(startOf(t), [...(left.get(startOf(t)) ?? []), t]);
  const order: Task[] = [];
  let last = '';
  while (order.length < tasks.length) {
    const most = [...left].filter(([start]) => start !== last).sort(([, a], [, b]) => b.length - a.length)[0],
      next = most?.[1].shift();
    if (!most || !next) throw new Error('These tasks are on too few boards to be mixed.');
    order.push(next);
    last = most[0];
  }
  return order;
}

const callsFor = (tag: string, { temperatures, ...way }: Way, tasks: readonly Task[], runs = RUNS): Call[] => {
  const order = mixed(tasks);
  return Array.from({ length: runs }, (_, i) => i + 1).flatMap(run =>
    order.map(t => ({ tag, ...way, temperature: temperatures[t.job], job: t.job, task: t.id, run })),
  );
};
const ALL: readonly Task[] = [...REWRITES, ...EDITS];

/** Every model in 4 bits, in the base case, and a few lines in Myra's voice. */
export const stage1 = (models: readonly TrialModel[]): Call[] =>
  models
    .filter(m => m.quant === '4bit')
    .flatMap(m => [...callsFor(m.tag, BASE, ALL), ...callsFor(m.tag, BASE, LINES, 1)]);

/** The ways the chosen model of each class is run besides the base case, each with the tasks it is for. What needs the same
 *  window stands together, so the model is loaded once for it. */
function variations(m: TrialModel, models: readonly TrialModel[], thinking: number): Call[] {
  // none is listed today: in 8 bits the best model for a card of 12 GB no longer fits on one
  const in8 = models.find(o => o.of === m.tag);
  return [
    ...callsFor(m.tag, { ...BASE, temperatures: { ...BASE.temperatures, rewrite: 0.2, ask: 0 } }, ALL),
    ...callsFor(m.tag, { ...BASE, think: true }, ALL, thinking),
    // at 4k there is room for about four notes, so no edits
    ...callsFor(m.tag, { ...BASE, window: 4_000 }, REWRITES),
    ...callsFor(m.tag, { ...BASE, window: 8_000 }, ALL),
    ...callsFor(m.tag, { ...BASE, window: 32_000 }, ALL),
    ...callsFor(m.tag, { ...BASE, window: 32_000, prompt: 'full' }, EDITS),
    ...(in8 ? callsFor(in8.tag, BASE, ALL) : []),
  ];
}

/** The variations, on the model of each class that did best in stage 1. `thinks`: the tags that can think first.
 *  `once`: the ones of them that do so for one round and not five, since a small model can think until it is cut off. */
export const stage2 = (
  models: readonly TrialModel[],
  best: readonly string[],
  thinks: ReadonlySet<string>,
  once: ReadonlySet<string> = new Set(),
): Call[] =>
  best.flatMap(tag => {
    const m = models.find(o => o.tag === tag && o.quant === '4bit');
    if (!m) throw new Error(`${tag} isn't one of the models in 4 bits.`);
    return variations(m, models, thinks.has(tag) ? (once.has(tag) ? 1 : RUNS) : 0);
  });

const PILOT = ['numbers', 'norwegian', 'add/small', 'change/small', 'sort/small'];
/** One model of each class on a few tasks, once: enough to find a faulty task or scorer in minutes. */
export const pilot = (models: readonly TrialModel[]): Call[] =>
  CLASSES.flatMap(c => {
    const m = models.find(o => o.class === c && o.quant === '4bit'),
      tasks = ALL.filter(t => PILOT.includes(t.id));
    return m ? callsFor(m.tag, BASE, tasks, 1) : [];
  });

/** Every task once, on Claude, with the prompts a local model is sent. A task that Claude fails is a faulty task. */
export const reference = (model: string): Call[] => callsFor(model, BASE, ALL, 1);
