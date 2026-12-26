import type { Raw } from './simFlow.ts';

// Small flows for the tests of when cases come in: a line of steps, each by the person who does it, with a volume of cards that
// say how many come in.

/** A volume of `perWeek` for 26 weeks, said by a card, and what a test adds or replaces. */
export const volume = (perWeek: number, more: Raw = {}): Raw => ({
  perWeek,
  weeks: 26,
  one: 'case',
  many: 'cases',
  cards: ['vol'],
  ...more,
});

/** A person who works as `more` says and no more than that. */
export const person = (id: string, more: Raw = {}): Raw => ({
  id,
  name: id.charAt(0).toUpperCase() + id.slice(1),
  ...more,
});
/** A step that takes an hour, by the person `by`. */
export const step = (id: string, by: string, more: Raw = {}): Raw => ({
  id,
  name: id,
  by,
  takes: 1,
  takesSaid: { cards: ['t'] },
  days: [],
  ...more,
});
/** A line of steps, each by the person who does it, with a volume of 5 a week and what a test adds to it. */
export const small = (people: Raw[], steps: Raw[], more: Raw = {}): Raw => ({
  v: 1,
  name: 'Small',
  volume: volume(5, more),
  people,
  fields: [],
  steps,
  moves: steps.map((s, i) => ({ id: `m${i}`, from: s.id, to: steps[i + 1]?.id ?? 'done' })),
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
/** The hours of someone who works 07:00 to 19:00, by a card. */
export const HOURS = { from: 7, to: 19, cards: ['h'] };
/** A portal that takes the claim and a clerk who works 07:00 to 19:00. */
export const portalThenClerk = (more: Raw = {}): Raw =>
  small(
    [person('portal', { system: true }), person('clerk', { hours: HOURS })],
    [step('submit', 'portal', { takes: 0 }), step('check', 'clerk')],
    more,
  );
