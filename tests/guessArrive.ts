// When cases come in as a Simulate guess, with no app: a row of What this assumes that is a guess when no card says it, and is
// sent to the board as a question Fenmyr words; the office day it follows, listed whenever cases come in in it; and the number
// a change build is checked for, which comes off when no card or request gave it and is kept when the volume goes back
// without it. The panel tries the office day as any hour of any day, one way only, and says whether that moves the result.
// What a run does with it is tests/flowArrivals.ts.
import assert from 'node:assert';
import { assumptions, keyOf } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
const asRaw = (x: unknown): Raw =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x))
    : assert.fail('no file');

// the pilots flow, whose volume says it comes in in the office day, with `arrive` as given, and none when undefined
const withArrive = (arrive: unknown): Raw => {
  const raw = pilotsRaw();
  const volume = part(raw, 'volume');
  if (arrive === undefined) delete volume.arrive;
  else volume.arrive = arrive;
  return raw;
};
const rowOf = (raw: Raw, key: string) => must(assumedOf(readFlow(raw)).rows.find(r => r.key === key));
// every person says their own hours, so none follows the office day
const everyoneSays = (raw: Raw): Raw => {
  const people = raw.people;
  assert.ok(Array.isArray(people));
  for (const p of people) p.hours = { from: 0, to: 24, cards: ['hours'] };
  return raw;
};

await c.check(
  'a volume that says nothing of when its cases come in has a guess for it, after those in progress',
  () => {
    const flow = readFlow(withArrive(undefined));
    assert.deepEqual(
      assumptions(flow)
        .slice(0, 2)
        .map(a => [keyOf(a), a.guess]),
      [
        ['volume', false],
        ['arrive', true],
      ],
    );
    assert.deepStrictEqual(rowOf(withArrive(undefined), 'arrive'), {
      key: 'arrive',
      label: 'When they come in',
      value: 'in the office day, Monday to Friday',
      where: 'No card says when they come in, so in the office day',
      guess: true,
    });
    const effect = {
      key: 'arrive',
      guess: must(assumptions(flow).find(a => a.kind === 'arrive')),
      tried: [],
      matters: true,
    };
    assert.match(
      must(guessLine(flow, { end: null, headline: { kind: 'none', people: [] }, effects: [effect], together: [] })),
      /^This rests on \d+ guesses of \d+ numbers, such as when ideas come in \(in the office day\)\. A different answer could change it\.$/,
      'the one that moves the result most, when trying them says it is this',
    );
  },
);

await c.check('one a card or the request says is no guess, and has no box: a card changes it', () => {
  const said = rowOf(withArrive({ at: 'always', cards: ['queue'] }), 'arrive');
  assert.deepStrictEqual(
    [said.value, said.guess, said.where, 'edit' in said],
    ['at any hour of any day', false, 'From a card on the board', false],
  );
  const asked = rowOf(withArrive({ at: 'office', cards: [], source: 'request' }), 'arrive');
  assert.deepStrictEqual(
    [asked.value, asked.guess, asked.where],
    ['in the office day, Monday to Friday', false, 'You gave this in a request'],
  );
  const nobody = rowOf(withArrive({ at: 'always', cards: [] }), 'arrive');
  assert.deepStrictEqual(
    [nobody.value, nobody.guess],
    ['at any hour of any day', true],
    'with no card or source, it is a guess',
  );
});

await c.check('it is sent as a question Fenmyr words, and nothing else of it is read', () => {
  const flow = readFlow(withArrive(undefined));
  const tried = must(guessesOf(flow).find(t => t.key === 'arrive'));
  const facts = must(guessFacts(flow, [{ key: tried.key, guess: tried.guess, tried: [], matters: false }]));
  assert.deepStrictEqual(facts.guesses, [{ kind: 'arrive', at: 'office' }]);
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok', 'which Fenmyr reads');
  assert.equal(
    guessItem(read.set, must(read.set.guesses[0])),
    'When do ideas come in: only in the working day, or at any hour? Simulate guesses in the working day, Monday to Friday.',
  );
  assert.equal(readGuesses({ ...facts, guesses: [{ kind: 'arrive', at: 'always' }] }).kind, 'ok');
  for (const bad of [{ kind: 'arrive', at: 'noon' }, { kind: 'arrive' }, { kind: 'arrive', at: 1 }])
    assert.equal(readGuesses({ ...facts, guesses: [bad] }).kind, 'refused', JSON.stringify(bad));
});

// Legal's 2 hours of work in a 2-day review, with 6 contracts a week and no card that says when they come in
const legal = (arrive?: unknown): Raw => {
  const raw = contractsRaw(2, work(2));
  const volume = part(raw, 'volume');
  if (arrive === undefined) delete volume.arrive;
  else volume.arrive = arrive;
  return raw;
};
const arriveOf = (raw: Raw) => guessesOf(readFlow(raw)).find(t => t.key === 'arrive');

await c.check('the office day is tried as any hour of any day, higher only, on the same cases', () => {
  const flow = readFlow(legal());
  const tried = must(arriveOf(legal()));
  assert.deepStrictEqual([tried.lower, tried.higher?.value], [undefined, 168], 'one way, the 168 hours of a week');
  const higher = must(tried.higher).flow;
  assert.deepStrictEqual(
    [higher.volume?.arrive, flow.volume?.arrive],
    [{ at: 'always', cards: [] }, undefined],
    'the volume says any hour, and nothing else of the flow changed',
  );
  assert.deepStrictEqual({ ...higher, volume: flow.volume }, flow);
  const [was, now] = [madeCases(flow, 7), madeCases(higher, 7)];
  assert.strictEqual(now.length, was.length, 'the same contracts come in');
  assert.ok(
    now.some((m, i) => m.at !== was[i]?.at),
    'but not when',
  );
});

await c.check('the panel says whether any hour moves the result, in a line a person can read', () => {
  const flow = readFlow(legal());
  const done = must(doneAll(flow));
  const guessed = must(guessAll(done));
  const effect = must(guessed.effects.find(e => e.key === 'arrive'));
  assert.deepStrictEqual(
    effect.tried.map(w => [w.dir, w.value, w.tried.sure]),
    [['higher', 168, 'slower']],
  );
  assert.strictEqual(effect.matters, true);
  assert.strictEqual(effectLine(flow, effect), 'At any hour, a typical contract would take 14.5 hours longer.');
  assert.strictEqual(
    matterLine(flow, guessed),
    'If contracts came in at any hour and not in the office day, a typical contract would take 14.5 hours longer.',
    'the guess that moves it most, ahead of the hours Legal works',
  );
});

await c.check('one a card says, or already any hour, is not tried', () => {
  assert.strictEqual(arriveOf(legal({ at: 'office', cards: ['vol'] })), undefined, 'a card says the office day');
  assert.strictEqual(arriveOf(legal({ at: 'always', cards: ['vol'] })), undefined, 'a card says any hour');
  const any = must(arriveOf(legal({ at: 'always', cards: [] })));
  assert.deepStrictEqual(
    [any.lower, any.higher],
    [undefined, undefined],
    'any hour with no card is a guess, with no way to go',
  );
});

const NOTE = (id: string, title: string) => ({ id, type: 'note' as const, title });
const BOARD: BoardBrief = { v: 1, cards: [NOTE('intake', 'Ideas come in at 6 a week')] };
const ROUND: BoardBrief = { v: 1, cards: [...BOARD.cards, NOTE('round', 'They come in round the clock')] };
const build = (was: Raw, now: Raw, after: BoardBrief = BOARD, request = '') =>
  unasked({ board: BOARD, flow: was }, { board: after, flow: now }, request);
const OFFICE = { at: 'office', cards: ['intake'] };
const lines = (r: ReturnType<typeof build>) => r.parts.map(p => [p.part, p.id, p.kind, p.words]);

await c.check(
  'after a build, when they come in that no card or request gave comes off, and one a card gave stays',
  () => {
    const none = withArrive(undefined);
    const made = build(none, withArrive({ at: 'always', cards: [] }));
    assert.deepEqual(lines(made), [
      ['volume', '', 'made up', 'a number no card or request gave: when ideas come in, at any hour of any day'],
    ]);
    assert.deepEqual(made.flow, none, 'and the file is as it was');
    assert.deepEqual(
      build(none, withArrive({ at: 'always', cards: ['round'] }), ROUND).parts,
      [],
      'a new card says it',
    );
    const asked = withArrive({ at: 'always', cards: [], source: 'request' });
    assert.deepEqual(build(none, asked, BOARD, 'Cases come in round the clock').parts, [], 'the request says it');
    assert.equal(
      build(none, asked, BOARD, 'Cases come in in office hours').parts.length,
      1,
      'the other way it does not',
    );
    assert.equal(build(none, asked, BOARD, 'Add a reminder').parts.length, 1, 'nor does one that says nothing of it');
  },
);

await c.check('one that changed or went with its card as it was goes back, unless the request speaks of when', () => {
  const was = withArrive(OFFICE);
  const now = withArrive({ at: 'always', cards: ['intake'] });
  const r = build(was, now);
  assert.deepEqual(lines(r), [['volume', '', 'changed', 'when ideas come in, in the office day, Monday to Friday']]);
  assert.deepEqual(r.flow, was);
  assert.deepEqual(build(was, now, BOARD, 'Make it any time of day').parts, []);
  const gone = build(was, withArrive(undefined));
  assert.deepEqual(
    lines(gone).map(l => l.slice(0, 3)),
    [['volume', '', 'removed']],
  );
  assert.deepEqual(gone.flow, was);
});

await c.check('a volume put back keeps the number of when they come in that stays', () => {
  const was = withArrive(undefined);
  // the build moved how many come in with no card of its own that changed, and said they come in round the clock, which a new
  // card says
  const now = withArrive({ at: 'always', cards: ['round'] });
  Object.assign(part(now, 'volume'), { perWeek: 9 });
  const r = build(was, now, ROUND);
  assert.deepEqual(
    lines(r).map(l => l.slice(0, 3)),
    [['volume', '', 'changed']],
  );
  const kept = part(asRaw(r.flow), 'volume');
  assert.equal(kept.perWeek, 6, 'how many come in is as it was');
  assert.deepEqual(kept.arrive, { at: 'always', cards: ['round'] }, 'and when they come in stays');
});

// every person says their own hours and a card says cases come in in the office day, so nobody follows it but the cases
const officeOnly = (): Raw => everyoneSays(withArrive({ at: 'office', cards: ['intake'] }));

await c.check('the office day is listed whenever cases come in in it, so a person can see and set the hours', () => {
  const owned = readFlow(officeOnly());
  const office = assumptions(owned).filter(a => a.kind === 'hours' && a.id === '');
  assert.deepEqual(
    office.map(a => [a.kind === 'hours' && a.people, a.guess]),
    [[[], true]],
    'though nobody follows it',
  );
  const row = rowOf(officeOnly(), 'hours:');
  assert.deepStrictEqual(
    [row.label, row.value, row.where, row.guess, row.edit],
    [
      'The office day',
      'from 09:00 to 17:00',
      'No card says what hours the office day is',
      true,
      { kind: 'hours', person: '', name: 'The office day', from: 9, to: 17, office: true },
    ],
  );
  assert.ok(
    !assumptions(readFlow(everyoneSays(withArrive({ at: 'always', cards: ['round'] })))).some(
      a => a.kind === 'hours' && a.id === '',
    ),
    'but not when they come in at any hour',
  );
  assert.ok(
    !assumptions(readFlow(everyoneSays(withArrive(undefined)))).some(a => a.kind === 'hours' && a.id === ''),
    'nor when they come in in the hours of the first person, who says them',
  );
  const some = assumptions(readFlow(withArrive(undefined))).find(a => a.kind === 'hours' && a.id === '');
  assert.ok(
    some?.kind === 'hours' && some.people.length > 0,
    'and for those whose hours matter, it is theirs as before',
  );
});

await c.check(
  'the office day only cases follow is sent as a question, never tried, and has no line in the spec',
  () => {
    const flow = readFlow(officeOnly());
    const tried = must(guessesOf(flow).find(t => t.key === 'hours:'));
    assert.deepStrictEqual([tried.lower, tried.higher], [undefined, undefined], 'nobody’s hours to try');
    const facts = must(guessFacts(flow, [{ key: tried.key, guess: tried.guess, tried: [], matters: false }]));
    assert.deepStrictEqual(facts.guesses, [{ kind: 'hours', who: [], from: 9, to: 17 }]);
    const read = readGuesses(facts);
    assert.ok(read.kind === 'ok', 'which Fenmyr reads, or no guess would go on the board');
    assert.equal(
      guessItem(read.set, must(read.set.guesses[0])),
      'In what hours of the day do ideas come in, Monday to Friday? Simulate guesses 09:00 to 17:00.',
    );
    assert.equal(
      readGuesses({ ...facts, guesses: [{ kind: 'hours', from: 9, to: 17 }] }).kind,
      'refused',
      'a list is needed',
    );
    assert.ok(numberLines(flow).every(l => !/^\s*work\b/.test(l) && !l.includes('09:00 to 17:00')));
  },
);

c.done();
console.log('GUESS ARRIVE OK');
