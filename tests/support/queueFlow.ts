import type { Flow } from '../../src/kit/process/engine/flow.ts';
import type { Made } from '../../src/kit/process/engine/madeCases.ts';
import { readFlow } from './readFlow.ts';

type Raw = Record<string, unknown>;

// round the clock, on the days a role works
const ALL_HOURS = { from: 0, to: 24, cards: ['hours'] };

/** A flow for a test of queues: these people, steps and moves, one end called `done`, and whatever else it is given. Each
 *  person works round the clock on their role's days unless they are given `hours`, so a test of a queue tests the queue and
 *  not the hours a person works, which tests/flowHours.ts tests. */
export const queueFlow = (people: Raw[], steps: Raw[], moves: Raw[], more: Raw = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Queue',
    people: people.map(p => ({ hours: ALL_HOURS, ...p })),
    steps,
    ends: [{ id: 'done', name: 'Done' }],
    moves,
    ...more,
  });

/** The case made number `n`, which starts at hour `at` and makes the choices and takes the step times it is given. */
export const madeAt = (
  n: number,
  at: number,
  own: { choices?: Record<string, string[]>; takes?: Record<string, number> } = {},
): Made => ({
  at,
  kase: {
    id: `made-${n}`,
    name: `Case ${n}`,
    values: {},
    choices: own.choices ?? {},
    takes: own.takes ?? {},
    cards: [],
  },
});
