import assert from 'node:assert';
import type { CaseResult, Queue, SimResult } from '../../src/kit/process/engine/simulate.ts';
import { type Done, doneOf } from '../../src/kit/process/views/simDone.ts';
import { readFlow } from './readFlow.ts';
import { sim } from './simFlow.ts';

// Runs made by hand for the tests of Simulate's changes side by side with no app: a result of a case that took so many hours
// with the waiting lines given, and a hundred of them as Simulate makes, so that a test says exactly what each run did.

export const flow = readFlow(sim({ volume: { perWeek: 1, weeks: 2, cards: ['x'] } }));

export const kase = (hours: number): CaseResult => ({
  n: 1,
  name: 'Case 1',
  start: 0,
  end: 'done',
  hours,
  waited: {},
  path: [],
  broke: [],
});
// a line of `person`: how many reach them and they can take a week, how many wait as the last case starts and at the end of each week
const queue = (person: string, reached: number, can: number, waiting: number[]): Queue => ({
  person,
  waiting,
  reachedPerWeek: reached,
  canTakePerWeek: can,
  waitingAtLast: waiting.at(-1) ?? 0,
  reachedAt: [],
  begunAt: [],
});
export const result = (hours: number, queues: Queue[] = []): SimResult => ({
  weeks: 2,
  ends: ['done', 'refused'],
  rules: [],
  cases: [kase(hours)],
  queues,
});
export const made = (runs: SimResult[]): Done => {
  const done = doneOf(flow, runs);
  if (!done) assert.fail('no runs');
  return done;
};
// 100 runs, the hours of each from `hours(run)` and the lines from `lines(run)`
export const hundred = (hours: (run: number) => number, lines: (run: number) => Queue[] = () => []): Done =>
  made(Array.from({ length: 100 }, (_, i) => result(hours(i), lines(i))));

// the lines of a person: more reach them than they can take (the line grows) or fewer
export const grows = (person: string, waiting: number) => queue(person, 5, 3, [0, waiting]);
export const holds = (person: string, waiting: number) => queue(person, 2, 3, [0, waiting]);
