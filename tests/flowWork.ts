// A step's work and a role's people as flow.json writes them and as Simulate assumes them, with no app. A role has one of
// handles, meets and people, which the parsed type holds and parseFlow says when a flow gives two. Work is at most the step's
// time and says who gave it as the time does, and one nobody gave is a guess. A step of a role with people that has no work
// keeps one of them busy for all of its time, which is a guess too (the owner's decision B on #974): it counts among the
// guesses, has a row in Assumptions, is tried, is said in "which guesses matter" and goes on the board as a question. Work of
// 0 that a card gives is a wait and no guess.
import assert from 'node:assert';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow, Person } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

type Raw = Record<string, unknown>;
// requests that one person checks and accepts or refuses, how many come in said by a card, and the check always 8 hours, as
// its card says, so that nothing but the work and the people is a guess; `desk` and `check` are what the test gives the
// person and the step
const raw = (desk: Raw, check: Raw): Raw => ({
  v: 1,
  name: 'Requests',
  people: [{ id: 'ana', name: 'Ana', ...desk }],
  steps: [
    {
      id: 'check',
      name: 'Check',
      by: 'ana',
      takes: 8,
      takesSaid: { cards: ['t'] },
      takesRange: { from: 8, to: 8, cards: ['t'] },
      ...check,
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
  volume: {
    perWeek: 12,
    weeks: 10,
    one: 'request',
    many: 'requests',
    cards: ['v'],
    arrive: { at: 'office', cards: ['v'] },
  },
});
const one = { people: { count: 1, cards: ['p'] } };
const requests = (desk: Raw, check: Raw = {}): Flow => readFlow(raw(desk, check));
const errors = (desk: Raw, check: Raw = {}): string[] => {
  const p = parseFlow(raw(desk, check));
  return p.kind === 'bad' ? p.errors : [];
};
const work = (flow: Flow) => assumptions(flow).filter(a => a.kind === 'work');

const c = checks();

await c.check('a role’s people read, and a role that gives two of handles, meets and people is refused', () => {
  assert.deepStrictEqual(requests(one).people[0]?.people, { count: 1, cards: ['p'] });
  assert.deepStrictEqual(requests({ people: { count: 3, source: 'request' } }).people[0]?.people, {
    count: 3,
    cards: [],
    source: 'request',
  });
  const both =
    'people.ana: handles and people are both set: a role takes so many cases a day or a week (handles), meets now and then (meets) or has so many people (people), so keep one';
  assert.deepStrictEqual(errors({ ...one, handles: { cases: 3, per: 'day' } }), [both]);
  assert.match(
    errors({ ...one, handles: { cases: 3, per: 'day' }, meets: { everyWeeks: 4, upTo: 2 } })[0] ?? '',
    /^people\.ana: handles and meets and people are all set: /,
  );
  for (const count of [0, 1.5, '2', 1001])
    assert.deepStrictEqual(errors({ people: { count } }), [
      'people.ana: people.count must be a whole number from 1 to 1000: how many people the role has',
    ]);
  assert.deepStrictEqual(errors({ people: 2 }), [
    'people.ana: people must be an object, such as {"count": 2}, or left out when nobody said how many people the role has',
  ]);
  // what the parsed type holds: a role with two of them can't be written
  const ana = must(requests(one).people[0]);
  // @ts-expect-error a role has one of handles, meets and people, never two
  const two: Person = { ...ana, handles: { cases: 3, per: 'day', cards: [] } };
  assert.ok(two, 'the type refuses the line above, and parseFlow never makes one like it');
});

await c.check(
  'a step’s work reads with who gave it, is at most its time, and a flow without it reads as it did',
  () => {
    const step = (check: Raw) => requests(one, check).steps[0];
    assert.deepStrictEqual(
      [step({ work: 2, workSaid: { cards: ['w'] } })?.work, step({ work: 2, workSaid: { cards: ['w'] } })?.workSaid],
      [2, { cards: ['w'] }],
    );
    assert.equal(step({ work: 8 })?.work, 8, 'all of its time');
    assert.equal(step({ work: 0 })?.work, 0, 'none of it: a wait');
    const plain = must(step({}));
    assert.ok(!('work' in plain) && !('workSaid' in plain), 'no work, and no key for it');
    assert.deepStrictEqual(errors(one, { work: 9 }), [
      'steps.check: work is 9 hours and takes is 8: work is the part of takes someone is busy for, so at most takes',
    ]);
    for (const bad of [-1, '2'])
      assert.deepStrictEqual(errors(one, { work: bad }), [
        'steps.check: work must be a number of hours from 0: how much of the step someone is busy for (0 for a wait)',
      ]);
    assert.deepStrictEqual(errors(one, { workSaid: { cards: ['w'] } }), [
      'steps.check: workSaid says who gave the work, and the step has no "work": give it one, or take workSaid off',
    ]);
    assert.deepStrictEqual(errors(one, { work: 2, workSaid: 'w' }), [
      'steps.check: workSaid must be an object, such as {"cards": ["n7"]}, or left out when no card or request gives the work',
    ]);
  },
);

await c.check('work nobody gave is a guess, and so is a step of a role with people that has none (decision B)', () => {
  const said = { cards: ['w'] };
  const of = (desk: Raw, check: Raw) => work(requests(desk, check)).map(a => [a.value, a.guess, a.whole]);
  assert.deepStrictEqual(of(one, {}), [[8, true, true]], 'none: busy for all 8 hours, a guess');
  assert.deepStrictEqual(of(one, { work: 2 }), [[2, true, false]], 'work no card gave');
  assert.deepStrictEqual(of(one, { work: 2, workSaid: said }), [[2, false, false]], 'work a card gave');
  assert.deepStrictEqual(of(one, { work: 0, workSaid: said }), [[0, false, false]], 'a wait a card says is a wait');
  assert.deepStrictEqual(
    of(one, { work: 2, workSaid: { cards: [], source: 'request' } }),
    [[2, false, false]],
    'one the person gave in a request',
  );
  assert.deepStrictEqual(of(one, { takes: 0 }), [], 'a step that takes no time keeps nobody busy');
  const limit = { handles: { cases: 10, per: 'day', cards: ['h'] } };
  assert.deepStrictEqual(of(limit, {}), [], 'with no people, a step without work assumes none');
  assert.deepStrictEqual(of(limit, { work: 2 }), [[2, true, false]], 'and work it has is still a number of the flow');
  const people = (desk: Raw) => assumptions(requests(desk)).filter(a => a.kind === 'people');
  assert.deepStrictEqual(
    people({ people: { count: 2 } }).map(a => [a.value.count, a.guess]),
    [[2, true]],
  );
  assert.deepStrictEqual(
    people(one).map(a => [a.value.count, a.guess]),
    [[1, false]],
  );
});

await c.check('Assumptions has a row for each, counted among the guesses, and the spec names them', () => {
  const flow = requests({ people: { count: 2 } });
  const { top, rows } = assumedOf(flow);
  assert.deepStrictEqual(
    rows.filter(r => r.key === 'work:check' || r.key === 'limit:ana').map(r => [r.label, r.value, r.where, r.guess]),
    [
      ['Check', 'all of it', 'No card says how much of it is work, so someone is busy for all of its 8 hours', true],
      ['Ana', 'has 2 people', 'No card says how many people they are', true],
    ],
  );
  assert.strictEqual(top, '3 of these 9 are guesses. The results are only as good as they are.');
  assert.strictEqual(
    guessLine(flow),
    'This rests on 3 guesses of 9 numbers, such as how much of Check is work (all of its 8 hours). A different number could change it.',
  );
  const wait = requests(one, { work: 0, workSaid: { cards: ['w'] } });
  assert.deepStrictEqual(
    assumedOf(wait).rows.flatMap(r => (r.key === 'work:check' ? [[r.value, r.guess]] : [])),
    [['no work', false]],
  );
  assert.deepStrictEqual(numberLines(flow).slice(-3), [
    'Ana has 2 people (a guess).',
    'Check is 1 day of work (a guess).',
    'Ana works 09:00 to 17:00 (a guess).',
  ]);
  // Ana's only step is a wait, which begins at once and runs on the clock, so her hours are no number of this flow
  assert.deepStrictEqual(numberLines(wait).slice(-2), ['Ana has 1 person.', 'Check is no work.']);
});

await c.check('the guesses are tried: work at half and no more than the time, people at half and double', () => {
  const flow = requests({ people: { count: 2 } }, { work: 3 });
  const tried = guessesOf(flow).map(t => [t.key, t.lower?.value, t.higher?.value]);
  assert.deepStrictEqual(tried, [
    ['work:check', 1.5, 6],
    ['limit:ana', 1, 4],
    ['hours:', 6, 10],
  ]);
  const whole = guessesOf(requests(one)).find(t => t.key === 'work:check');
  assert.deepStrictEqual([whole?.lower?.value, whole?.higher], [4, undefined], 'all of its time can only be less');
  const held = must(whole?.lower).flow.steps;
  assert.deepStrictEqual(
    held.map(s => [s.hold, s.work, s.takes]),
    [[0.5, undefined, 8]],
    'tried by holding Ana for half of it, its time as it was and no work written, and nothing else changes',
  );
  const nobody = requests({ handles: { cases: 10, per: 'day', cards: ['h'] } }, { work: 2 });
  const idle = must(guessesOf(nobody).find(t => t.key === 'work:check'));
  assert.deepStrictEqual(
    [idle.lower?.value, idle.higher?.value],
    [1, 4],
    'work keeps nobody busy here, but it is done in working hours, so it can make the step end later and is tried',
  );
});

await c.check('which guesses matter says the work, and it goes on the board as a question for whoever does it', () => {
  // 12 requests a week, each keeping Ana busy all 8 hours: half of that is the difference between keeping up and not. Her
  // hours are said, because her office day is a guess that moves the result by as much (both let her begin 2 checks a day)
  // and wins the tie, so the line would be about her hours and not about the work
  const flow = requests({ ...one, hours: { from: 9, to: 17, cards: ['h'] } }, {});
  const got = must(guessAll(must(doneAll(flow))));
  const effect = must(got.effects.find(e => e.key === 'work:check'));
  assert.ok(effect.matters, 'it moves the result');
  assert.match(must(matterLine(flow, got)), /^If “Check” kept Ana busy for half of its 8 hours and not all of it, /);
  const facts = must(guessFacts(flow, got.effects));
  const fact = facts.guesses.find(g => g.kind === 'work');
  assert.deepStrictEqual(fact, { kind: 'work', step: 'Check', who: 'Ana', hours: 8, takes: 8 });
  const read = readGuesses(JSON.parse(JSON.stringify(facts)));
  assert.equal(read.kind, 'ok', 'Fenmyr reads it where it enters');
  if (read.kind !== 'ok') return;
  const set = read.set;
  assert.strictEqual(
    guessItem(set, { kind: 'work', step: 'Check', who: 'Ana', hours: 8, takes: 8 }),
    'Ana: how much of “Check” is work someone is busy for? Simulate guesses all of its 8 hours.',
  );
  assert.strictEqual(
    guessItem(set, { kind: 'work', step: 'Check', hours: 2, takes: 48 }),
    'How much of “Check” is work someone is busy for? Simulate guesses 2 hours of its 2 days.',
  );
  assert.strictEqual(
    guessItem(set, { kind: 'people', who: 'Ana', count: 2 }),
    'Ana: how many people take requests on, each one at a time? Simulate guesses 2.',
  );
  const bad = (g: Raw) => readGuesses({ ...facts, guesses: [g] }).kind;
  assert.equal(bad({ kind: 'work', step: 'Check', hours: 9, takes: 8 }), 'refused', 'work past the time');
  assert.equal(bad({ kind: 'people', who: 'Ana', count: 0 }), 'refused', 'no people');
});

c.done();
console.log('FLOW WORK OK');
