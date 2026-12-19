// The words Simulate gives each kind of guess and each thing trying one can do (src/kit/process/views/guessWords.ts), with
// no app: what a guess is of, said with the number it was tried at and the one the flow has, and what that did to the
// result, whether a line stopped or started growing, both, or a typical case took clearly more or less time, or no clear
// difference.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import type { Effect, Guessed, Tried } from '../src/kit/process/views/guessMoves.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import type { Queue } from '../src/kit/process/views/headQueue.ts';
import { checks } from './support/checks.ts';
import type { Raw } from './support/simFlow.ts';
import { fixedTimes, part, personOf, pilots } from './support/simPilots.ts';

const c = checks();
const fixed = (edit: (raw: Raw) => void) => pilots(raw => edit(fixedTimes(raw)));
const guess = (f: Flow, key: string) => guessesOf(f).find(t => t.key === key) ?? assert.fail(`no guess ${key}`);

// the words for each kind of guess and each thing a way of trying one can do, from what was tried put together
await c.check('every kind of guess says what it is of, and each kind of result says what it does', () => {
  const many = fixed(raw => {
    Object.assign(part(raw, 'volume'), { cards: [] });
    personOf(raw, 'legal').handles = { cases: 3, per: 'week', cards: [] };
    personOf(raw, 'board').meets = { everyWeeks: 4, upTo: 10, cards: [] };
  });
  const headline: Queue = { kind: 'grows', people: ['legal'] };
  const same = { runs: 100, started: [], stopped: [], queue: headline, queueMoved: false };
  const effectAt = (key: string, value: number, tried: Tried) => {
    const t = guess(many, key);
    const e: Effect = { key, guess: t.guess, tried: [{ dir: 'higher', value, tried }], matters: true };
    return { e, g: { end: null, headline, effects: [e], together: [] } satisfies Guessed };
  };
  const moved = (started: string[], stopped: string[], queue: Queue): Tried => ({
    ...{ runs: 100, started, stopped, queue },
    ...{ queueMoved: true, sure: 'same' },
  });
  const gone = moved([], ['legal'], { kind: 'none', people: [] });
  const faster: Tried = { ...same, sure: 'faster', saved: 168 * 6, was: 168 * 10 };
  const both = moved(['board'], ['legal'], { kind: 'grows', people: ['board'] });
  const lines = [
    [
      effectAt('volume', 12, gone),
      'If ideas came in 12 a week and not 6, ideas would no longer pile up in front of Legal.',
    ],
    [
      effectAt('limit:legal', 6, faster),
      'If Legal handled 6 a week and not 3, a typical idea would take 6 weeks less.',
    ],
    [
      effectAt('limit:board', 20, both),
      'If Governance board took up to 20 at a meeting and not 10, ideas would pile up in front of Governance board, and no longer in front of Legal.',
    ],
  ] as const;
  for (const [{ g }, words] of lines) assert.strictEqual(matterLine(many, g), words);
  const also = moved(['board'], [], { kind: 'grows', people: ['legal', 'board'] });
  assert.strictEqual(
    effectLine(many, effectAt('limit:legal', 6, also).e),
    'At 6 a week, ideas would also pile up in front of Governance board.',
  );
  const slower: Tried = { ...same, sure: 'slower', saved: -50, was: 168 * 10 };
  assert.strictEqual(
    effectLine(many, effectAt('limit:legal', 6, slower).e),
    'At 6 a week, a typical idea would take 2.1 days longer.',
  );
  // a time the pairs don't call clearly faster or slower is no difference, however the middle pair reads
  const hair: Tried = { ...same, sure: 'same', saved: 2, was: 168 * 10 };
  assert.strictEqual(
    effectLine(many, effectAt('limit:legal', 6, hair).e),
    'At 6 a week, it would make no clear difference to how long ideas take.',
  );
});

c.done();
console.log('GUESS WORDS OK');
