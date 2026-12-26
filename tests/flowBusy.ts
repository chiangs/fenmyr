// A volume's busy periods (flow.ts), beyond how cases come in in them (tests/flowArrivals.ts): each is a number of its own in
// Assumptions, a guess when nobody said it, tried at half and double like a volume, sent to the board as a question Fenmyr
// words, said in the spec and in what changed between two versions, and taken off after a build when no card or request gave
// it, as every number is. No app runs.
import assert from 'node:assert';
import { assumptions, keyOf } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();

const MARCH = { fromWeek: 9, toWeek: 13, perWeek: 12, cards: ['march'] };
const withBusy = (...busy: Raw[]): Raw => {
  const raw = pilotsRaw();
  part(raw, 'volume').busy = busy;
  return raw;
};
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');

await c.check('each busy period is a row of Assumptions after the volume, and one nobody said is a guess', () => {
  const said = readFlow(withBusy(MARCH, { fromWeek: 20, toWeek: 20, perWeek: 0, cards: [] }));
  const listed = assumptions(said).slice(0, 3);
  assert.deepEqual(
    listed.map(a => [keyOf(a), a.guess]),
    [
      ['volume', false],
      ['busy:9', false],
      ['busy:20', true],
    ],
  );
  const rows = assumedOf(said).rows.slice(1, 3);
  assert.deepEqual(
    rows.map(r => [r.label, r.value, r.guess, r.edit]),
    [
      ['How many come in, weeks 9 to 13', '12 ideas a week', false, undefined],
      ['How many come in, week 20', '0 ideas a week', true, undefined],
    ],
  );
  assert.equal(rows[1]?.where, 'No card says how many come in then');
  assert.match(
    must(guessLine(said)),
    /^This rests on 11 guesses of 27 numbers, such as how much Review it for legal varies \(13\.1 to 44 hours\)\./,
  );
});

await c.check('a busy period nobody said is tried at half and double, and sent as a question Fenmyr words', () => {
  const flow = readFlow(withBusy({ fromWeek: 9, toWeek: 13, perWeek: 12, cards: [] }));
  const tried = must(guessesOf(flow).find(t => t.key === 'busy:9'));
  assert.deepEqual([tried.lower?.value, tried.higher?.value], [6, 24]);
  assert.deepEqual(tried.higher?.flow.volume?.busy, [{ fromWeek: 9, toWeek: 13, perWeek: 24, cards: [] }]);
  assert.equal(tried.higher?.flow.volume?.perWeek, 6, 'and the volume’s own rate is as it was');
  const facts = must(guessFacts(flow, [{ key: tried.key, guess: tried.guess, tried: [], matters: false }]));
  assert.deepEqual(facts.guesses, [{ kind: 'busy', fromWeek: 9, toWeek: 13, perWeek: 12 }]);
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok', 'which Fenmyr reads');
  assert.equal(
    guessItem(read.set, must(read.set.guesses[0])),
    'How many ideas come in a week during weeks 9 to 13? Simulate guesses 12 ideas a week.',
  );
  assert.equal(
    readGuesses({ ...facts, guesses: [{ kind: 'busy', fromWeek: 9, toWeek: 8, perWeek: 1 }] }).kind,
    'refused',
  );
});

await c.check('the spec says each busy period, and what changed says when one came or went', () => {
  const was = readFlow(pilotsRaw());
  const now = readFlow(withBusy(MARCH));
  assert.deepEqual(numberLines(now).slice(0, 2), ['6 ideas a week for 26 weeks.', '12 ideas a week in weeks 9 to 13.']);
  assert.ok(
    changeLines(was, now).includes(
      'The volume is now 6 ideas a week for 26 weeks, and 12 ideas a week in weeks 9 to 13 (was 6 ideas a week for 26 weeks).',
    ),
    changeLines(was, now).join('\n'),
  );
});

await c.check('after a build, a busy period no card or request gave comes off, and one a card gave stays', () => {
  const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
  const board: BoardBrief = { v: 1, cards: [note('intake', 'Ideas come in at 6 a week')] };
  const march: BoardBrief = { v: 1, cards: [...board.cards, note('march', 'Twice as many come in in March')] };
  const build = (flow: Raw, after: BoardBrief, request = '') =>
    unasked({ board, flow: pilotsRaw() }, { board: after, flow }, request);
  assert.deepEqual(build(withBusy(MARCH), march).parts, [], 'a new card says it');
  const madeUp = build(withBusy({ fromWeek: 9, toWeek: 13, perWeek: 12, cards: [] }), board);
  assert.deepEqual(
    madeUp.parts.map(p => [p.part, p.kind, p.words]),
    [
      [
        'volume',
        'made up',
        'a number no card or request gave: how many ideas come in, 12 ideas a week in weeks 9 to 13',
      ],
    ],
  );
  assert.deepEqual(madeUp.flow, pilotsRaw(), 'and the file is as it was');
  const asked = withBusy({ fromWeek: 9, toWeek: 13, perWeek: 12, cards: [], source: 'request' });
  assert.deepEqual(build(asked, board, 'Weeks 9 to 13 are busy, at 12 a week').parts, [], 'the request says it');
});

c.done();
