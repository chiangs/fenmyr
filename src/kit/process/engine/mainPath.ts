import type { Flow } from './flow.ts';
import { madeCases } from './madeCases.ts';
import { runCase } from './run.ts';

// The main path of a flow: the steps a typical case visits, which are those that at least half of the cases of a
// simulation's first run start. Each case is run alone, as Walk through runs one, so the choices' shares, how the fields
// vary and the moves' conditions all count, and no queue does: which steps a case reaches doesn't wait on anyone. A step
// reached only when a case is sent back, or by a choice most don't make, is off it. Only the first cases are read, which
// is enough to tell half from not, and what is found is kept for the flow. Pure.

/** How many of the first run's cases are read. */
const READ = 200;
const kept = new WeakMap<Flow, ReadonlySet<string>>();

/** The ids of the steps on the main path of `flow`; none when it has no volume, so no cases are made. */
export function mainPath(flow: Flow): ReadonlySet<string> {
  const known = kept.get(flow);
  if (known) return known;
  const { volume } = flow;
  if (volume === undefined) return new Set();
  // the weeks the first cases start in, so the rest are never made: a case is the same whatever comes after it
  const weeks = Math.min(volume.weeks, Math.ceil(READ / volume.perWeek) + 1);
  const cases = madeCases({ ...flow, volume: { ...volume, weeks } }, 0).slice(0, READ);
  const visits = new Map<string, number>();
  for (const { kase } of cases)
    for (const step of new Set(runCase(flow, kase).path)) visits.set(step, (visits.get(step) ?? 0) + 1);
  const path = new Set([...visits].flatMap(([step, n]) => (n * 2 >= cases.length ? [step] : [])));
  kept.set(flow, path);
  return path;
}
