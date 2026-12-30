import { spansOf, takesFor, waitAfter, workUnits } from './clock.ts';
import { hoursText } from './cond.ts';
import { clockAt } from './entry.ts';
import type { Flow, Hours, Step } from './flow.ts';
import { byTry } from './volume.ts';
import { stepName } from './words.ts';
import { workIn } from './work.ts';

// The `work` and `wait` tries (tries.ts): a step's work done in so many hours, or the waiting after it, the time that keeps
// nobody busy, cut to so many, the other part left as it is. A step's wait is how long its visits wait after their work is
// done, on average over the hours its person could begin it, so the nights inside the work are the work's and no wait. Both
// tries set the step's time to the one that keeps the other part, which is not as much as they change theirs by when the work
// runs over a night, and move a range a card gave for it in proportion, so its visits keep their spread. A step that doesn't
// say how much of it is work (work.ts) has neither part to change. A try is a proposal, so what it sets reads as the person's
// own (`source: 'control'`). Pure, and never changes the flow it is given.

export type WorkTry = { kind: 'work'; step: string; hours: Hours };
export type WaitTry = { kind: 'wait'; step: string; hours: Hours };

const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;
// a try's time is written on a card when it is kept, and a build that wrote it is checked against it (workMade), so it is
// one that reads back whole
const tenth = (h: Hours): Hours => Math.round(h * 10) / 10;

/** A step's work and the wait after it, when it says how much of it is work: how long its visits wait after their work is
 *  done on average, over the hours its person could begin. */
export function partsOf(flow: Flow, step: Step): { work: Hours; wait: Hours } | undefined {
  const work = workIn(flow, step, step.takes);
  return work && { work: work.hours, wait: waitAfter(spansOf(clockAt(flow, step, 1), work.hours), step.takes) };
}

/** The flow in which the step's work or its waiting takes `hours`, or why it can't: no such step, a step that doesn't say how
 *  much of it is work, or hours below 0. The flow itself when the part takes that long already. */
export function workFlow(flow: Flow, t: WorkTry | WaitTry): Flow | string {
  const step = flow.steps.find(s => s.id === t.step);
  if (!step) return `names no step ${t.step}`;
  const parts = partsOf(flow, step);
  if (!parts) return 'doesn’t say how much of it is work';
  if (!Number.isFinite(t.hours) || t.hours < 0) return 'needs a number of hours of 0 or more';
  const [work, wait] = t.kind === 'work' ? [t.hours, parts.wait] : [parts.work, t.hours];
  if (work === parts.work && wait === parts.wait) return flow;
  // the work is written out, so a step of a role with people that had none keeps it when its time changes; a work nobody
  // gave keeps saying so
  const workSaid = t.kind === 'work' ? { workSaid: byTry() } : step.workSaid ? { workSaid: step.workSaid } : {};
  // all of a step said to be work is a work now, as hours
  const { allWork: _all, ...kept } = step;
  // the time that makes the visits wait `wait` after the work, which is its own span from the hour each begins; a step all of
  // whose time its work fills has no wait to keep, so it keeps what it had besides its work
  const takes =
    t.kind === 'wait' || wait > 0
      ? tenth(takesFor(spansOf(clockAt(flow, step, 1), work), wait))
      : tick(Math.max(work, step.takes - parts.work + work));
  // a range a card gave moves with the step's time, as a guess tried moves it, so the visits keep their spread
  const r = step.takesRange;
  const range =
    r && step.takes > 0
      ? { takesRange: { ...r, from: tick((r.from * takes) / step.takes), to: tick((r.to * takes) / step.takes) } }
      : {};
  const changed: Step = { ...kept, takes, takesSaid: byTry(), work, ...workSaid, ...range };
  return { ...flow, steps: flow.steps.map(s => (s === step ? changed : s)) };
}

/** The try in words, with what the part was before: "Triage is 30 min of work", "Was 1 h"; "Triage waits 1 h after its
 *  work", "Was 3 h". A step's work is told in its role's working days and its waiting in days of the clock. */
export function workText(t: WorkTry | WaitTry, flow: Flow): { what: string; was: string } {
  const step = flow.steps.find(s => s.id === t.step);
  const parts = step && partsOf(flow, step);
  const name = stepName(flow, t.step);
  const { day } = workUnits(flow, t.step);
  const was = parts ? `Was ${t.kind === 'work' ? hoursText(parts.work, day) : hoursText(parts.wait)}` : '';
  return t.kind === 'work'
    ? { what: `${name} is ${hoursText(t.hours, day)} of work`, was }
    : { what: `${name} waits ${hoursText(t.hours)} after its work`, was };
}

/** Whether the step that `after` has for it (found by the caller, by id or by the cards) has the work and the time `want` has. */
export const workMade = (t: WorkTry | WaitTry, want: Flow, after: Step[]): boolean => {
  const wanted = want.steps.find(s => s.id === t.step);
  return wanted !== undefined && after.some(s => s.takes === wanted.takes && s.work === wanted.work);
};
