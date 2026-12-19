// How many cases are in progress as a run starts (the volume's "inProgress", flow.ts), as a number of its own: what parseFlow
// refuses, a row of Assumptions that is a guess when nobody said it, tried at half and double, sent to the board as a question
// Fenmyr words, said in the spec, taken off after a build when no card or request gave it, and the sentence that tells the
// builder how to write it. How a run uses it is in tests/simWarmUp.ts. No app runs.
import assert from 'node:assert';
import { NUMBERS } from '../src/host/processNumbers.ts';
import { assumptions, keyOf } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
const withGoing = (inProgress: unknown): Raw => {
  const raw = pilotsRaw();
  part(raw, 'volume').inProgress = inProgress;
  return raw;
};

await c.check('a count from 1 up, whole, with its cards, and anything else is refused with what to write', () => {
  const read = readFlow(withGoing({ count: 20, cards: ['queue'] }));
  assert.deepEqual(read.volume?.inProgress, { count: 20, cards: ['queue'] });
  for (const bad of [{ count: 0 }, { count: 2.5 }, { count: 1e6 }, 20, { cards: [] }]) {
    const got = parseFlow(withGoing(bad));
    assert.ok(got.kind === 'bad', JSON.stringify(bad));
    assert.match(got.errors.join('\n'), /volume\.inProgress: must be \{"count": n\} with n a whole number from 1 to /);
  }
});

await c.check('it is a row of Assumptions after the volume, a guess when no card says it', () => {
  const said = readFlow(withGoing({ count: 20, cards: ['queue'] }));
  assert.deepEqual(
    assumptions(said)
      .slice(0, 2)
      .map(a => [keyOf(a), a.guess]),
    [
      ['volume', false],
      ['inProgress', false],
    ],
  );
  const guessed = readFlow(withGoing({ count: 20, cards: [] }));
  const row = must(assumedOf(guessed).rows.find(r => r.label === 'Already in progress as it starts'));
  assert.deepEqual([row.value, row.guess, row.where], ['20 ideas', true, 'No card says how many are in progress']);
});

await c.check('one nobody said is tried at half and double, and sent as a question Fenmyr words', () => {
  const flow = readFlow(withGoing({ count: 20, cards: [] }));
  const tried = must(guessesOf(flow).find(t => t.key === 'inProgress'));
  assert.deepEqual([tried.lower?.value, tried.higher?.value], [10, 40]);
  assert.deepEqual(tried.higher?.flow.volume?.inProgress, { count: 40, cards: [] });
  assert.equal(tried.higher?.flow.volume?.perWeek, 6, 'and how many come in is as it was');
  const one = readFlow(withGoing({ count: 1, cards: [] }));
  assert.deepEqual(
    [must(guessesOf(one).find(t => t.key === 'inProgress')).lower?.value],
    [undefined],
    'never fewer than 1, and a way that changes nothing is left out',
  );
  const facts = must(guessFacts(flow, [{ key: tried.key, guess: tried.guess, tried: [], matters: false }]));
  assert.deepEqual(facts.guesses, [{ kind: 'inProgress', count: 20 }]);
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok', 'which Fenmyr reads');
  assert.equal(
    guessItem(read.set, must(read.set.guesses[0])),
    'How many ideas are in progress at any one time? Simulate guesses 20 ideas.',
  );
  assert.equal(readGuesses({ ...facts, guesses: [{ kind: 'inProgress', count: 0 }] }).kind, 'refused');
});

await c.check('the spec says it after how many come in', () => {
  const flow = readFlow(withGoing({ count: 20, cards: ['queue'] }));
  assert.deepEqual(numberLines(flow).slice(0, 2), [
    '6 ideas a week for 26 weeks.',
    '20 ideas in progress as it starts.',
  ]);
});

await c.check('after a build, one no card or request gave comes off, and one a card gave stays', () => {
  const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
  const board: BoardBrief = { v: 1, cards: [note('intake', 'Ideas come in at 6 a week')] };
  const queue: BoardBrief = { v: 1, cards: [...board.cards, note('queue', 'About 20 ideas are in progress')] };
  const build = (flow: Raw, after: BoardBrief, request = '') =>
    unasked({ board, flow: pilotsRaw() }, { board: after, flow }, request);
  assert.deepEqual(build(withGoing({ count: 20, cards: ['queue'] }), queue).parts, [], 'a new card says it');
  const madeUp = build(withGoing({ count: 20, cards: [] }), board);
  assert.deepEqual(
    madeUp.parts.map(p => [p.part, p.kind, p.words]),
    [['volume', 'made up', 'a number no card or request gave: how many ideas are in progress as it starts, 20 ideas']],
  );
  assert.deepEqual(madeUp.flow, pilotsRaw(), 'and the file is as it was');
  const asked = withGoing({ count: 20, cards: [], source: 'request' });
  assert.deepEqual(build(asked, board, 'About 20 are in progress at any time').parts, [], 'the request says it');
});

await c.check('the builder is told how to write it', () => {
  assert.ok(
    NUMBERS.includes(
      'How many are under way at once ("about 20 in progress at any time") is the volume\'s "inProgress": {"count": 20, "cards": [the card\'s id]}.',
    ),
  );
});

c.done();
console.log('FLOW IN PROGRESS OK');
