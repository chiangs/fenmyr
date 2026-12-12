import { hoursText } from '../engine/cond.ts';
import type { Hours, Target } from '../engine/flow.ts';
import { targetText } from '../engine/howLong.ts';
import type { Outcome } from '../engine/run.ts';
import type { Trial } from './tryRun.ts';

// What the views say of a case against the process's target (flow.ts), as plain strings so Node can read them without drawing
// anything. A case is set against the target in hours, not in the days it is told in, so one over by minutes has missed it.

// Hours are kept to the millionth, as the engine keeps them, so two that differ by less are the same time.
const SAME = 1e-6;

const quantity = (n: number, unit: 'hours' | 'days'): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;

/** A length of time as the Time view tells it: days to a tenth from two days up, hours to a tenth from one hour, and below
 *  that in minutes, so a short time is never "0 days". */
export function timeText(h: Hours): string {
  if (h >= 48) return quantity(Math.round((h / 24) * 10) / 10, 'days');
  if (h >= 1) return quantity(Math.round(h * 10) / 10, 'hours');
  return h * 60 < 0.5 ? 'less than a minute' : hoursText(h);
}

// - stops: the case reached no end, so it can't meet a target for getting to one
// - missed: it ended `by` hours after the target
// - met: it ended `spare` hours before it, none when it ended on it
export type Standing = { kind: 'stops' } | { kind: 'missed'; by: Hours } | { kind: 'met'; spare: Hours };

/** Where a run stands against a target of `target` hours. */
export function standing(target: Hours, o: Outcome): Standing {
  if (o.end === undefined) return { kind: 'stops' };
  const spare = target - o.hours;
  if (spare > SAME) return { kind: 'met', spare };
  return spare >= -SAME ? { kind: 'met', spare: 0 } : { kind: 'missed', by: -spare };
}

/** "missed by 7.3 days", "met, with 2.2 days to spare", "met exactly" or "stops short of an end". */
export function standingPhrase(s: Standing): string {
  switch (s.kind) {
    case 'stops':
      return 'stops short of an end';
    case 'missed':
      return `missed by ${timeText(s.by)}`;
    case 'met':
      return s.spare === 0 ? 'met exactly' : `met, with ${timeText(s.spare)} to spare`;
    default: {
      const unhandled: never = s;
      return unhandled;
    }
  }
}

/** The same said as a sentence of its own: "Missed by 7.3 days". */
export const standingText = (s: Standing): string => {
  const phrase = standingPhrase(s);
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
};

/** What the line down a chart at the target is called: "Target, 7 days". */
export const targetLabel = (t: Target): string => `Target, ${targetText(t)}`;

/** The line under the Time view's headline. With nothing tried or compared it says what the target is and where the case
 *  stands: "The target is 7 days: missed by 7.3 days". Otherwise it says where it stands now, and says so when that is not
 *  where it stood: "Target met, with 2.2 days to spare". */
export function targetLine(target: Target, now: Standing, was?: Standing): string {
  if (was === undefined) return `The target is ${targetText(target)}: ${standingPhrase(now)}`;
  switch (now.kind) {
    case 'stops':
      return 'Target not met: the case stops short of an end';
    case 'met':
      return `Target ${was.kind === 'met' ? 'still ' : ''}${standingPhrase(now)}`;
    case 'missed':
      return `Target ${was.kind === 'met' ? 'now ' : was.kind === 'missed' ? 'still ' : ''}${standingPhrase(now)}`;
    default: {
      const unhandled: never = now;
      return unhandled;
    }
  }
}

/** The line above the table of a case's visits, which has no line to draw the target on. */
export function tableLine(target: Target, hours: Hours, now: Standing): string {
  const said =
    now.kind === 'stops'
      ? 'The case stops short of an end.'
      : `The case finishes after ${hoursText(hours)}: ${standingPhrase(now)}.`;
  return `The target is ${targetText(target)}. ${said}`;
}

/** How many of `runs` meet a target of `target` hours. */
export const within = (target: Hours, runs: Outcome[]): number =>
  runs.filter(o => standing(target, o).kind === 'met').length;

/** What the Cases view says of each case against the target: where it stands now, and where it stood before the changes tried
 *  or the earlier version compared with, for the cases both have. Empty with no target. */
export function caseStandings(
  target: Hours | undefined,
  now: { id: string; run: Outcome }[],
  trial?: Trial,
): Map<string, { now: Standing; was?: Standing }> {
  if (target === undefined) return new Map();
  const before = new Map((trial?.changes ?? []).map(c => [c.kase, c.before]));
  return new Map(
    now.map(({ id, run }) => {
      const was = before.get(id);
      return [id, { now: standing(target, run), ...(was ? { was: standing(target, was) } : {}) }];
    }),
  );
}
