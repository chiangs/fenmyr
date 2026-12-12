import { findings } from '../engine/checks.ts';
import type { Actual, Hours, Target } from '../engine/flow.ts';
import { holdups, spansOf } from '../engine/time.ts';
import { fieldLabel, personName, stepName } from '../engine/words.ts';
import { gapOf } from './plannedWords.ts';
import { sentBackStep } from './timeWords.ts';
import type { Run } from './tryRun.ts';

// What the Time view tells Fenmyr when the person asks Myra what might be missing: facts about the time no card explains,
// not words about it, so what Myra writes is hers. They are the people's times and the slowest case's, how far apart, and
// for each step that case went through, who does it, how long it took, whether it ran again and what sent the case back,
// and a person who can't see a field the step uses. Fenmyr reads them where they enter (src/shared/timeGap.ts), which holds
// the same limits, so a process with more steps sends the ones that took longest. Pure, so Node can read it without drawing
// anything.
const MOST_STEPS = 30;
const MOST_CARDS = 12;
const MOST_UNSEEN = 8;

type GapStep = {
  name: string;
  who: string;
  hours: Hours;
  cards: string[];
  again: boolean;
  // set on a step the case went back to: the step whose choice sent it, and the words of that choice
  back?: { by: string; choice: string };
  unseen: string[];
};

export type GapFacts = {
  process: string;
  target?: Hours;
  actual: { from: Hours; to: Hours };
  slowest: { name: string; hours: Hours };
  // how much of what people say is on no card: at least `least` and up to `most`
  gap: { least: Hours; most: Hours };
  steps: GapStep[];
};

// Hours are kept to the millionth, as the engine keeps them.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

/** The facts about the time `plain` leaves unexplained, from the slowest of its cases that reaches an end, or nothing when it
 *  explains the time or none is said (`gapOf` is what says so). `said` holds the target and the actual the person gave. */
export function gapFacts(plain: Run, said: { target?: Target; actual?: Actual }): GapFacts | null {
  const { flow, runs } = plain;
  const { actual, target } = said;
  if (!actual || gapOf(actual, runs).kind !== 'missing') return null;
  // the slowest case that reaches an end, the first on a tie, which is the one the gap is worked out from
  let at = -1;
  for (const [i, o] of runs.entries()) if (o.end !== undefined && (at < 0 || o.hours > (runs[at]?.hours ?? 0))) at = i;
  const [run, kase] = [runs[at], flow.cases[at]];
  if (!run || !kase) return null;
  const spans = spansOf(flow, run);
  const back = new Map<string, { by: string; choice: string }>();
  for (const h of holdups(flow, kase)) {
    const move = h.kind === 'back' ? flow.moves.find(m => m.id === h.move) : undefined;
    const to = h.kind === 'back' ? sentBackStep(flow, h.move, spans) : undefined;
    if (move && to && !back.has(to)) back.set(to, { by: stepName(flow, move.from), choice: move.choice ?? '' });
  }
  const found = findings(flow);
  const took = new Map<string, { hours: Hours; visits: number }>();
  for (const s of spans) {
    const so = took.get(s.step) ?? { hours: 0, visits: 0 };
    took.set(s.step, { hours: tick(so.hours + s.end - s.start), visits: so.visits + 1 });
  }
  const steps = [...took].flatMap(([id, t]): GapStep[] => {
    const step = flow.steps.find(s => s.id === id);
    if (!step) return [];
    const sent = back.get(id);
    return [
      {
        name: step.name,
        who: personName(flow, step.by),
        hours: t.hours,
        cards: step.cards.slice(0, MOST_CARDS),
        again: t.visits > 1,
        ...(sent ? { back: sent } : {}),
        unseen: found
          .flatMap(f => (f.kind === 'unseen' && f.step === id ? [fieldLabel(flow, f.field)] : []))
          .slice(0, MOST_UNSEEN),
      },
    ];
  });
  // the longest-taking, kept in the order the case reached them
  const kept = new Set(
    steps
      .map((s, i) => ({ i, hours: s.hours }))
      .toSorted((a, b) => b.hours - a.hours || a.i - b.i)
      .slice(0, MOST_STEPS)
      .map(s => s.i),
  );
  return {
    process: flow.name,
    ...(target ? { target: target.hours } : {}),
    actual: { from: actual.from, to: actual.to },
    slowest: { name: kase.name, hours: run.hours },
    gap: { least: Math.max(0, tick(actual.from - run.hours)), most: tick(actual.to - run.hours) },
    steps: steps.filter((_, i) => kept.has(i)),
  };
}

/** Whether the page is in Fenmyr's preview, the only place there is anyone to ask. */
export const inFenmyr = (): boolean => parent !== window;

/** Asks Fenmyr, which holds the preview, to have Myra write the questions. Nothing happens in a page that isn't in it. */
export function askMyra(facts: GapFacts) {
  if (!inFenmyr()) return;
  parent.postMessage({ fenmyrPreview: true, type: 'gap', gap: facts }, '*');
}
