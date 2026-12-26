import { ALWAYS, arrivals, weekRates } from './arrivals.ts';
import { caseOf, picksOf } from './drawnCases.ts';
import type { Flow } from './flow.ts';
import { runCase } from './run.ts';

// The main path of a flow: the steps a typical case visits, which are those that at least half of the cases of a
// simulation's first run start. Each case is run alone, as Walk through runs one, so the choices' shares, how the fields
// vary and the moves' conditions all count, and no queue does: which steps a case reaches doesn't wait on anyone. A step
// reached only when a case is sent back, or by a choice most don't make, is off it. Only the first cases are read, which
// is enough to tell half from not, and what is found is kept for the flow, with the order the cases start the path's steps
// in, which the read-back says. Pure.

/** How many of the first run's cases are read. */
const READ = 200;
type Kept = { path: ReadonlySet<string>; order: string[] };
const kept = new WeakMap<Flow, Kept>();

// the middle of a list of numbers, by the nearest rank
const middle = (xs: readonly number[]): number => xs.toSorted((a, b) => a - b)[Math.ceil(xs.length / 2) - 1] ?? 0;

function read(flow: Flow): Kept {
  const known = kept.get(flow);
  if (known) return known;
  const { volume } = flow;
  if (volume === undefined) return { path: new Set(), order: [] };
  // the weeks the first cases start in, so the rest are never made: a case is the same whatever comes after it
  const weeks = Math.min(volume.weeks, Math.ceil(READ / volume.perWeek) + 1);
  // numbered as madeCases.ts numbers a run's cases: those in progress, then those that come in, how many of which doesn't
  // depend on the hours they come in at
  const coming = arrivals(weekRates({ ...volume, weeks }), 0, ALWAYS).length;
  const numbers = [
    ...Array.from({ length: volume.inProgress?.count ?? 0 }, (_, i) => -(i + 1)),
    ...Array.from({ length: coming }, (_, i) => i + 1),
  ].slice(0, READ);
  const picks = picksOf(flow);
  const cases = numbers.map(n => caseOf(flow, volume, picks, 0, n));
  // the steps each case starts, each once, in the order it first starts them
  const firsts = cases.map(kase => [...new Set(runCase(flow, kase).path)]);
  const visits = new Map<string, number>();
  for (const steps of firsts) for (const step of steps) visits.set(step, (visits.get(step) ?? 0) + 1);
  const path = new Set([...visits].flatMap(([step, n]) => (n * 2 >= cases.length ? [step] : [])));
  // each step's place among the steps of the path a case starts, and the steps in the order of the middle of those places;
  // the flow's order where two share one
  const places = new Map<string, number[]>();
  for (const steps of firsts)
    for (const [i, id] of steps.filter(s => path.has(s)).entries()) places.set(id, [...(places.get(id) ?? []), i]);
  const order = flow.steps
    .filter(s => path.has(s.id))
    .map(s => s.id)
    .toSorted((a, b) => middle(places.get(a) ?? []) - middle(places.get(b) ?? []));
  const got = { path, order };
  kept.set(flow, got);
  return got;
}

/** The ids of the steps on the main path of `flow`; none when it has no volume, so no cases are made. */
export const mainPath = (flow: Flow): ReadonlySet<string> => read(flow).path;

/** The steps on the main path of `flow` in the order a case starts them: by the middle of each one's place among them in the
 *  cases read, the flow's order where two share one. None when it has no volume. */
export const mainOrder = (flow: Flow): readonly string[] => read(flow).order;
