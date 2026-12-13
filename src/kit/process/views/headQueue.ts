import type { Flow } from '../engine/flow.ts';
import type { Over } from '../engine/overRuns.ts';
import { growing, longestWait } from './simLines.ts';

// The queue the headline is about, which is the one rule for both what the headline says and what a guess changes of it: the
// people whose line keeps growing, else the one a typical case waits longest for when that is a tenth of its time or more,
// else none. Pure.

export type Queue =
  | { kind: 'grows'; people: string[] }
  | { kind: 'waits'; people: [string] }
  | { kind: 'none'; people: [] };

/** The person a typical case waits longest for, and how long, when that is a tenth or more of what a typical case takes. */
export function waitsFor(flow: Flow, over: Over): { person: string; wait: number } | undefined {
  const person = longestWait(flow, over);
  const wait = over.people.find(p => p.person === person)?.wait?.middle;
  const typical = over.finished.typical?.middle;
  return person !== undefined && wait !== undefined && typical !== undefined && wait * 10 >= typical
    ? { person, wait }
    : undefined;
}

/** What the runs `over` say of the queue: lines that keep growing, else the longest wait, else nothing. */
export function queueOf(flow: Flow, over: Over): Queue {
  const grows = growing(flow, over);
  if (grows.length > 0) return { kind: 'grows', people: grows };
  const waits = waitsFor(flow, over);
  return waits ? { kind: 'waits', people: [waits.person] } : { kind: 'none', people: [] };
}

/** Whether two queues are the same one: the same kind of line in front of the same people. */
export const sameQueue = (a: Queue, b: Queue): boolean =>
  a.kind === b.kind && a.people.join('\n') === b.people.join('\n');
