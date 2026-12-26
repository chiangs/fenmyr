// How far a step's time varies is one of the numbers a Simulate result rests on, with no app: a step with a single figure is
// given a modest spread nobody said, which is a guess, counted with the others, shown in Assumptions, tried narrower and
// wider on the same cases, said in words and put on the board as a question with who to ask. A range a card or the request
// gave is no guess, one nobody gave is, and a step that takes no time has none. A range skewed around the usual time is
// tried with each side scaled alike, and a step's time tried at half and at double takes its range with it.
import assert from 'node:assert';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { DEFAULT_SIGMA, evenly, rangeAt, ratioOf, sigmaOf } from '../src/kit/process/engine/timeRange.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

// a request that Ana, who is one person, checks in 2 hours and accepts or refuses, every number but how far the check varies
// said by a card, and busy enough that how much it varies moves how long a request waits; she works round the clock, as a
// card says, so that the spread is all that is guessed
const requests = (check: Record<string, unknown> = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    people: [{ id: 'ana', name: 'Ana', people: { count: 1, cards: ['p'] }, hours: { from: 0, to: 24, cards: ['h'] } }],
    steps: [
      { id: 'start', name: 'Start', by: 'ana', takes: 0, takesSaid: { cards: ['s'] } },
      {
        id: 'check',
        name: 'Check',
        by: 'ana',
        takes: 2,
        takesSaid: { cards: ['t'] },
        work: 2,
        workSaid: { cards: ['w'] },
        ...check,
      },
    ],
    ends: [
      { id: 'yes', name: 'Yes' },
      { id: 'no', name: 'No' },
    ],
    moves: [
      { id: 'm0', from: 'start', to: 'check' },
      { id: 'm1', from: 'check', to: 'yes', choice: 'Accept', share: { of: 0.5, cards: ['a'] } },
      { id: 'm2', from: 'check', to: 'no', choice: 'Reject' },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek: 70,
      weeks: 8,
      one: 'request',
      many: 'requests',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
  });

const c = checks();

await c.check('a single figure’s spread is a guess, and a range a card or the request gave is not', () => {
  const spread = (flow: Flow) => assumptions(flow).filter(a => a.kind === 'spread');
  const [one, ...rest] = spread(requests());
  assert.deepStrictEqual(rest, [], 'the start takes no time, so it has none');
  assert.ok(one?.kind === 'spread' && one.guess && !one.given && one.id === 'check');
  assert.ok(Math.abs(one.value.from - 2 * Math.exp(-1.2816 * DEFAULT_SIGMA)) < 1e-3);
  const card = spread(requests({ takesRange: { from: 1.5, to: 3, cards: ['r'] } }))[0];
  assert.deepStrictEqual(card && [card.guess, card.given, card.value], [false, true, { from: 1.5, to: 3 }]);
  const asked = spread(requests({ takesRange: { from: 1.5, to: 3, cards: [], source: 'request' } }))[0];
  assert.deepStrictEqual(asked && [asked.guess, asked.source], [false, 'request']);
  const nobody = spread(requests({ takesRange: { from: 1.5, to: 3, cards: [] } }))[0];
  assert.strictEqual(nobody?.guess, true, 'a range nobody gave');
});

await c.check('Assumptions shows it and counts it with the guesses', () => {
  const { rows, top } = assumedOf(requests());
  const row = must(rows.find(r => r.key === 'spread:check'));
  assert.deepStrictEqual(
    [row.label, row.value, row.where, row.guess],
    ['Check', '8 in 10 visits take 1.1 to 3.7 hours', 'No card says how much it varies, so it varies a little', true],
  );
  // the other is the office day, which nobody's hours follow and cases come in in
  assert.strictEqual(top, '2 of these 11 are guesses. The results are only as good as they are.');
  assert.strictEqual(
    guessLine(requests()),
    'This rests on 2 guesses of 11 numbers, such as how much Check varies (1.1 to 3.7 hours). A different number could change it.',
  );
  const said = assumedOf(requests({ takesRange: { from: 1.5, to: 3, cards: ['r'] } }));
  assert.strictEqual(said.top, '1 of these 11 is a guess. The results are only as good as it is.');
  assert.strictEqual(must(said.rows.find(r => r.key === 'spread:check')).value, '8 in 10 visits take 1.5 to 3 hours');
});

await c.check('it is tried narrower and wider, and nothing else of the flow changes', () => {
  const flow = requests();
  const t = must(guessesOf(flow).find(g => g.key === 'spread:check'));
  const ratio = ratioOf(evenly(DEFAULT_SIGMA));
  const [low, high] = [must(t.lower), must(t.higher)];
  assert.ok(Math.abs(low.value - Math.sqrt(ratio)) < 1e-5 && Math.abs(high.value - ratio ** 2) < 1e-4);
  const check = (f: Flow) => must(f.steps.find(s => s.id === 'check'));
  for (const [side, by] of [
    [low, 1 / 2],
    [high, 2],
  ] as const) {
    const { below, above } = sigmaOf(check(side.flow));
    assert.ok(
      Math.abs(below - DEFAULT_SIGMA * by) < 1e-6 && Math.abs(above - DEFAULT_SIGMA * by) < 1e-6,
      `${by} the σs`,
    );
  }
  const { takesRange: _, ...same } = check(high.flow);
  assert.deepStrictEqual(same, check(flow), 'only the range is new');
  assert.deepStrictEqual(high.flow.steps[0], flow.steps[0]);
  const fixed = requests({ takesRange: { from: 2, to: 2, cards: [] } });
  assert.deepStrictEqual(Object.keys(must(guessesOf(fixed).find(g => g.key === 'spread:check'))), ['key', 'guess']);
});

await c.check('a skewed range is tried narrower and wider at both ends, and keeps its skew', () => {
  // usually 2 hours, 8 in 10 between 1.5 and 6, a range nobody gave: each σ is halved and doubled, which is the ratio of
  // each end to the usual time at its square root and at its square
  const flow = requests({ takesRange: { from: 1.5, to: 6, cards: [] } });
  const t = must(guessesOf(flow).find(g => g.key === 'spread:check'));
  const range = (f: Flow) => must(must(f.steps.find(s => s.id === 'check')).takesRange);
  const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-4, `${what}: ${got}`);
  const [low, high] = [range(must(t.lower).flow), range(must(t.higher).flow)];
  near(low.from, 2 * Math.sqrt(1.5 / 2), 'narrower, the quickest');
  near(low.to, 2 * Math.sqrt(6 / 2), 'narrower, the slowest');
  near(high.from, 2 * (1.5 / 2) ** 2, 'wider, the quickest');
  near(high.to, 2 * (6 / 2) ** 2, 'wider, the slowest');
  // and it is said as it is tried, both ends moved, where one σ from the ratio of the ends would say 0.5 to 8 hours
  const effect = must(must(guessAll(must(doneAll(flow)))).effects.find(e => e.key === 'spread:check'));
  assert.match(must(effectLine(flow, effect)), /^At 1\.1 to 18 hours, /);
});

await c.check('a step’s time tried at half and at double takes its range with it', () => {
  const flow = requests({ takesSaid: { cards: [] }, takesRange: { from: 1.5, to: 6, cards: ['r'] } });
  const t = must(guessesOf(flow).find(g => g.key === 'takes:check'));
  const check = (f: Flow) => must(f.steps.find(s => s.id === 'check'));
  assert.deepStrictEqual(
    [check(must(t.lower).flow).takes, check(must(t.lower).flow).takesRange],
    [1, { from: 0.75, to: 3, cards: ['r'] }],
  );
  assert.deepStrictEqual(check(must(t.higher).flow).takesRange, { from: 3, to: 12, cards: ['r'] });
  const sigmas = sigmaOf(check(flow));
  for (const side of [must(t.lower), must(t.higher)]) {
    const got = sigmaOf(check(side.flow));
    assert.ok(Math.abs(got.below - sigmas.below) < 1e-12 && Math.abs(got.above - sigmas.above) < 1e-12, 'the same σs');
  }
});

await c.check('a busy step’s spread moves the wait, and is said and sent like the other guesses', () => {
  const flow = requests();
  const got = must(guessAll(must(doneAll(flow))));
  const effect = must(got.effects[0]);
  assert.strictEqual(effect.key, 'spread:check', 'Ana is busy, so how much the check varies moves the wait most');
  assert.strictEqual(effect.matters, true);
  assert.match(must(matterLine(flow, got)), /^If “Check” took 0\.6 to 6\.7 hours and not 1\.1 to 3\.7 hours, /);
  assert.match(must(effectLine(flow, effect)), /^At 0\.6 to 6\.7 hours, /);
  const facts = must(guessFacts(flow, got.effects));
  assert.deepStrictEqual(facts.guesses[0], { kind: 'spread', step: 'Check', who: 'Ana', from: 1.092, to: 3.664 });
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok');
  assert.strictEqual(
    guessItem(read.set, must(read.set.guesses[0])),
    'Ana: how long does “Check” take at the quickest and the slowest? Simulate guesses 1.1 to 3.7 hours.',
  );
  // a step that usually takes 2 days is asked about in days, as What this assumes says it, and not from hours to days
  const [from, to] = Object.values(rangeAt(48, evenly(DEFAULT_SIGMA))).map(h => Math.round(h * 1000) / 1000);
  const days = readGuesses({ ...facts, guesses: [{ kind: 'spread', step: 'Fix', from, to }] });
  assert.ok(days.kind === 'ok');
  assert.strictEqual(
    guessItem(days.set, must(days.set.guesses[0])),
    'How long does “Fix” take at the quickest and the slowest? Simulate guesses 1.1 to 3.7 days.',
  );
  const backwards = { ...facts, guesses: [{ kind: 'spread', step: 'Check', from: 4, to: 2 }] };
  assert.strictEqual(readGuesses(backwards).kind, 'refused', 'a quickest above the slowest is no guess');
});

c.done();
