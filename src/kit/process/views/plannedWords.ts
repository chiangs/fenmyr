import type { Actual, Hours } from '../engine/flow.ts';
import { actualText } from '../engine/howLong.ts';
import type { Outcome } from '../engine/run.ts';
import { timeText } from './targetWords.ts';
import { LONGEST_DAYS } from './timeScale.ts';

// What the Planned against actual section says: the days the person types read as hours, and how much of the time people
// say a case takes no card on the map explains. Pure, so Node can read it without drawing anything.

// Hours are kept to the millionth, as the engine keeps them.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

const DAYS = /^(\d+[.,]?\d*|[.,]\d+)$/;

/** An hour count as the days a box shows, to a tenth: "7" and "7.3". */
export const daysText = (h: Hours): string => String(Math.round((h / 24) * 10) / 10);

// - same: what the box showed, so nothing is set
// - clear: nothing typed, so the time is taken away
// - set: days to a tenth, as the hours they are
// - bad: not a number of days from a tenth up to ten years, so nothing is set and the person is told
export type Reading = { kind: 'same' } | { kind: 'clear' } | { kind: 'set'; hours: Hours } | { kind: 'bad' };

/** What was typed in a days box, which showed `shown`. */
export function readDays(typed: string, shown: string): Reading {
  const text = typed.trim();
  if (text === '') return shown === '' ? { kind: 'same' } : { kind: 'clear' };
  if (!DAYS.test(text)) return { kind: 'bad' };
  const tenths = Math.round(Number(text.replace(',', '.')) * 10);
  if (tenths < 1 || tenths > LONGEST_DAYS * 10) return { kind: 'bad' };
  return String(tenths / 10) === shown ? { kind: 'same' } : { kind: 'set', hours: tick(tenths * 2.4) };
}

export const BAD_DAYS = 'Use a number of days, such as 7 or 7.5.';

export type Pair = { from: Hours; to: Hours };

/** What the two ends of the actual become when `end` of them is read as `v`: the pair, null when it is taken away, and nothing
 *  when it stays as it is. An end emptied takes away one number alone (it had the same at both ends) and else leaves the other
 *  number for both; an end set takes the other along when it would pass it. With no actual a number is both ends. */
export function actualNext(actual: Actual | undefined, end: 'from' | 'to', v: Reading): Pair | null | undefined {
  switch (v.kind) {
    case 'same':
    case 'bad':
      return undefined;
    case 'clear': {
      if (!actual) return undefined;
      if (actual.from === actual.to) return null;
      const kept = end === 'from' ? actual.to : actual.from;
      return { from: kept, to: kept };
    }
    case 'set': {
      const { from, to } = actual ?? { from: v.hours, to: v.hours };
      return end === 'from'
        ? { from: v.hours, to: Math.max(to, v.hours) }
        : { from: Math.min(from, v.hours), to: v.hours };
    }
    default: {
      const unhandled: never = v;
      return unhandled;
    }
  }
}

// Hours are kept to the millionth, so a case that ends on the time people say is not under it
const SAME = 1e-6;

const ASK =
  'Fill in how long people say it usually takes, from the shortest to the longest. Then this shows how much of that time no card on your map explains.';
const MISSING = 'Some steps take longer than the cards say, or something happens that no card mentions.';

// - ask: no time said, so what to fill in
// - stops: no case reaches an end, so there is nothing to set against it
// - covered: the slowest case takes as long as people say any take
// - missing: some of the time people say is on no card, and how much
export type Gap = { kind: 'ask' | 'stops' | 'covered' | 'missing'; title: string; detail: string };

/** How much of the time people say a case takes the map doesn't explain, from the slowest of `runs` that reaches an end. */
export function gapOf(actual: Actual | undefined, runs: Outcome[]): Gap {
  if (!actual) return { kind: 'ask', title: '', detail: ASK };
  const ended = runs.flatMap(o => (o.end === undefined ? [] : [o.hours]));
  if (ended.length === 0)
    return {
      kind: 'stops',
      title: 'No case here reaches an end',
      detail: 'So there is nothing to set against the time people say it takes.',
    };
  const slowest = Math.max(...ended);
  const says = actualText(actual);
  if (slowest >= actual.to - SAME)
    return {
      kind: 'covered',
      title: 'Your map covers the time people say it takes',
      detail: `The slowest case here takes ${timeText(slowest)}, and people say ${says}.`,
    };
  const upTo = timeText(actual.to - slowest);
  const even = `Even the slowest case here takes ${timeText(slowest)}`;
  if (slowest >= actual.from - SAME)
    return { kind: 'missing', title: `Up to ${upTo} aren’t on your map`, detail: `${even}. ${MISSING}` };
  if (actual.from === actual.to)
    return { kind: 'missing', title: `${upTo} aren’t on your map`, detail: `${even}. ${MISSING}` };
  return {
    kind: 'missing',
    title: `At least ${timeText(actual.from - slowest)} and up to ${upTo} aren’t on your map`,
    detail: `${even}, and people say ${says}. ${MISSING}`,
  };
}
