import fs from 'node:fs';
import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { readFlow } from './readFlow.ts';
import type { Raw } from './simFlow.ts';
import { personOf } from './simPilots.ts';

// The bog walk booking flow of tests/fixtures/flow, as a build of the demo's booking board should give it, run 100 times as
// Simulate runs it: the guide answers in the evening, a third of walkers add the cabin dinner, and the cook takes one group an
// evening, Thursday to Saturday.

const WEEK = 168;
// the clock starts on Monday 09:00, so week k ends at the Sunday midnight before hour 168k
const weekOf = (hour: number): number => Math.floor((hour + 9) / WEEK);

/** What Simulate works out for the booking flow after `change`, read as the page reads it. */
export function bookingDone(change: (raw: Raw) => void = () => {}): Done {
  const raw: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/booking.flow.json', 'utf8'));
  change(raw);
  const done = doneAll(readFlow(raw));
  if (!done) throw new Error('no runs');
  return done;
}

/** The cook takes two groups an evening: the second sitting the board's explainer suggests. */
export const secondSitting = (raw: Raw) => {
  personOf(raw, 'cook').handles = { cases: 2, per: 'day', cards: ['x'] };
};

/** The hours a request that reached `person` waited for them on average, by the week it came in, over every run. */
export function waitsByWeek({ flow, results }: Done, person: string): number[] {
  const weeks = flow.volume?.weeks ?? 0;
  const sums = Array.from({ length: weeks }, () => ({ hours: 0, n: 0 }));
  for (const r of results)
    for (const c of r.cases) {
      const waited = c.waited[person];
      const week = sums[Math.min(weeks - 1, weekOf(c.start))];
      if (waited === undefined || !week) continue;
      week.hours += waited;
      week.n++;
    }
  return sums.map(w => (w.n === 0 ? 0 : w.hours / w.n));
}

/** The share of the requests of every run that started `step`; of those that started `among` when it is given. */
export function shareThrough({ results }: Done, step: string, among?: string): number {
  const cases = results.flatMap(r => r.cases).filter(c => among === undefined || c.path.includes(among));
  return cases.length === 0 ? 0 : cases.filter(c => c.path.includes(step)).length / cases.length;
}
