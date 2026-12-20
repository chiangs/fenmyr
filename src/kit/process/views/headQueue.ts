import type { Flow } from '../engine/flow.ts';
import type { Over } from '../engine/overRuns.ts';
import { growing, longestWait, metOrder } from './simLines.ts';

// The queue the headline is about, which is the one rule for both what the headline says and what a guess changes of it: the
// people whose line keeps growing, else the one a typical case waits longest for when that is a tenth of its time or more,
// else none. Pure.

export type Queue =
  | { kind: 'grows'; people: string[] }
  | { kind: 'waits'; people: [string] }
  | { kind: 'none'; people: [] };

/** The person a typical case waits longest for once they could have begun it, and how long, when that is a tenth or more of what
 *  a typical case takes. The hours before their day begins are not counted, since more people would not shorten them. */
export function waitsFor(flow: Flow, over: Over): { person: string; wait: number } | undefined {
  const person = longestWait(flow, over);
  const wait = over.people.find(p => p.person === person)?.inLine?.middle;
  const typical = over.finished.typical?.middle;
  return person !== undefined && wait !== undefined && typical !== undefined && wait * 10 >= typical
    ? { person, wait }
    : undefined;
}

/** The person a typical case waits longest for before their day begins, and how long, when that is a tenth or more of what a
 *  typical case takes: time that more people would not shorten. */
export function waitsForDay(flow: Flow, over: Over): { person: string; wait: number } | undefined {
  const typical = over.finished.typical?.middle;
  if (typical === undefined) return undefined;
  let best: { person: string; wait: number } | undefined;
  for (const person of metOrder(flow)) {
    const p = over.people.find(x => x.person === person);
    const wait = p?.wait && p.inLine ? p.wait.middle - p.inLine.middle : 0;
    if (wait * 10 >= typical && (best === undefined || wait > best.wait)) best = { person, wait };
  }
  return best;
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
