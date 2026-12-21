import { clockOf, workPieces } from './clock.ts';
import type { Flow, Hours, Step } from './flow.ts';
import { isSaid } from './volume.ts';

// How much of a step's time is work, as flow.ts says it, for the figures that set work against waiting: a step's own `work`,
// or for a step of a person with `people` that has none, all of its time, which is a guess (decision B) unless the step's
// `allWork` says it, and then it is the same time and no guess. A step of anyone else with no `work` doesn't say, so its
// time is neither work nor waiting. A step's own work is done in its person's working hours (clock.ts), and all of a step's
// time runs on the clock. Pure.

/** The hours of one visit someone works on, at most the visit's time, and whether nobody gave them. */
export type Work = { hours: Hours; guess: boolean };

/** The work of a visit to `step` that takes `takes`, a case's own time for it or the step's: none when the step doesn't say. */
export function workIn(flow: Flow, step: Step, takes: Hours): Work | undefined {
  if (step.work !== undefined)
    return { hours: Math.min(step.work, takes), guess: !isSaid(step.workSaid ?? { cards: [] }) };
  const by = flow.people.find(p => p.id === step.by);
  return by?.people ? { hours: takes * (step.hold ?? 1), guess: !allWorkSaid(step) } : undefined;
}

/** Whether a card, the request or a control said that all of the step is work, which is then the guess and no guess. */
export const allWorkSaid = (step: Step): boolean => step.allWork === true && isSaid(step.workSaid ?? { cards: [] });

/** When the work of a visit to `step` begun at `at` is done: in its person's working hours for a step's own work, and from
 *  `at` on the clock for all of a step's time; none for no work. */
export function workSpans(flow: Flow, step: Step, at: Hours, work: Work | undefined): [Hours, Hours][] {
  if (!work || work.hours <= 0) return [];
  return step.work === undefined ? [[at, at + work.hours]] : workPieces(clockOf(flow, step.by), at, work.hours);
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
