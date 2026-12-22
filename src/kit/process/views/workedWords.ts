import { clockOf, workingIn } from '../engine/clock.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import { timeText } from './simTime.ts';

// How Simulate says what a step that says nothing of its work keeps someone busy for: the hours its role works in the step's
// time, which are all of that time when it fits in a working day, and fewer when it runs over a night or a day off. Pure.

/** What one of a step's role's people is busy for when all of its `takes` hours is work, as words: after "busy for" it is
 *  `busyFor`, "all of its 6 hours" or "the 16 hours Legal works in its 2 days", and after a share of it, as in "half of", it
 *  is `shareOf`, "its 6 hours" or the same 16 hours. */
export function workedIn(flow: Flow, step: string, takes: Hours): { busyFor: string; shareOf: string } {
  const by = flow.steps.find(s => s.id === step)?.by ?? '';
  const working = workingIn(clockOf(flow, by), takes);
  const time = `its ${timeText(takes)}`;
  if (takes - working < 1e-6) return { busyFor: `all of ${time}`, shareOf: time };
  const hours = `the ${timeText(working, 'hours')} ${personName(flow, by)} works in ${time}`;
  return { busyFor: hours, shareOf: hours };
}
