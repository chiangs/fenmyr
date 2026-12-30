// The line beside Simulate's headline, with no app: before trying the guesses says which moves the result, it names a guess that
// is a number, on the busiest step (the first of the role cases wait for, else the step that takes longest), and not when cases
// come in; once it says, it names the guess that moves it most, with "answer" in place of "number" when that guess has none to
// name. The office day cases come in in is said on the row of when they come in, with its control, and is no row of its own,
// unless a card says cases come in in it, when nobody's hours matter: a flow of systems only, since everyone else works the
// hours of the office day in their steps, so that it is a row of theirs.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessLine, waitingOn } from '../src/kit/process/views/guessLine.ts';
import type { Guessed } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { assumedOf, type Row } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');

const fixture = (name: string): Raw => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

// a flow with the volume it was given, or its own, and what it says of when its cases come in taken out
const unsaid = (raw: Raw, volume: Raw = {}): Raw => {
  const own = isRaw(raw.volume) ? raw.volume : {};
  const { arrive: _gone, ...rest } = { ...own, ...volume };
  return { ...raw, volume: rest };
};
const cases = (perWeek: number, one: string, many: string): Raw => ({ perWeek, weeks: 26, one, many, cards: ['vol'] });

// contracts submitted by an owner who keeps the office day and reviewed by Legal for 2 days, 6 a week, Legal as `legal` says
// and the review as `review` says, with the `more` steps that follow it, before the contract is done
const contracts = (legal: Raw, review: Raw = {}, more: Raw[] = [], volume: Raw = {}): Raw => {
  const steps: Raw[] = [
    { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
    { id: 'review', name: 'Legal review', by: 'legal', takes: 48, takesSaid: { cards: ['rev'] }, days: [], ...review },
    ...more,
  ];
  return {
    v: 1,
    name: 'Contracts',
    volume: { ...cases(6, 'contract', 'contracts'), ...volume },
    people: [
      { id: 'owner', name: 'Owner' },
      { id: 'legal', name: 'Legal', ...legal },
    ],
    fields: [],
    steps,
    moves: steps.map((s, i) => ({ id: `m${i}`, from: s.id, to: steps[i + 1]?.id ?? 'done' })),
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  };
};
// the same flow with every person a system, whose cases come in in the office day with nobody's hours to matter
const systems = (raw: Raw): Raw => ({
  ...raw,
  people: Array.isArray(raw.people) ? raw.people.map((p: Raw) => ({ ...p, system: true })) : [],
});
const two = { people: { count: 2, cards: ['c'] } };
const eight = { work: 8, workSaid: { cards: ['w'] } };

// the eleven boards, each with the line it has before the guesses are tried
const lineOf = (guesses: string, numbers: string, what: string): string =>
  `This rests on ${guesses} guesses of ${numbers} numbers, such as ${what}. A different number could change it.`;
const REVIEW = 'how much Legal review varies (1.1 to 3.7 days)';
const BOARDS: [string, Raw, string][] = [
  ['contracts, no limit', contracts({}), lineOf('4', '7', REVIEW)],
  ['contracts, systems only', systems(contracts({})), lineOf('2', '5', REVIEW)],
  ['contracts, 2 people with no work said', contracts(two), lineOf('4', '8', REVIEW)],
  ['contracts, 2 people with 8 hours of work', contracts(two, eight), lineOf('3', '8', REVIEW)],
  [
    'contracts, handles 6 a week',
    contracts({ handles: { cases: 6, per: 'week', cards: ['h'] } }),
    lineOf('3', '7', REVIEW),
  ],
  ['pilots', unsaid(fixture('pilots')), lineOf('11', '25', 'how much Review it for legal varies (13.1 to 44 hours)')],
  [
    'repairs at 8 a week',
    unsaid(fixture('repairs'), { perWeek: 8 }),
    lineOf('8', '20', 'how much Visit and fix varies (3.3 to 11 hours)'),
  ],
  [
    'onboarding at 3 a week',
    unsaid(fixture('onboarding'), cases(3, 'case', 'cases')),
    lineOf('30', '31', 'how long Order hardware takes (3 days)'),
  ],
  [
    'clearance at 5 a week',
    unsaid(fixture('clearance'), cases(5, 'case', 'cases')),
    lineOf('39', '40', 'how long Records checks takes (4 weeks)'),
  ],
  [
    'expense at 10 a week',
    unsaid(fixture('expense'), cases(10, 'claim', 'claims')),
    lineOf('17', '18', 'how long Manager approves takes (24 hours)'),
  ],
  [
    'leave at 10 a week',
    unsaid(fixture('leave'), cases(10, 'request', 'requests')),
    lineOf('15', '16', 'how long Manager decides takes (24 hours)'),
  ],
];

const rowOf = (flow: Flow, key: string): Row => must(assumedOf(flow).rows.find(r => r.key === key));
const OFFICE_DAY = { kind: 'hours', person: '', name: 'The office day', from: 9, to: 17, office: true };

// what the panel's result says when the guess `key` is the one that moves the result most, as it was tried
const mostMoved = (guessed: Guessed, key: string): Guessed => {
  const effect = guessed.effects.find(e => e.key === key) ?? assert.fail(`${key} was not tried`);
  return { ...guessed, effects: [{ ...effect, matters: true }] };
};

await c.check(
  'before the guesses are tried the line names a number on the busiest step, and not when cases come in',
  () => {
    for (const [name, raw, line] of BOARDS) {
      const flow = readFlow(raw);
      assert.equal(guessLine(flow, undefined, waitingOn(must(doneAll(flow)))), line, name);
      assert.ok(!line.includes('come in ('), `${name} names no arrival`);
    }
  },
);

// contracts with a step before Legal's review that takes longer, by the owner
function withPrepare(raw: Raw): Raw {
  const steps = raw.steps;
  assert.ok(Array.isArray(steps));
  const prepare = { id: 'prepare', name: 'Prepare', by: 'owner', takes: 72, days: [] };
  const all = [steps[0], prepare, ...steps.slice(1)];
  return {
    ...raw,
    steps: all,
    moves: all.map((s, i) => ({ id: `m${i}`, from: s.id, to: all[i + 1]?.id ?? 'done' })),
  };
}

await c.check('the busiest step is the first of the role cases wait for, else the one that takes longest', () => {
  // the owner prepares for 3 days, longer than Legal's review, but it is Legal, who can take 3 a week of 6, that cases wait for
  const flow = readFlow(withPrepare(contracts({ handles: { cases: 3, per: 'week', cards: ['h'] } })));
  const waited = waitingOn(must(doneAll(flow)));
  assert.equal(waited, 'legal', 'cases wait for Legal');
  assert.match(must(guessLine(flow, undefined, waited)), /, such as how much Legal review varies \(/);
  assert.match(
    must(guessLine(flow)),
    /, such as how long Prepare takes \(3 days\)\./,
    'else the step that takes longest',
  );
});

await c.check('with no guess on the busiest step, the first guess that is a number is named', () => {
  // Legal's review, its range, what Legal can handle and the hours Legal works are all said, so the guess to name is elsewhere
  const said = contracts(
    { handles: { cases: 6, per: 'week', cards: ['h'] }, hours: { from: 9, to: 17, cards: ['h'] } },
    { takesRange: { from: 24, to: 72, cards: ['r'] } },
    [{ id: 'close', name: 'Close', by: 'legal', takes: 4, days: [] }],
  );
  assert.match(
    must(guessLine(readFlow(said))),
    /, such as how long Close takes \(4 hours\)\. A different number could change it\.$/,
  );
});

await c.check(
  'once they are tried the line names the guess that moves the result most, which can be when cases come in',
  () => {
    const flow = readFlow(contracts({}));
    const guessed = must(guessAll(must(doneAll(flow))));
    assert.equal(
      guessLine(flow, guessed),
      'This rests on 4 guesses of 7 numbers, such as what Legal can take on (no limit). A different number could change it.',
      'the one that moves it most, as tried',
    );
    assert.equal(
      guessLine(flow, mostMoved(guessed, 'arrive')),
      'This rests on 4 guesses of 7 numbers, such as when contracts come in (in the office day). A different answer could change it.',
      'when cases come in has no number to name',
    );
  },
);

await c.check('how a field varies has no number to name either', () => {
  const flow = readFlow(unsaid(fixture('expense'), cases(10, 'claim', 'claims')));
  const field = must(assumptions(flow).find(a => a.kind === 'field' && a.guess));
  const guessed: Guessed = {
    end: null,
    headline: { kind: 'none', people: [] },
    effects: [{ key: 'field:amount', guess: field, tried: [], matters: true }],
    together: [],
  };
  assert.equal(
    guessLine(flow, guessed),
    'This rests on 17 guesses of 18 numbers, such as how Amount varies. A different answer could change it.',
  );
});

await c.check('the office day cases come in in is said on the row of when they come in, with its control', () => {
  const flow = readFlow(systems(contracts({})));
  const row = rowOf(flow, 'arrive');
  assert.deepStrictEqual(
    [row.value, row.where, row.guess, row.edit],
    [
      'in the office day, 09:00 to 17:00, Monday to Friday',
      'No card says when they come in, so in the office day',
      true,
      OFFICE_DAY,
    ],
  );
  const rows = assumedOf(flow).rows;
  assert.ok(!rows.some(r => r.label === 'The office day' || r.key === 'hours:'), 'and it is no row of its own');
  assert.deepStrictEqual([rows.filter(r => r.guess).length, rows.length], [2, 5], '2 guesses of 5 numbers');
});

await c.check('a control that sets the office day says what it was, and can be put back', () => {
  const written = readFlow(systems(contracts({})));
  const set: Flow = { ...written, office: { from: 10, to: 14, cards: [], source: 'control' } };
  const row = rowOf(set, 'arrive');
  assert.deepStrictEqual(
    [row.value, row.edit],
    ['in the office day, 10:00 to 14:00, Monday to Friday', { ...OFFICE_DAY, from: 10, to: 14 }],
  );
  const told = must(assumedOf(set, { written }).rows.find(r => r.key === 'arrive'));
  assert.equal(
    told.was,
    'Was in the office day, 09:00 to 17:00, Monday to Friday. No card says when they come in, so in the office day',
  );
});

await c.check(
  'when someone’s hours matter the office day is theirs, as before, and the row of when has no control',
  () => {
    for (const [name, raw] of BOARDS) {
      const rows = assumedOf(readFlow(raw)).rows;
      const theirs = rows.filter(r => r.key.startsWith('hours:'));
      const arrive = must(rows.find(r => r.key === 'arrive'));
      if (theirs.length === 0) {
        assert.deepStrictEqual(arrive.edit, OFFICE_DAY, `${name} says the office day on its row`);
        continue;
      }
      assert.deepStrictEqual(
        [arrive.value, 'edit' in arrive, theirs.some(r => r.label === 'The office day')],
        ['in the office day, Monday to Friday', false, false],
        `${name} keeps the office day for those whose hours matter`,
      );
    }
  },
);

await c.check('a board whose volume says the office day keeps the office day’s row', () => {
  const flow = readFlow(systems(contracts({}, {}, [], { arrive: { at: 'office', cards: ['vol'] } })));
  const arrive = rowOf(flow, 'arrive');
  assert.deepStrictEqual(
    [arrive.value, arrive.guess, 'edit' in arrive],
    ['in the office day, Monday to Friday', false, false],
    'a card says when they come in',
  );
  const office = rowOf(flow, 'hours:');
  assert.deepStrictEqual(
    [office.label, office.value, office.where, office.guess, office.edit],
    ['The office day', 'from 09:00 to 17:00', 'No card says what hours the office day is', true, OFFICE_DAY],
  );
  const rows = assumedOf(flow).rows;
  assert.deepStrictEqual([rows.filter(r => r.guess).length, rows.length], [2, 6], 'counted as the numbers they are');
});

await c.check('the office day of people who work in it is theirs, and a card that says it has them too', () => {
  // the owner's step comes after a system's and takes an hour, so it begins in their hours; one that takes no time leaves them
  // out of it, and so does one that brings the contract in (tests/arriveEntry.ts)
  const raw = contracts({}, {}, [], { arrive: { at: 'office', cards: ['vol'] } });
  assert.ok(Array.isArray(raw.steps) && Array.isArray(raw.people) && Array.isArray(raw.moves));
  const first = { ...raw, steps: raw.steps.map((s, i) => (i === 0 ? { ...s, takes: 1 } : s)) };
  const hour = {
    ...first,
    people: [...raw.people, { id: 'mail', name: 'Email', system: true }],
    steps: [{ id: 'arrive', name: 'Arrive', by: 'mail', takes: 0, days: [] }, ...first.steps],
    moves: [{ id: 'm-arrive', from: 'arrive', to: 'submit' }, ...raw.moves],
  };
  const office = (flow: Flow): Row[] => assumedOf(flow).rows.filter(r => r.key === 'hours:');
  const where = 'No card says when they work, so an office day';
  const [long, none] = [office(readFlow(hour)), office(readFlow(raw))];
  assert.deepStrictEqual(
    long.map(r => [r.label, r.value, r.where, r.guess]),
    [['Owner and Legal', 'work 09:00 to 17:00', where, true]],
  );
  assert.deepStrictEqual(
    none.map(r => [r.label, r.value, r.where, r.guess]),
    [['Legal', 'work 09:00 to 17:00', where, true]],
  );
  assert.deepStrictEqual(
    office(readFlow(first)).map(r => r.label),
    ['Legal'],
    'and with it first',
  );
  const rows = assumedOf(readFlow(raw)).rows;
  assert.deepStrictEqual([rows.filter(r => r.guess).length, rows.length], [3, 7]);
});

c.done();
console.log('GUESS LINE NAMES OK');
