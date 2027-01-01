// What a local model has to reach to be worth offering. It was fixed in the issue (#1227) before the first run, so that the
// results can't set it, and it changes only there first.

type Bar = {
  /** The share of answers the app can use, and the share that are right. Nothing is asked of a rewrite but to be right. */
  usable?: number;
  right: number;
  /** Seconds on a mid-range graphics card. */
  done: number;
  first: number;
};
export const BAR: Record<'ask' | 'rewrite', Bar> = {
  ask: { usable: 0.95, right: 0.85, done: 30, first: 5 },
  rewrite: { right: 0.95, done: 10, first: 5 },
};
/** How long the card the trial is run on, an RTX 4090, may take of a mid-range one's time. */
const OF_THE_TIME = 1 / 3;

/** The memory a model takes once loaded, in GB, for the computers it is counted for. */
const MEMORY = [
  { name: '12gb', most: 10 },
  { name: '24gb', most: 21 },
] as const;
export type MemoryClass = (typeof MEMORY)[number]['name'] | 'over';
export const memoryClass = (gb: number): MemoryClass => MEMORY.find(c => gb <= c.most)?.name ?? 'over';

/** Whether a model that takes this much runs on a computer of that class. */
export const fits = (takes: MemoryClass | undefined, on: Exclude<MemoryClass, 'over'>) =>
  takes === '12gb' || (takes === '24gb' && on === '24gb');

/** A share of calls, with the lowest and the highest of the runs: what it came to when everything was done once more. */
export type Rate = { rate: number; low: number; high: number };
export type Figures = { usable: Rate; right: Rate; done?: number; first?: number };

/** What a model falls short in, and nothing when it reaches the bar. */
export function shortOf(job: keyof typeof BAR, { usable, right, done, first }: Figures): string[] {
  const bar = BAR[job],
    late = (took: number | undefined, most: number) => took === undefined || took > most * OF_THE_TIME * 1000;
  return [
    ...(bar.usable !== undefined && usable.rate < bar.usable ? ['usable'] : []),
    ...(right.rate < bar.right ? ['right'] : []),
    ...(late(done, bar.done) ? ['done'] : []),
    ...(late(first, bar.first) ? ['first'] : []),
  ];
}

/** Whether one is truly better than the other. A gap inside the spread of the runs is no difference. */
export const differ = (a: Rate, b: Rate) => a.low > b.high || b.low > a.high;

export type Decision = 'ship' | 'ship-for-24gb' | 'rewriting-only';
/** Whether edits to a board are offered: when a model for 12 GB reaches the bar, with the requirement stated when only one
 *  for 24 GB does, and not otherwise. */
export function decide(edits: readonly { memory: MemoryClass | undefined; short: readonly string[] }[]): Decision {
  const reached = new Set(edits.filter(e => !e.short.length).map(e => e.memory));
  if (reached.has('12gb')) return 'ship';
  return reached.has('24gb') ? 'ship-for-24gb' : 'rewriting-only';
}
