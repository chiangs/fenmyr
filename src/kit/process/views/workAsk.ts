import { assumptions } from '../engine/assumptions.ts';
import { clockOf, workingIn } from '../engine/clock.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import type { Said } from './readBack.ts';
import { timeText } from './simTime.ts';

// The steps Simulate asks about before it first runs: those of a role with people that say nothing of how much of their time
// is work, which Simulate counts as work all through, so that one of the role's people is busy for all of the hours they work
// in it (decision B of #974). It asks once, after the read-back, in place of the figures. "All of it" says that guess is right
// (`allWork`, which is the same run and no guess), and a share of those hours or hours typed say how much is work, each a
// control (`flow.steps.<id>.work`) that takes the step out of the list. Outside Fenmyr nothing is asked, since nothing can
// keep an answer. Pure.

/** One step to ask about: its name, who does it, how long it takes, and the hours its role works in that time, which are all
 *  that hours of work typed for it can come to before it is all of it. */
export type WorkAsk = { step: string; name: string; who: string; takes: Hours; working: Hours };

// the answers a click gives, each a share of the hours the role works in the step, so that none is a number of hours that
// would pull a typed answer towards it, and none is the low end, which only a typed number reaches
const SHARES = [
  ['About a quarter', 0.25],
  ['About half', 0.5],
  ['About three quarters', 0.75],
] as const;

/** The answers a click gives for `ask` and the hours of work each sets, short of All of it, which has a button of its own. */
export const quickAnswers = (ask: WorkAsk): { label: string; hours: Hours }[] =>
  SHARES.map(([label, share]) => ({ label, hours: ask.working * share }));

/** The steps of `flow`, in the order a case meets them, whose work is guessed to be all of their time. */
export function workAskOf(flow: Flow): WorkAsk[] {
  return assumptions(flow).flatMap(a => {
    if (a.kind !== 'work' || !a.whole || !a.guess) return [];
    const step = flow.steps.find(s => s.id === a.id);
    if (!step) return [];
    const working = workingIn(clockOf(flow, step.by), step.takes);
    return working > 0
      ? [{ step: step.id, name: step.name, who: personName(flow, step.by), takes: step.takes, working }]
      : [];
  });
}

/** What is asked now: nothing outside Fenmyr, nor once the person chose to run with the guess. */
export const askedWork = (flow: Flow, said: Said, inFenmyr: boolean): WorkAsk[] =>
  !inFenmyr || said.withGuess ? [] : workAskOf(flow);

/** Why hours typed for a step are refused: they are all of it or more, which has a button of its own. None when they are not. */
export const tooMuch = (ask: WorkAsk, hours: Hours): string | undefined =>
  hours < ask.working
    ? undefined
    : `That is all of it or more: ${ask.who} works ${timeText(ask.working, 'hours')} in ${timeText(ask.takes)}. Use All of it for that.`;

export const workHeading = (asked: readonly WorkAsk[]): string =>
  asked.length === 1 && asked[0] ? `How much of “${asked[0].name}” is work?` : 'How much of each step is work?';
export const workIntro =
  'Simulate counts a step that doesn’t say how much of it is work as all work, so one person is busy for all of the hours they work in it. Say that is right with All of it, say how much is work, or run with the guess for now.';
