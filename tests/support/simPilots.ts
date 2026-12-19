import fs from 'node:fs';
import type { Flow } from '../../src/kit/process/engine/flow.ts';
import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { readFlow } from './readFlow.ts';
import type { Raw } from './simFlow.ts';

// The AI pilot ideas flow of tests/fixtures/flow, with the changes a test makes to it, run 100 times as Simulate runs it: a
// quarter of its people have a limit, and Legal and the Governance board are the two whose lines grow.

/** The flow.json of the pilots flow, as a new object each time so a test can change it. */
export const pilotsRaw = (): Raw => JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));

const listOf = (raw: Raw, key: string): Raw[] => {
  const list = raw[key];
  if (!Array.isArray(list)) throw new Error(`the flow has no ${key}`);
  return list;
};
const peopleOf = (raw: Raw): Raw[] => listOf(raw, 'people');

const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The object a raw flow's `key` holds, to change in place. */
export function part(raw: Raw, key: string): Raw {
  const got = raw[key];
  if (!isRaw(got)) throw new Error(`the flow has no ${key}`);
  return got;
}

/** The person `id` of a raw flow, to change in place. */
export function personOf(raw: Raw, id: string): Raw {
  const person = peopleOf(raw).find(p => p.id === id);
  if (!person) throw new Error(`no person ${id}`);
  return person;
}

/** The step `id` of a raw flow, to change in place. */
export function stepOf(raw: Raw, id: string): Raw {
  const step = listOf(raw, 'steps').find(p => p.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
}

/** The pilots flow after `change`, read as the page reads it. */
export function pilots(change: (raw: Raw) => void = () => {}): Flow {
  const raw = pilotsRaw();
  change(raw);
  return readFlow(raw);
}

/** What Simulate works out for the pilots flow after `change`. */
export function pilotsDone(change: (raw: Raw) => void = () => {}): Done {
  const done = doneAll(pilots(change));
  if (!done) throw new Error('no runs');
  return done;
}

/** The pilots flow with nobody having a limit; and with each limit loose and every step twenty times as long, so that nobody
 *  waits for a tenth of what a case takes. */
export const noLimits = (raw: Raw) => {
  for (const p of peopleOf(raw)) {
    delete p.handles;
    delete p.meets;
  }
};
export const looseLimits = (raw: Raw) => {
  for (const id of ['triage', 'assessors', 'security', 'legal'])
    personOf(raw, id).handles = { cases: 40, per: 'week', cards: ['x'] };
  delete personOf(raw, 'board').meets;
  const steps = raw.steps;
  if (!Array.isArray(steps)) throw new Error('the flow has no steps');
  for (const step of steps) step.takes *= 20;
};

/** Every step of a flow that takes time taking it on every visit, as a card says, so that a test about the other numbers sees
 *  only them: how far each step varies is then said and never moves it (tests/guessSpread.ts tries that guess). */
export const fixedTimes = (raw: Raw): Raw => {
  for (const step of listOf(raw, 'steps'))
    if (typeof step.takes === 'number' && step.takes > 0)
      step.takesRange = { from: step.takes, to: step.takes, cards: ['fixed'] };
  return raw;
};

/** The expense flow of tests/fixtures/flow with 5 cases a week for 10 weeks and a limit of 2 a week on its first two people,
 *  so that many of the cases it makes break a rule. */
export function busyExpense(): Raw {
  const raw: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8'));
  raw.volume = { perWeek: 5, weeks: 10, cards: ['x'] };
  for (const p of peopleOf(raw).slice(0, 2)) p.handles = { cases: 2, per: 'week', cards: ['y'] };
  return raw;
}
