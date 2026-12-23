import { clockOf, workingIn, workPieces } from './clock.ts';
import type { Case, Flow, Hours, Step } from './flow.ts';
import type { Luck } from './luck.ts';
import { visited } from './timeRange.ts';
import { isSaid } from './volume.ts';

// How much of a step's time is work, as flow.ts says it, for the figures that set work against waiting: a step's own `work`,
// or for a step of a person with `people` that has none, the hours that person's role works in its time, which is a guess
// (decision B) unless the step's `allWork` says it, and then it is the same hours and no guess. A step of anyone else with no
// `work` doesn't say, so its time is neither work nor waiting. All work is done in its person's working hours (clock.ts), so
// a step with no `work` is counted as if those hours were its `work`. Pure.

/** The hours of one visit someone works on, at most the visit's time, and whether nobody gave them. */
export type Work = { hours: Hours; guess: boolean };

/** The work of a visit to `step` that takes `takes`, a case's own time for it or the step's: none when the step doesn't say. */
export function workIn(flow: Flow, step: Step, takes: Hours): Work | undefined {
  const { work } = withWork(flow, step);
  if (work === undefined) return undefined;
  const guess = step.work === undefined ? !allWorkSaid(step) : !isSaid(step.workSaid ?? { cards: [] });
  return { hours: Math.min(work, takes), guess };
}

/** The step with its work written out: for a step of a role with people that says none, the hours its role works in its
 *  time, `takes` (a case's own, or the step's), or `hold` of them, so that all of it is the same as those hours said; any
 *  other step as it is, and so a step of one person a guess made of someone with no limit (`asTimed`), who is held for its
 *  time on the clock (queues.ts `timed`), unless `timedWork` has it done in their hours, and then for those hours. */
export function withWork(flow: Flow, step: Step, takes: Hours = step.takes): Step {
  const by = flow.people.find(p => p.id === step.by);
  if (step.work !== undefined || !by?.people || by.asTimed) return step;
  return { ...step, work: Math.round(workingIn(clockOf(flow, step.by), takes) * (step.hold ?? 1) * 1e6) / 1e6 };
}

/** What is left of the visit to `step` that a case in progress is partway through as a simulation begins: the hours until it
 *  ends, and the hours of its work still to do, none for a step that doesn't say how much is work. */
export type Left = { step: string; takes: Hours; work?: Hours };

/** Visit number `visit` of `kase` to `step`, with its time and its work written out: what is `left` of it, for the first visit
 *  of a case placed partway through the step, and otherwise the case's own time for the step or one drawn by its luck, with
 *  the work of that time, at most all of it. */
export function visitOf(flow: Flow, step: Step, kase: Case, visit: number, luck: Luck | undefined, left?: Left): Step {
  if (left?.step === step.id && visit === 1) return { ...step, takes: left.takes, work: left.work };
  const own = kase.takes[step.id];
  const now = visited(withWork(flow, step, own), kase, visit, luck);
  const takes = own ?? now.takes;
  return { ...now, takes, work: now.work === undefined ? undefined : Math.min(now.work, takes) };
}

/** How long `kase` usually takes in `step`, before any draw: its own time for the step, or the step's as written. */
export const usualOf = (step: Step, kase: Case): Hours => kase.takes[step.id] ?? step.takes;

/** The hours of a visit `now` (one `visitOf` gives) done in its person's working hours, as `stepEnd` takes them: its own work,
 *  or for a step of a person, not a system, that says none and usually takes no longer than their working day (`usual`, not
 *  the visit's drawn time, so a step is short or not whatever one visit takes), all of the visit's time, so it pauses outside
 *  their hours as work does; none for any other, which runs on the clock. A step of a day or more says how long it runs, as
 *  "takes 2 days" is 48 hours. */
export function timedWork(flow: Flow, now: Step, usual: Hours): Hours | undefined {
  if (now.work !== undefined) return now.work;
  if (flow.people.find(p => p.id === now.by)?.system !== false) return undefined;
  const { from, to } = clockOf(flow, now.by);
  return usual > 0 && usual <= to - from ? now.takes : undefined;
}

/** Whether a visit `now` (one `visitOf` gives, or a step with its work written out by `withWork`) begins in its person's
 *  working hours: it takes some time and is not a wait (`work: 0`), which counts its time round the clock and begins at once.
 *  A step of a day or more with no work is one, since it still begins in them, though it does not end in them (`timedWork`). */
export const startsInHours = (now: Step): boolean => now.takes > 0 && now.work !== 0;

/** Whether a card, the request or a control said that all of the step is work, which is then the guess and no guess. */
export const allWorkSaid = (step: Step): boolean => step.allWork === true && isSaid(step.workSaid ?? { cards: [] });

/** When the work of a visit to `step` begun at `at` is done: in its person's working hours, whether the step says its work
 *  or has all of it written out by `withWork`; none for no work. */
export function workSpans(flow: Flow, step: Step, at: Hours, work: Work | undefined): [Hours, Hours][] {
  if (!work || work.hours <= 0) return [];
  return workPieces(clockOf(flow, step.by), at, work.hours);
}

/** Whether a figure of work means anything for `flow`: some step is work, said or guessed, for more than no time. */
export const hasWork = (flow: Flow): boolean => flow.steps.some(s => (workIn(flow, s, s.takes)?.hours ?? 0) > 0);

/** The hours that at least one of `spans`, each from an hour to a later one, covers: how long someone was working on a case
 *  whose pieces of work ran then, two at once counting once. */
export function covered(spans: readonly (readonly [Hours, Hours])[]): Hours {
  let total = 0;
  let reach = Number.NEGATIVE_INFINITY;
  for (const [from, to] of spans.toSorted((a, b) => a[0] - b[0])) {
    const start = Math.max(from, reach);
    if (to > start) total += to - start;
    reach = Math.max(reach, to);
  }
  return Math.round(total * 1e6) / 1e6;
}
