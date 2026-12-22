// The guesses that move the result most, tried together as well as alone, with no app: the three biggest, each set the way
// that made a typical case take longest when tried alone and then the way that made it quickest, so a set of guesses that
// only matter together are said to. Here a claim waits 6 weeks for its papers, then some are sorted, and some of those go on
// to a reviewer who handles 6 a week, so an hour or two more of sorting and review is no clear difference to how long one
// takes. How many are sent on at each step is a guess (40% and 40%), so 3.2 a week reach the
// reviewer. Neither guess alone at its higher end (60%) sends more than 4.8 a week, which the reviewer keeps up with, but both
// at once send 7.2, and the reviewer's line grows.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { jointWays } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { jointName, matterLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const said = { cards: ['c'] };
const fixed = (hours: number) => ({ takes: hours, takesSaid: said, takesRange: { from: hours, to: hours, ...said } });

const claims = (): Flow =>
  readFlow({
    v: 1,
    name: 'Claims',
    people: [
      { id: 'clerk', name: 'Clerk', system: true },
      // round the clock, as a card says, so that the two shares are all that is guessed
      {
        id: 'rev',
        name: 'Reviewer',
        handles: { cases: 6, per: 'week', cards: ['h'] },
        hours: { from: 0, to: 24, cards: ['h'] },
      },
    ],
    steps: [
      { id: 'prep', name: 'Gather the papers', by: 'clerk', ...fixed(1008) },
      { id: 'sort', name: 'Sort', by: 'clerk', ...fixed(1) },
      { id: 'review', name: 'Review', by: 'rev', ...fixed(1) },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    moves: [
      { id: 'm1', from: 'prep', to: 'sort', choice: 'Unclear', share: { of: 0.4, cards: [] } },
      { id: 'm2', from: 'prep', to: 'done', choice: 'Clear' },
      { id: 'm3', from: 'sort', to: 'review', choice: 'Needs review', share: { of: 0.4, cards: [] } },
      { id: 'm4', from: 'sort', to: 'done', choice: 'Fine' },
      { id: 'm5', from: 'review', to: 'done' },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek: 20,
      weeks: 26,
      one: 'claim',
      many: 'claims',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
  });

const flow = claims();
const done = need(doneAll(flow));
const guessed = need(guessAll(done));

await c.check('alone, neither guess changes the result: nothing piles up either way', () => {
  assert.equal(sayOf(done).headline, 'Nothing piles up');
  assert.deepEqual(
    guessed.effects.map(e => [e.key, e.matters, e.tried.map(w => [w.dir, w.value, w.tried.queueMoved])]),
    [
      [
        'choice:prep:Unclear',
        false,
        [
          ['lower', 0.2, false],
          ['higher', 0.6, false],
        ],
      ],
      [
        'choice:sort:Needs review',
        false,
        [
          ['lower', 0.2, false],
          ['higher', 0.6, false],
        ],
      ],
      ['hours:', false, []],
    ],
  );
});

await c.check(
  'together at their higher ends the reviewer’s line grows, and the line beside the headline says so',
  () => {
    const slower = need(guessed.together.find(j => j.side === 'slower'));
    assert.deepEqual(
      slower.ways.map(w => [w.key, w.dir, w.value]),
      [
        ['choice:prep:Unclear', 'higher', 0.6],
        ['choice:sort:Needs review', 'higher', 0.6],
      ],
    );
    assert.deepEqual(
      [slower.matters, slower.tried.started, slower.tried.queue],
      [true, ['rev'], { kind: 'grows', people: ['rev'] }],
    );
    assert.equal(jointName(slower), 'The two biggest guesses together, at their slower ends');
    assert.equal(
      matterLine(flow, guessed),
      'No guess alone changed the result much, but together they could. If “Gather the papers” led to “Unclear” 60% of the time and “Sort” led to “Needs review” 60% of the time, claims would pile up in front of Reviewer.',
    );
    const quicker = need(guessed.together.find(j => j.side === 'quicker'));
    assert.equal(quicker.matters, false, 'fewer sent on piles up nowhere either');
  },
);

await c.check('of the choices at one step only the biggest is set, as they are one guess seen from each side', () => {
  const [unclear, review] = guessed.effects;
  assert.ok(unclear && review);
  const clear = { ...unclear, key: 'choice:prep:Clear' };
  assert.deepEqual(
    jointWays([unclear, clear, review], 'slower').map(w => w.key),
    ['choice:prep:Unclear', 'choice:sort:Needs review'],
  );
});

c.done();
console.log('GUESS TOGETHER OK');
