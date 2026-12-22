import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { readFlow } from './readFlow.ts';
import type { Raw } from './simFlow.ts';

// A contracts flow for the tests of what Simulate blames a person for: 6 contracts a week for 26 weeks, each reviewed by Legal's
// people, with Legal's day as it is when nobody says (9 to 17), the contracts coming in in that day unless `volume` says
// another.

/** What a volume says when its contracts come in at any hour of any day, so that some wait through a night or a weekend for
 *  Legal's day to begin. */
export const ANY_HOUR: Raw = { arrive: { at: 'always', cards: ['vol'] } };

/** The flow.json of contracts reviewed by `people` of Legal for 2 days, `review` saying what else the step says, such as hours of
 *  `work` in them, with the `more` steps of Legal that follow it, one after the other, before the contract is done, and what
 *  else `volume` says of them. */
export function contractsRaw(people: number, review: Raw, more: Raw[] = [], volume: Raw = {}): Raw {
  const steps: Raw[] = [
    { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
    { id: 'review', name: 'Legal review', by: 'legal', takes: 48, takesSaid: { cards: ['rev'] }, days: [], ...review },
    ...more.map(m => ({ name: 'Legal step', by: 'legal', takesSaid: { cards: ['more'] }, days: [], ...m })),
  ];
  const ids = steps.map(s => String(s.id));
  return {
    v: 1,
    name: 'Contracts',
    volume: {
      perWeek: 6,
      weeks: 26,
      one: 'contract',
      many: 'contracts',
      cards: ['vol'],
      arrive: { at: 'office', cards: ['vol'] },
      ...volume,
    },
    people: [
      { id: 'owner', name: 'Owner' },
      { id: 'legal', name: 'Legal', people: { count: people, cards: ['c'] } },
    ],
    fields: [],
    steps,
    moves: [...ids.slice(1), 'done'].map((to, i) => ({ id: `m${i}`, from: ids[i], to })),
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  };
}

/** What Simulate works out for the contracts of `contractsRaw`. */
export function contracts(people: number, review: Raw, more: Raw[] = [], volume: Raw = {}): Done {
  const done = doneAll(readFlow(contractsRaw(people, review, more, volume)));
  if (!done) throw new Error('no runs');
  return done;
}

/** A step that says `hours` of its time are work. */
export const work = (hours: number): Raw => ({ work: hours, workSaid: { cards: ['w'] } });
