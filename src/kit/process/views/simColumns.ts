import type { Flow } from '../engine/flow.ts';
import type { Spread } from '../engine/overRuns.ts';
import { applyTries } from '../engine/tries.ts';
import type { Done } from './simDone.ts';
import { timesFor } from './simFigures.ts';
import { pairOf, pairTenthsOf, type Sure, says, sureOf, type TailSure, tailSureOf } from './simPaired.ts';
import { type Effect, effectOf } from './simQueue.ts';
import type { Entry, Trying } from './tryRun.ts';

// The columns Simulate sets side by side while changes are tried: the process as it is now, an earlier version Fenmyr's bar
// compares with, each change made on its own, and all of them together. A change is only a column of its own when it can be
// made on the process as it is now; one that needs the changes before it is in the last column alone, which says so. Pure, so
// Node can read it.

const NOW = 'As it is now';
const ALL = 'All of them together';

export type Variant = {
  id: string;
  kind: 'now' | 'was' | 'own' | 'all';
  // what the column is called
  name: string;
  // the change in full when its name is short, what it was before, and the changes that can't be made on their own
  said: string;
  was: string;
  apart: { what: string; why: string }[];
  flow: Flow;
  // the key of the try, which puts that one on the board
  key?: number;
};

// A way to send some cases straight on is named for the choice they take ("Low risk route"), since its words say where they go
// and to which step, which a heading can't carry. Every other change is its own words.
function nameOf(e: Entry): { name: string; said: string } {
  const t = e.tried.try;
  if (t.kind !== 'route') return { name: e.what, said: '' };
  const words = t.words.trim();
  return { name: `${words.charAt(0).toUpperCase()}${words.slice(1)} route`, said: e.what };
}

/** The columns for what is tried: As it is now, the version compared with, each change that can be made alone, and all of
 *  them when two or more were made. A change that did nothing, which the panel lists as left out, is in none. */
export function variantsOf({ trial, built }: Pick<Trying, 'trial' | 'built'>): Variant[] {
  const out: Variant[] = [{ id: 'now', kind: 'now', name: NOW, said: '', was: '', apart: [], flow: built.flow }];
  if (trial.compared)
    out.push({
      id: 'was',
      kind: 'was',
      name: trial.compared.label,
      said: 'An earlier version of the process.',
      was: '',
      apart: [],
      flow: trial.before.flow,
    });
  const made = trial.entries.filter(e => e.why === undefined);
  const apart: Variant['apart'] = [];
  for (const e of made) {
    const alone = applyTries(built.flow, [e.tried.try]);
    const why = alone.ignored[0]?.why;
    if (why !== undefined) {
      apart.push({ what: e.what, why });
      continue;
    }
    out.push({
      id: `try-${e.tried.key}`,
      kind: 'own',
      ...nameOf(e),
      was: e.was,
      apart: [],
      flow: alone.flow,
      key: e.tried.key,
    });
  }
  if (made.length >= 2)
    out.push({
      id: 'all',
      kind: 'all',
      name: ALL,
      said: 'Every change you’re trying, made together.',
      was: '',
      apart,
      flow: trial.after.flow,
    });
  return out;
}

/** A column once its runs are done: how sure it is against the process as it is now, what it does to the queue, the time a
 *  typical case takes over its runs and the hours it saves a typical case over the pairs of runs (less when it takes longer),
 *  and the same for the slowest tenth, for the end the figures are for. */
export type Judged = {
  variant: Variant;
  done: Done;
  sure: Sure;
  tail: TailSure;
  effect: Effect;
  typical: Spread | undefined;
  slowTenth: Spread | undefined;
  saved?: Spread;
  tailSaved?: Spread;
};

/** Each column that has its runs, judged against the first, which is the process as it is now; none until that has its runs. */
export function judge(variants: Variant[], dones: (Done | undefined)[], end: string | null): Judged[] {
  const now = dones[0];
  if (!now) return [];
  return variants.flatMap((variant, i): Judged[] => {
    const done = dones[i];
    if (!done || i === 0) return [];
    const [paired, tenths] = [pairOf(now, done, end), pairTenthsOf(now, done, end)];
    const { typical, slowTenth } = timesFor(done, end);
    return [
      {
        variant,
        done,
        sure: sureOf(paired),
        tail: tailSureOf(tenths),
        effect: effectOf(now, done),
        typical,
        slowTenth,
        ...(paired.saved ? { saved: paired.saved } : {}),
        ...(tenths.saved ? { tailSaved: tenths.saved } : {}),
      },
    ];
  });
}

/** Whether a column has nothing to say, so it is set aside until asked for: neither a typical case nor the slowest tenth is
 *  clearly faster or slower, and it does nothing to a queue. */
const isQuiet = (j: Judged): boolean => j.sure.kind === 'same' && !says(j.tail) && j.effect.kind === 'none';

/** The columns set aside in a line under the others: those with nothing to say. */
export const asideOf = (judged: Judged[]): Judged[] => judged.filter(isQuiet);

/** The columns drawn: every one when they are asked for, else those with something to say. */
export function shownOf(variants: Variant[], judged: Judged[], showAll: boolean): Variant[] {
  const quiet = new Set(asideOf(judged).map(j => j.variant.id));
  return variants.filter(v => showAll || !quiet.has(v.id));
}

/** What a column says of the slowest tenth under how sure it is of a typical case: when the slowest tenth is clearly faster or
 *  slower and that is not what a typical case reads, so the line is not said twice; none otherwise. */
export const tailLine = ({ sure, tail }: Pick<Judged, 'sure' | 'tail'>): TailSure | undefined =>
  says(tail) && tail.kind !== sure.kind ? tail : undefined;
