// No limit as a Simulate guess, with no app. The main path is the steps at least half of a run's cases start, and someone with
// no limit who does a step on it that takes time is a guess: counted, tried with a limit of the busiest week the runs show,
// marked when that moves the result, said in words and sent with who to ask and the steps they do. Someone only off the main
// path, a system, and someone whose only step there takes no time keep no limit and no guess.
import assert from 'node:assert';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { busiestWeeks, guessesOf } from '../src/kit/process/engine/guesses.ts';
import { mainPath } from '../src/kit/process/engine/mainPath.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf, guessLine } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { noLimits, personOf, pilots, stepOf } from './support/simPilots.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

// a request that Ana checks in 8 hours, every time, and accepts or refuses half the time each, every number said by a card but
// what she can take on; she works round the clock, as a card says, so that a limit tried is one of how many and not of when
const ANA = { id: 'ana', name: 'Ana', hours: { from: 0, to: 24, cards: ['h'] } };
const requests = (more: Raw = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    people: [ANA],
    steps: [
      {
        id: 'check',
        name: 'Check',
        by: 'ana',
        takes: 8,
        takesSaid: { cards: ['t'] },
        takesRange: { from: 8, to: 8, cards: ['t'] },
      },
    ],
    ends: [
      { id: 'yes', name: 'Yes' },
      { id: 'no', name: 'No' },
    ],
    moves: [
      { id: 'm1', from: 'check', to: 'yes', choice: 'Accept', share: { of: 0.5, cards: ['s'] } },
      { id: 'm2', from: 'check', to: 'no', choice: 'Reject', share: { of: 0.5, cards: ['s'] } },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: { perWeek: 3, weeks: 10, one: 'request', many: 'requests', cards: ['v'] },
    ...more,
  });

// each person with no limit, whether it is a guess, and the steps on the main path that make it one
const free = (flow: Flow) => assumptions(flow).flatMap(a => (a.kind === 'nolimit' ? [[a.id, a.guess, a.steps]] : []));

const c = checks();

await c.check('the main path is the steps at least half of the cases start', () => {
  const flow = pilots();
  assert.deepStrictEqual(
    [...mainPath(flow)].toSorted(),
    ['assessment', 'decide', 'legal', 'security', 'triage'],
    'about two in three ideas pass triage, most of those the assessment, and about a third are ever sent back for detail',
  );
  assert.strictEqual(mainPath(flow), mainPath(flow), 'kept for the flow');
  const { volume: _none, ...still } = flow;
  assert.deepStrictEqual([...mainPath(still)], [], 'a flow with no volume makes no cases, so has none');
});

await c.check(
  'no limit is a guess for someone who does a step on the main path that takes time, and nobody else',
  () => {
    assert.deepStrictEqual(free(pilots(noLimits)), [
      ['triage', true, ['triage']],
      ['owner', false, []],
      ['assessors', true, ['assessment']],
      ['security', true, ['security']],
      ['legal', true, ['legal']],
      ['board', true, ['decide']],
    ]);
    const system = pilots(raw => {
      noLimits(raw);
      personOf(raw, 'legal').system = true;
      stepOf(raw, 'decide').takes = 0;
    });
    assert.deepStrictEqual(
      free(system).filter(([id]) => id === 'legal' || id === 'board'),
      [
        ['legal', false, []],
        ['board', false, []],
      ],
      'a system, and a step that takes no time, leave nothing waiting',
    );
    const counted = assumedOf(pilots(noLimits));
    // six of the guesses are how far each step that takes time varies
    assert.strictEqual(counted.top, '14 of these 23 are guesses. The results are only as good as they are.');
    assert.strictEqual(counted.nolimit, 'No limit: Idea owner', 'who is off it is listed at the end, as before');
    assert.strictEqual(
      guessLine(requests()),
      'This rests on 1 guess of 6 numbers: what Ana can take on (no limit). A different number could change it.',
    );
    const given = requests({ people: [{ ...ANA, handles: { cases: 5, per: 'week', cards: ['h'] } }] });
    assert.strictEqual(
      guessLine(given),
      'None of the 7 numbers this rests on is a guess.',
      'a limit a card gives is none',
    );
  },
);

await c.check(
  'it is tried with a limit of the busiest week the runs show, lower only, and nothing else changes',
  () => {
    const flow = requests();
    const done = must(doneAll(flow));
    const busiest = busiestWeeks(flow, done.results.slice(0, 20));
    assert.deepStrictEqual(
      [...busiest],
      [['ana', 7]],
      'at 3 a week, the busiest of the 20 runs’ 200 weeks brings Ana 7',
    );
    assert.deepStrictEqual(
      guessesOf(flow).map(t => [t.key, t.lower, t.higher]),
      [['limit:ana', undefined, undefined]],
      'with no runs to read it has nothing to be tried at',
    );
    const [tried] = guessesOf(flow, busiest);
    assert.deepStrictEqual([tried?.lower?.value, tried?.higher], [7, undefined]);
    assert.deepStrictEqual(must(tried?.lower).flow, {
      ...flow,
      people: [{ ...must(flow.people[0]), handles: { cases: 7, per: 'week', cards: [] } }],
    });
    const off = pilots(noLimits);
    assert.ok(
      guessesOf(off, busiestWeeks(off, must(doneAll(off)).results.slice(0, 20))).every(t => t.key !== 'limit:owner'),
      'someone off the main path is no guess, so is not tried',
    );
  },
);

await c.check('when it moves the result it is marked, said, and sent with who to ask and the steps they do', () => {
  // at 3 a week the busiest week is so far above the rest that a limit of it moves nothing clearly, and at 10 it does
  const quiet = requests();
  assert.deepStrictEqual(
    must(guessAll(must(doneAll(quiet)))).effects.map(e => [e.key, e.matters, e.tried.map(t => [t.dir, t.value])]),
    [['limit:ana', false, [['lower', 7]]]],
  );
  const flow = requests({ volume: { perWeek: 10, weeks: 10, one: 'request', many: 'requests', cards: ['v'] } });
  const got = must(guessAll(must(doneAll(flow))));
  assert.deepStrictEqual(
    got.effects.map(e => [e.key, e.matters, e.tried.map(t => [t.dir, t.value])]),
    [['limit:ana', true, [['lower', 18]]]],
  );
  assert.strictEqual(
    matterLine(flow, got),
    'If Ana handled at most 18 a week and not as many as came, a typical request would take 0.9 hours longer.',
  );
  assert.strictEqual(
    effectLine(flow, must(got.effects[0])),
    'At 18 a week, a typical request would take 0.9 hours longer.',
  );
  const facts = must(guessFacts(flow, got.effects));
  assert.deepStrictEqual(facts.guesses, [{ kind: 'nolimit', who: 'Ana', steps: ['Check'] }]);
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok', 'which Fenmyr reads');
  assert.strictEqual(
    guessItem(read.set, must(read.set.guesses[0])),
    'Ana: how many requests can be taken on in a week, or how many people do “Check”? Simulate guesses no limit.',
  );
});

c.done();
