import { assumptions } from '../engine/assumptions.ts';
import { clockOf, workingIn } from '../engine/clock.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import type { Said } from './readBack.ts';

// The steps Simulate asks about before it first runs: those of a role with people that say nothing of how much of their time
// is work, which Simulate counts as work all through, so that one of the role's people is busy for all of it (decision B of
// #974). It asks once, after the read-back, in place of the figures, and each answer is a control (`flow.steps.<id>.work`),
// which takes the step out of the list. Outside Fenmyr nothing is asked, since nothing can keep an answer. Pure.

/** One step to ask about: its name, who does it, how long it takes, and what all of it is as hours of that person's work. */
export type WorkAsk = { step: string; name: string; who: string; takes: Hours; all: Hours };

/** The hours of work that "about an hour" sets. */
export const AN_HOUR: Hours = 1;

/** The steps of `flow`, in the order a case meets them, whose work is guessed to be all of their time. */
export function workAskOf(flow: Flow): WorkAsk[] {
  return assumptions(flow).flatMap(a => {
    if (a.kind !== 'work' || !a.whole || !a.guess) return [];
    const step = flow.steps.find(s => s.id === a.id);
    if (!step) return [];
    const all = workingIn(clockOf(flow, step.by), step.takes);
    return all > 0 ? [{ step: step.id, name: step.name, who: personName(flow, step.by), takes: step.takes, all }] : [];
  });
}

/** What is asked now: nothing outside Fenmyr, nor once the person chose to run with the guess. */
export const askedWork = (flow: Flow, said: Said, inFenmyr: boolean): WorkAsk[] =>
  !inFenmyr || said.withGuess ? [] : workAskOf(flow);

export const workHeading = 'How much of each step is work?';
export const workIntro =
  'Simulate counts a step with no work said as work from start to end, so one person is busy for all of it. Say how much is work, or run with that guess.';
