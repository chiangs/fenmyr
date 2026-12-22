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

/** What a typical case waits for a person that `waitsFor` names no one for: only the hours before they could begin (`day`), or
 *  the whole wait (`wait`) with its two parts, `day` and the hours after they could begin (`line`), which add up to it. */
export type Held =
  | { kind: 'day'; person: string; day: number }
  | { kind: 'whole'; person: string; wait: number; day: number; line: number };

/** The wait of a typical case for a person that the headline names no one for, since no part of it is a tenth of what a typical
 *  case takes that more people would shorten. The longest of the hours before they could begin, when those are a tenth or more
 *  of a typical case, which more people would not shorten. Else the longest whole wait that is, though neither of its two parts
 *  is, so that it is not left unsaid next to "Where the time goes". The hours before they could begin are what is left of the
 *  wait when `line` is taken from it. */
export function waitsForDay(flow: Flow, over: Over): Held | undefined {
  const typical = over.finished.typical?.middle;
  if (typical === undefined) return undefined;
  const tenth = (hours: number) => hours * 10 >= typical;
  let day: Extract<Held, { kind: 'day' }> | undefined;
  let whole: Extract<Held, { kind: 'whole' }> | undefined;
  for (const person of metOrder(flow)) {
    const p = over.people.find(x => x.person === person);
    const wait = p?.wait?.middle;
    const line = p?.inLine?.middle;
    if (wait === undefined || line === undefined || wait <= line || tenth(line)) continue;
    // said alone, the hours before the day begins are the runs' own middle of them, which stays put as people are added, as
    // the difference of two middles does not; said as a part of the whole wait, they are what makes the parts add up to it
    const alone = p?.day?.middle ?? wait - line;
    if (tenth(alone)) {
      if (day === undefined || alone > day.day) day = { kind: 'day', person, day: alone };
    } else if (tenth(wait)) {
      if (whole === undefined || wait > whole.wait) whole = { kind: 'whole', person, wait, day: wait - line, line };
    }
  }
  return day ?? whole;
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
