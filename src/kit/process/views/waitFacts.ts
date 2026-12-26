import { useEffect } from 'react';
import { type Spread, spreadOf } from '../engine/overRuns.ts';
import { inFenmyr } from './gapFacts.ts';
import type { Done } from './simDone.ts';
import { rangeText, unitFor } from './simTime.ts';

// What Simulate tells Fenmyr after each simulation of the process as it is, so the board shows where cases pile up on the
// cards they were drawn on: for each step, how long a case that went through it waited in line for its person before it
// began, and for each person with a limit, how long a case waited for them in all, each over the runs (the middle run's and
// the range 8 in 10 runs fall in), with the step's or the person's cards and whether that person's line keeps growing. A
// part with no card, or with no wait worth a mark, is left out. A part whose wait has hours in it before its role could first
// begin, which more people wouldn't shorten, also has the wait split into those and the wait in line (`split`), as Where the
// time goes does. A person whose wait in all is the wait of the one step of theirs that has a mark, as Simulate tells them
// (one step to a lane, or the others waiting for nobody), names that step (`inStep`), so the board says it once. Facts and
// no words: Fenmyr reads them where they enter (src/shared/simWaits.ts), which holds the same limits, and words them. Pure,
// but for the hook that sends them.
const MOST_STEPS = 60;
const MOST_PEOPLE = 30;
const MOST_CARDS = 12;
// under three minutes, which is no wait at all, as Where the time goes leaves it out
const NONE = 0.05;

type Split = { line: Spread; day: Spread };
type Part = { cards: string[]; wait: Spread; growing: boolean; split?: Split; inStep?: number };
export type WaitFacts = { steps: Part[]; people: Part[] };

// Hours are kept to the millionth, as the engine keeps them.
const tick = (h: number): number => Math.round(h * 1e6) / 1e6;
const ticked = (s: Spread): Spread => ({ middle: tick(s.middle), low: tick(s.low), high: tick(s.high) });

// For each step, the mean wait in line of the cases of one run that finished and went through it: the run's waits there,
// which are of those cases (simulate.ts's StepTime), over how many of them it was. A run of a flow that says nothing of work
// has no StepTime, and then a step has the wait of its person when that person does no other step, as the line in front of
// them is the step's alone, and none otherwise: its person's card says the wait in all.
type Waits = { wait: Spread; split?: Split };

// the split of a wait, when the part of it before the role could begin is worth saying
const splitOf = (line: Spread | undefined, day: Spread | undefined): Split | undefined =>
  line && day && day.high > NONE ? { line: ticked(line), day: ticked(day) } : undefined;

function stepWaits({ flow, results, over }: Done): Map<string, Waits> {
  if (results.some(r => !r.steps)) {
    const only = flow.steps.filter(s => flow.steps.filter(t => t.by === s.by).length === 1);
    return new Map(
      only.flatMap(s => {
        const p = over.people.find(x => x.person === s.by);
        const split = splitOf(p?.inLine, p?.day);
        return p?.wait ? [[s.id, { wait: ticked(p.wait), ...(split ? { split } : {}) }]] : [];
      }),
    );
  }
  const each = new Map<string, { all: number[]; line: number[]; day: number[] }>(
    flow.steps.map(s => [s.id, { all: [], line: [], day: [] }]),
  );
  for (const r of results) {
    const through = new Map<string, number>();
    for (const c of r.cases)
      if (c.end !== undefined && c.hours !== undefined && !c.cut)
        for (const step of new Set(c.path)) through.set(step, (through.get(step) ?? 0) + 1);
    const line = new Map<string, number>();
    const closed = new Map<string, number>();
    for (const t of r.steps ?? []) {
      line.set(t.step, (line.get(t.step) ?? 0) + t.line);
      closed.set(t.step, (closed.get(t.step) ?? 0) + t.closed);
    }
    for (const [step, n] of through) {
      const e = each.get(step);
      const [all, day] = [(line.get(step) ?? 0) / n, (closed.get(step) ?? 0) / n];
      e?.all.push(all);
      e?.line.push(all - day);
      e?.day.push(day);
    }
  }
  return new Map(
    [...each].flatMap(([step, w]) => {
      const s = spreadOf(w.all);
      const split = splitOf(spreadOf(w.line), spreadOf(w.day));
      return s ? [[step, { wait: ticked(s), ...(split ? { split } : {}) }]] : [];
    }),
  );
}

// a wait's range as Simulate tells it, which the board's words follow
const saidAs = (s: Spread | undefined): string => (s ? rangeText(s.low, s.high, unitFor(s.middle)) : '');

/** The waits of `done`'s runs, the steps in the flow's order and the people in the order the runs list them. */
export function waitFacts(done: Done): WaitFacts {
  const { flow, over } = done;
  const grows = new Set(over.people.filter(p => p.growing).map(p => p.person));
  const worth = (wait: Spread, growing: boolean) => growing || wait.middle > NONE;
  const waits = stepWaits(done);
  const steps = flow.steps
    .flatMap(step => {
      const w = waits.get(step.id),
        cards = step.cards.slice(0, MOST_CARDS),
        growing = grows.has(step.by);
      const wait = w?.wait;
      // a step its person's growing line holds nothing up, such as a wait for a supplier, has no mark
      return w && wait && cards.length > 0 && wait.high > NONE && worth(wait, growing)
        ? [{ by: step.by, part: { cards, wait, growing, ...(w.split ? { split: w.split } : {}) } }]
        : [];
    })
    .slice(0, MOST_STEPS);
  const people = over.people.flatMap((p): Part[] => {
    const cards = flow.people.find(x => x.id === p.person)?.cards.slice(0, MOST_CARDS) ?? [];
    if (!p.wait || cards.length === 0 || !worth(p.wait, p.growing)) return [];
    const wait = ticked(p.wait);
    const split = splitOf(p.inLine, p.day);
    const theirs = steps.flatMap((s, i) => (s.by === p.person ? [i] : []));
    const [only] = theirs;
    const same = theirs.length === 1 && only !== undefined && saidAs(steps[only]?.part.wait) === saidAs(wait);
    return [{ cards, wait, growing: p.growing, ...(split ? { split } : {}), ...(same ? { inStep: only } : {}) }];
  });
  return { steps: steps.map(s => s.part), people: people.slice(0, MOST_PEOPLE) };
}

/** Tells Fenmyr, which holds the preview, the waits of each result once it is worked out, and not while it is worked out
 *  again. Nothing is sent from a page that isn't in it. */
export function useWaitsSent(done: Done | undefined, working: boolean) {
  useEffect(() => {
    if (!done || working || !inFenmyr()) return;
    parent.postMessage({ fenmyrPreview: true, type: 'waits', waits: waitFacts(done) }, '*');
  }, [done, working]);
}
