// A step's time nobody gave is one of the guesses a Simulate result depends on, with no app: it is tried at half and double
// on the same cases, nothing else of the flow changing, it is marked when it moves the result, said in words as the other
// guesses are, and sent to Fenmyr as a fact with who to ask. One a card gave is no guess and is not tried.
import assert from 'node:assert';
import { arrivalClock } from '../src/kit/process/engine/arriveHours.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { matterLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilots } from './support/simPilots.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

// a request that one person checks in 2 hours and accepts or refuses, how many come in and what she can take on said by a
// card, loose enough that nobody waits; she works round the clock, as a card says, so that no request waits for the morning
const requests = (check: Record<string, unknown>): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    people: [
      {
        id: 'ana',
        name: 'Ana',
        handles: { cases: 10, per: 'day', cards: ['h'] },
        hours: { from: 0, to: 24, cards: ['h'] },
      },
    ],
    steps: [{ id: 'check', name: 'Check', by: 'ana', takes: 2, ...check }],
    ends: [
      { id: 'yes', name: 'Yes' },
      { id: 'no', name: 'No' },
    ],
    moves: [
      { id: 'm1', from: 'check', to: 'yes', choice: 'Accept' },
      { id: 'm2', from: 'check', to: 'no', choice: 'Reject' },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek: 3,
      weeks: 10,
      one: 'request',
      many: 'requests',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
  });

const c = checks();

await c.check('a step time nobody gave is tried at half and double, and only that time changes', () => {
  const flow = pilots();
  const detail = must(guessesOf(flow).find(t => t.key === 'takes:detail'));
  assert.deepStrictEqual([detail.lower?.value, detail.higher?.value], [24, 96], 'two days: half, and double');
  assert.deepStrictEqual(
    must(detail.higher).flow,
    {
      ...flow,
      arriving: arrivalClock(flow),
      steps: flow.steps.map(s => (s.id === 'detail' ? { ...s, takes: 96 } : s)),
    },
    'nothing else of the flow changes, so the same cases are made, at the same hours',
  );
  assert.ok(
    guessesOf(flow).every(t => t.key !== 'takes:triage'),
    'a step time a card gave is no guess, and is not tried',
  );
  const instant = guessesOf(requests({ takes: 0 })).find(t => t.key === 'takes:check');
  assert.deepStrictEqual([instant?.lower, instant?.higher], [undefined, undefined], 'no time has no half or double');
});

await c.check('one that moves the result is marked and said first, and sent with who to ask', () => {
  const timed = requests({});
  const got = must(guessAll(must(doneAll(timed))));
  assert.deepStrictEqual(
    got.effects.map(e => [e.key, e.matters, e.tried.map(t => Math.round(t.value * 100) / 100)]),
    [
      ['takes:check', true, [1, 4]],
      ['spread:check', false, [1.83, 11.26]],
      ['choice:check:Accept', false, [0.25, 0.75]],
      ['choice:check:Reject', false, [0.25, 0.75]],
      ['hours:', false, []],
    ],
    'the check is all a request waits for, so its time decides how long one takes, and nobody waits, so how far it varies moves it a little, not clearly',
  );
  assert.strictEqual(
    matterLine(timed, got),
    'If “Check” took 4 hours and not 2 hours, a typical request would take 1.9 hours longer.',
  );
  assert.deepStrictEqual(must(guessFacts(timed, got.effects)).guesses[0], {
    kind: 'takes',
    step: 'Check',
    who: 'Ana',
    hours: 2,
  });
  const said = must(guessAll(must(doneAll(requests({ takesSaid: { cards: ['t'] } })))));
  assert.ok(
    said.effects.every(e => e.key !== 'takes:check'),
    'with a card that gave it, it is not among them',
  );
});

c.done();
