import type { Flow } from '../engine/flow.ts';
import { type Spread, spreadOf } from '../engine/overRuns.ts';
import type { SimResult } from '../engine/simulate.ts';

// The choice that most often sends a case back to a step it has been at, for the card that says how many cases it sends. A
// case goes round when it starts a step again. What sent it round is the last decision, a step with more than one way on,
// between its earlier visit and the revisit, as the Time view finds it, and it counts when the way taken there is a choice
// (a wire with words). A case counts once for each choice that sent it back, however many times. Pure.

const keyOf = (from: string, choice: string): string => `${from}\u0000${choice}`;

/** The choices that sent a case back, given the steps it started in order, each as the step it was made at and its words. */
export function sentBackBy(flow: Flow, path: readonly string[]): { step: string; choice: string }[] {
  const out = new Map<string, { step: string; choice: string }>();
  const last = new Map<string, number>();
  for (const [j, step] of path.entries()) {
    const before = last.get(step);
    last.set(step, j);
    if (before === undefined) continue;
    for (let k = j - 1; k >= before; k--) {
      const here = path[k];
      const next = path[k + 1];
      if (here === undefined || next === undefined || flow.moves.filter(m => m.from === here).length < 2) continue;
      const taken = flow.moves.find(m => m.from === here && m.choice !== undefined && m.to.includes(next));
      if (taken?.choice !== undefined) out.set(keyOf(here, taken.choice), { step: here, choice: taken.choice });
      break;
    }
  }
  return [...out.values()];
}

type Back = { choice: string; cases: Spread } | undefined;

// it goes over every case of every run, which is the slowest part of the figures, and the runs don't change, so it is kept
const kept = new WeakMap<readonly SimResult[], Back>();

/** The choice that sent the most cases back in the middle of the runs, with how many cases it sent back in each run as a
 *  spread; none when no case in the runs was sent back by a choice. */
export function mostSentBack(flow: Flow, results: readonly SimResult[]): Back {
  if (!kept.has(results)) kept.set(results, worked(flow, results));
  return kept.get(results);
}

function worked(flow: Flow, results: readonly SimResult[]): Back {
  const counts = new Map<string, { choice: string; perRun: number[] }>();
  for (const [run, r] of results.entries())
    for (const c of r.cases)
      for (const { step, choice } of sentBackBy(flow, c.path)) {
        const entry = counts.get(keyOf(step, choice)) ?? { choice, perRun: results.map(() => 0) };
        entry.perRun[run] = (entry.perRun[run] ?? 0) + 1;
        counts.set(keyOf(step, choice), entry);
      }
  let best: Back;
  for (const { choice, perRun } of counts.values()) {
    const cases = spreadOf(perRun);
    if (cases && cases.middle > 0 && (best === undefined || cases.middle > best.cases.middle)) best = { choice, cases };
  }
  return best;
}
