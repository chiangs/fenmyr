// The figures of a trial, from every answer it kept: how often each model is right in each way it was run, how long it takes,
// and what that says about which model to use. Pure, so it is worked out again whenever a rule changes.

import { type Call, isBase, keyOf, stage1, type TrialModel } from './matrix.ts';
import {
  type Decision,
  decide,
  differ,
  type Figures,
  fits,
  type MemoryClass,
  memoryClass,
  type Rate,
  shortOf,
} from './passMark.ts';
import { type About, isKept, RELOADED, type Run } from './raw.ts';
import { type Score, scoreOf } from './score.ts';
import { UNSEEN } from './unseen.ts';

type Job = Exclude<Run['job'], 'line'>;
/** One model, run one way, at one job. Times are the middle of its answers, in milliseconds, without the ones a model was
 *  loaded in, and without the ones whose prompt the server still had: a person's first question is never one of those. */
export type Row = Figures & {
  tag: string;
  job: Job;
  way: Pick<Run, 'window' | 'prompt' | 'think' | 'temperature'>;
  calls: number;
  /** The share that is right of the edits written by somebody who hadn't read the prompt. */
  later?: number;
  /** Answers of which the app left a part out, and prompts that were too long. */
  skipped: number;
  refused: number;
  load?: number;
  /** Tokens read and written in a second, as the server counts them. */
  reads?: number;
  writes?: number;
  /** In GB once loaded, by the card's own count where it was asked, and the share on the card by Ollama's. Claude has none of
   *  the three. */
  gb: number | undefined;
  onCard: number | undefined;
  memory: MemoryClass | undefined;
  /** What it falls short of the bar in. */
  short: string[];
  /** Each task it was not always right on, with what was wrong and how often. */
  misses: Record<string, Record<string, number>>;
};

const median = (list: readonly number[]): number | undefined => {
  const sorted = [...list].sort((a, b) => a - b),
    [low, high] = [sorted[Math.floor((sorted.length - 1) / 2)], sorted[Math.ceil((sorted.length - 1) / 2)]];
  return low === undefined || high === undefined ? undefined : (low + high) / 2;
};
function grouped<T>(list: readonly T[], keyFor: (t: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const t of list) groups.set(keyFor(t), [...(groups.get(keyFor(t)) ?? []), t]);
  return [...groups.values()];
}

type Judged = Run & { job: Job };
const isJudged = (run: Run): run is Judged => run.job !== 'line';
type Scored = { run: Judged; score: Score };
const share = (list: readonly Scored[], is: (s: Score) => boolean) =>
  list.filter(({ score }) => is(score)).length / list.length;
function rateOf(list: readonly Scored[], is: (s: Score) => boolean): Rate {
  const each = grouped(list, ({ run }) => String(run.run)).map(one => share(one, is));
  return { rate: share(list, is), low: Math.min(...each), high: Math.max(...each) };
}

const perSecond = (tokens: number, ms: number) => (tokens > 0 && ms > 0 ? [tokens / (ms / 1000)] : []);
const answersIn = (runs: readonly Run[]) =>
  runs.flatMap(({ outcome }) => (outcome.kind === 'answered' ? [outcome] : []));

function missesOf(list: readonly Scored[]) {
  const misses: Row['misses'] = {};
  for (const { run, score } of list) {
    if (!score.why) continue;
    const task = misses[run.task] ?? {};
    misses[run.task] = { ...task, [score.why]: (task[score.why] ?? 0) + 1 };
  }
  return misses;
}

const LATER = new Set(UNSEEN.map(t => t.id));
function rowOf(list: readonly Scored[], first: Judged): Row {
  const runs = list.map(({ run }) => run),
    later = list.filter(({ run }) => LATER.has(run.task)),
    answers = answersIn(runs).filter(a => a.ms.load <= RELOADED && !isKept(a)),
    { tag, job, window, prompt, think, temperature } = first,
    most = Math.max(...runs.map(r => r.loaded?.card ?? 0)),
    loaded = first.loaded && { ...first.loaded, ...(most ? { card: most } : {}) },
    gb = loaded && (loaded.card ?? loaded.bytes) / 1e9;
  const figures: Figures = {
    usable: rateOf(list, s => s.usable),
    right: rateOf(list, s => s.right),
    done: median(answers.map(a => a.ms.total)),
    first: median(answers.map(a => a.ms.first)),
  };
  return {
    tag,
    job,
    way: { window, prompt, think, temperature },
    calls: list.length,
    ...(later.length ? { later: share(later, s => s.right) } : {}),
    ...figures,
    skipped: list.filter(({ score }) => score.skipped).length,
    refused: runs.filter(r => r.outcome.kind === 'refused').length,
    load: median(grouped(runs, r => String(r.loaded?.ms)).flatMap(([r]) => (r?.loaded ? [r.loaded.ms] : []))),
    reads: median(answers.flatMap(a => perSecond(a.read - a.cached, a.spent.reading))),
    writes: median(answers.flatMap(a => perSecond(a.wrote, a.spent.writing))),
    gb,
    onCard: loaded && loaded.onCard / loaded.bytes,
    memory: gb === undefined ? undefined : memoryClass(gb),
    short: shortOf(job, figures),
    misses: missesOf(list),
  };
}

/** A row for each way each model was run at each job. The lines in Myra's voice are in none, since nothing scores them. */
export const rowsOf = (runs: readonly Run[]): Row[] =>
  grouped(
    runs.filter(isJudged).map(run => ({ run, score: scoreOf(run) })),
    ({ run: r }) => JSON.stringify([r.tag, r.job, r.window, r.prompt, r.think, r.temperature]),
  ).flatMap(list => (list[0] ? [rowOf(list, list[0].run)] : []));

/** How many characters a token is for the models of each family, from what the servers say they read. */
function charsPerToken(runs: readonly Run[], models: readonly TrialModel[]): Record<string, number> {
  const known = runs.flatMap(r => {
    const family = models.find(m => m.tag === r.tag)?.family;
    return family && r.outcome.kind === 'answered' && r.outcome.read ? [{ family, per: r.chars / r.outcome.read }] : [];
  });
  return Object.fromEntries(
    grouped(known, k => k.family).flatMap(list => {
      const per = median(list.map(k => k.per));
      return list[0] && per !== undefined ? [[list[0].family, Math.round(per * 100) / 100]] : [];
    }),
  );
}

type Picks = { smallest: string; recommended: string };
/** For one job and the computers of one class of memory, of the models that run there: the smallest that reaches the bar, and the one to recommend,
 *  which is the best of those that do. Where the best is no better than a smaller one, it is the smaller. */
function picksFor(rows: readonly Row[], job: Job, on: Exclude<MemoryClass, 'over'>): Picks | undefined {
  const reach = rows
      .filter(r => r.job === job && fits(r.memory, on) && !r.short.length)
      .sort((a, b) => (a.gb ?? 0) - (b.gb ?? 0)),
    [smallest] = reach,
    best = [...reach].sort((a, b) => b.right.rate - a.right.rate)[0];
  if (!smallest || !best) return undefined;
  return { smallest: smallest.tag, recommended: (reach.find(r => !differ(r.right, best.right)) ?? best).tag };
}

/** The model of each size that stage 2 is run on: the one that was right most often. */
const bestOf = (rows: readonly Row[], models: readonly TrialModel[]): string[] =>
  grouped(
    models.filter(m => m.quant === '4bit'),
    m => m.class,
  ).flatMap(list => {
    const right = (m: TrialModel) => rows.filter(r => r.tag === m.tag).reduce((sum, r) => sum + r.right.rate, 0),
      ran = list.filter(m => rows.some(r => r.tag === m.tag)).sort((a, b) => right(b) - right(a));
    return ran[0] ? [ran[0].tag] : [];
  });

type Summary = {
  v: 1;
  runs: About[];
  /** Whether edits to a board are offered. */
  edits: Decision;
  picks: Record<Job, Partial<Record<Exclude<MemoryClass, 'over'>, Picks>>>;
  /** The model of each size for stage 2. */
  best: string[];
  charsPerToken: Record<string, number>;
  rows: Row[];
};

/** Throws when a call is there twice, which would count twice. */
export function onlyOnce(runs: readonly Run[]) {
  const kept = new Set<string>();
  for (const run of runs) {
    const key = keyOf(run);
    if (kept.has(key))
      throw new Error(`${run.tag} was run on ${run.task} in more than one of these folders. Name one.`);
    kept.add(key);
  }
  return kept;
}
// Half a stage would name a best model as surely as a whole one.
function refuse(runs: readonly Run[], base: readonly Call[]) {
  const kept = onlyOnce(runs);
  const lacking = grouped(
    base.filter(call => !kept.has(keyOf(call))),
    call => call.tag,
  ).map(calls => `${calls[0]?.tag} (${calls.length})`);
  if (lacking.length)
    throw new Error(
      `Stage 1 isn't finished, so nothing can be decided. Calls left: ${lacking.join(', ')}. Run it again, or take a model that can't be run off the list.`,
    );
}

/** What the runs come to. The decision and the picks rest on the base case alone, so every model has to have all of it.
 *  `calls`: what the base case is. */
export function summaryOf(
  about: readonly About[],
  runs: readonly Run[],
  models: readonly TrialModel[],
  calls: readonly Call[] = stage1(models),
): Summary {
  refuse(runs, calls);
  // today's prompt for Claude asks for an answer of another shape than the one every answer was held to, so what it scored
  // says nothing of it
  const rows = rowsOf(runs.filter(r => r.prompt !== 'full')),
    in4 = new Set(models.filter(m => m.quant === '4bit').map(m => m.tag)),
    base = rows.filter(r => in4.has(r.tag) && isBase({ ...r.way, job: r.job }));
  const picks = (job: Job) => ({ '12gb': picksFor(base, job, '12gb'), '24gb': picksFor(base, job, '24gb') });
  return {
    v: 1,
    runs: [...about],
    edits: decide(base.filter(r => r.job === 'ask')),
    picks: { rewrite: picks('rewrite'), ask: picks('ask') },
    best: bestOf(base, models),
    charsPerToken: charsPerToken(runs, models),
    rows,
  };
}
