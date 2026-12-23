import { ALWAYS } from './arrivals.ts';
import { type Clock, clockOf, officeOf } from './clock.ts';
import type { Flow } from './flow.ts';
import { mainOrder } from './mainPath.ts';

// When the cases of a flow come in. A card can say: the office day, or any hour of any day. When none does they come in during
// the hours of the first person on the main path who is not a system, on their days and on every weekday, since a case can
// come in on a day they don't work and wait for them; with no such person, in the office day. Pure.

const WEEKDAYS = [0, 1, 2, 3, 4];

/** The person whose hours the cases of `flow` come in, when no card says when they come in: the first on its main path who is
 *  not a system. None when a card says, or when every step on the main path is a system's. */
export function arrivesWith(flow: Flow): string | undefined {
  if (flow.volume?.arrive !== undefined) return undefined;
  const people = new Map(flow.people.map(p => [p.id, p]));
  for (const id of mainOrder(flow)) {
    const by = flow.steps.find(s => s.id === id)?.by;
    if (by !== undefined && people.get(by)?.system === false) return by;
  }
  return undefined;
}

/** The hours cases of `flow` come in: any hour when the volume says, else those a guess's try holds them to (`arriving`). */
export function arrivalClock(flow: Flow): Clock {
  if (flow.volume?.arrive?.at === 'always') return ALWAYS;
  if (flow.arriving) return flow.arriving;
  const who = arrivesWith(flow);
  if (who === undefined) return { days: WEEKDAYS, ...officeOf(flow) };
  const { days, from, to } = clockOf(flow, who);
  const all = [...new Set([...WEEKDAYS, ...days])].toSorted((a, b) => a - b);
  return all.length === 7 && from === 0 && to === 24 ? ALWAYS : { days: all, from, to };
}
