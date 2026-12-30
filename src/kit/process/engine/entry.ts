import { ALWAYS } from './arrivals.ts';
import { type Clock, clockOf } from './clock.ts';
import type { Flow, Step } from './flow.ts';

// The step that brings a case in, and the clock each visit to a step is worked by. A person with no limit who does the first
// step is how a case comes in: Sam submitting the claim is the claim arriving, so it can't wait for Sam's morning. A person
// with a limit is staff, who take a case from a line in their hours, and a case that arrives by itself has a system's step
// first. Every case begins at the flow's first step, so that is the first on the main path too, and nothing here reads the
// main path, which is worked out by running cases (mainPath.ts). Pure.

/** The step of `flow` that brings a case in: its first, when a person who is not a system and has no limit does it. */
export function bringsIn(flow: Flow): string | undefined {
  const first = flow.steps[0];
  const by = flow.people.find(p => p.id === first?.by);
  if (!first || !by || by.system || by.handles || by.meets || by.people) return undefined;
  return first.id;
}

/** The clock visit number `visit` to `step` is worked by: every hour when it is the case coming in, and otherwise the hours of
 *  the step's person, as when the case is sent back to it. `from` is the step a case already in progress begins at, which came
 *  in before the run did. */
export const clockAt = (flow: Flow, step: Step, visit: number, from?: string): Clock =>
  visit === 1 && from === undefined && step.id === bringsIn(flow) ? ALWAYS : clockOf(flow, step.by);
