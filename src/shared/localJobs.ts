import type { LocalFigures } from './localFigures.ts';
import type { ModelEntry } from './models.ts';
import type { Ops } from './ops.ts';

// an op with no arguments is typed with an index signature, which would match any name
type Names<Args> = Args extends unknown ? (string extends keyof Args ? never : keyof Args) : never;
/** Every op that runs on Myra's chosen model, which are those that take `myraModel`. */
export type MyraJob = { [K in keyof Ops]: 'myraModel' extends Names<Ops[K]['args']> ? K : never }[keyof Ops];

/** Where each of those can run. The page asks before a call and the host again when it comes, so neither sends a local
 *  model a job it can't do. An op that gains `myraModel` doesn't compile until it has a row here. */
export const LOCAL_JOBS = {
  ask: 'local',
  rewrite: 'local',
  drawFill: 'claude',
  higgsQuote: 'claude',
  higgsMake: 'claude',
  protoBuild: 'claude',
  protoExplain: 'claude',
} as const satisfies Record<MyraJob, 'local' | 'claude'>;

export type LocalJob = { [J in MyraJob]: (typeof LOCAL_JOBS)[J] extends 'local' ? J : never }[MyraJob];
export const isLocalJob = (job: MyraJob): job is LocalJob => LOCAL_JOBS[job] === 'local';

/** The window a local model is run with from the start, since a change of it loads the model again: what its size leaves
 *  room for, and never more than the model holds. One whose size isn't known is taken for a small computer's. */
export function windowFor(
  { bytes, limit }: { bytes: number | undefined; limit: number | undefined },
  { classes }: LocalFigures,
): number {
  const big = bytes !== undefined && bytes > classes['12gb'].most * 1e9,
    { window } = classes[big ? '24gb' : '12gb'];
  return Math.min(window, limit ?? window);
}

type Verdict = 'runs' | 'needs-claude' | 'window' | 'not-cleared';

/** Whether a local model may take a job: `window` when its window is too small for it, and `not-cleared` while the trial
 *  has found no local model that does the job well enough. */
export function localVerdict(job: MyraJob, entry: Pick<ModelEntry, 'context'>, figures: LocalFigures): Verdict {
  if (!isLocalJob(job)) return 'needs-claude';
  const { jobs } = figures,
    // a model that doesn't say is taken to hold no more than the smallest job needs
    context = entry.context ?? Math.min(...Object.values(jobs).map(j => j.window));
  if (context < jobs[job].window) return 'window';
  return jobs[job].cleared ? 'runs' : 'not-cleared';
}

type Note = { words: string; usable: boolean };
/** What the menu says of a local model beside its name, or undefined when it does everything a local model can. One that
 *  can do none of the jobs isn't `usable`. One that is smaller than is recommended for what it would be used for says so,
 *  and a model that doesn't say its size is judged by its window alone. */
export function noteFor(entry: Pick<ModelEntry, 'context' | 'params'>, figures: LocalFigures): Note | undefined {
  const runs = (job: LocalJob) => localVerdict(job, entry, figures) === 'runs';
  if (!runs('rewrite')) return { words: 'Too small for Myra', usable: false };
  const job = runs('ask') ? 'ask' : 'rewrite';
  if (entry.params !== undefined && entry.params < figures.jobs[job].recommended)
    return { words: 'Below the recommended size', usable: true };
  return job === 'ask' ? undefined : { words: 'Rewrites only', usable: true };
}
