// People's working hours in a process simulation, worked out by hand with no app. A person works 09:00 to 17:00 on the days
// their role works unless a card gives their `hours`. A step's work is done only in those hours and waiting runs round the
// clock, so a step ends once its `takes` has gone by and its work is done. A role with a limit begins cases only in its
// hours, and a busy share counts those hours, so a person busy all day is busy all of the time. flow.json reads `hours`
// with what is wrong with it, a build that writes hours nobody gave has them taken off, the builder is told to write them
// from a card, an office day nobody said is one guess for everyone it is taken for, and Time and Walk through say when a
// step's work is paused outside working hours. The engine's clock starts at hour 0, Monday 09:00 of the first week.
import assert from 'node:assert';
import fs from 'node:fs';
import { NUMBERS } from '../src/host/processNumbers.ts';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import { type Clock, OFFICE_HOURS, stepEnd, workEnd, workPieces } from '../src/kit/process/engine/clock.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { advance, runCase, start } from '../src/kit/process/engine/run.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { doingOf } from '../src/kit/process/views/walkWords.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { madeAt, queueFlow } from './support/queueFlow.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

type Raw = Record<string, unknown>;
const WEEKDAYS = [0, 1, 2, 3, 4];
const office: Clock = { days: WEEKDAYS, ...OFFICE_HOURS };
const OFFICE = { from: 9, to: 17, cards: ['hours'] };
const done = (from: string) => ({ id: `${from}-done`, from, to: 'done' });
// one desk of one person who does one step, and the steps it ends at
const deskFlow = (hours: Raw, step: Raw, desk: Raw = { people: { count: 1, cards: ['n'] } }) =>
  queueFlow(
    [{ id: 'desk', name: 'Desk', hours, ...desk }],
    [{ id: 'do', name: 'Do', by: 'desk', ...step }],
    [done('do')],
  );
const at = (...hours: number[]) => hours.map((h, i) => madeAt(i + 1, h));

await c.check('8 hours of work begun Monday 15:00 end Tuesday 15:00, and Friday 13:00 the Monday after', () => {
  // Monday 15:00 is hour 6: 2 hours to 17:00, then Tuesday 09:00 (hour 24) and 6 more, 30
  assert.equal(stepEnd(office, 6, 8, 8), 30);
  assert.deepEqual(workPieces(office, 6, 8), [
    [6, 8],
    [24, 30],
  ]);
  // Friday 13:00 is hour 100: 4 hours to 17:00, then the weekend, Monday 09:00 (hour 168) and 4 more, 172
  assert.equal(stepEnd(office, 100, 8, 8), 172);
  // the same in a case: a step of a role with people, its work said
  const flow = deskFlow(OFFICE, { takes: 8, work: 8, workSaid: { cards: ['w'] } });
  const r = simulateCases(flow, at(6, 100), 1);
  assert.deepEqual(
    r.cases.map(k => [k.start, k.hours, k.worked]),
    [
      [6, 24, 8],
      [100, 72, 8],
    ],
  );
});

await c.check(
  'a wait runs round the clock, through the night, and so does a step that doesn’t say what is work',
  () => {
    // from Monday 15:00, a wait of 10 hours ends at 01:00, hour 16, and a day's step at 15:00 the next day
    assert.equal(stepEnd(office, 6, 10, 0), 16);
    assert.equal(stepEnd(office, 6, 24, undefined), 30);
    const wait = deskFlow(OFFICE, { takes: 10, work: 0, workSaid: { cards: ['w'] } });
    assert.deepEqual(
      simulateCases(wait, at(6), 1).cases.map(k => k.hours),
      [10],
    );
  },
);

await c.check(
  'a part-time role works its own hours: 6 hours of work in mornings 09:00 to 13:00 end Tuesday 11:00',
  () => {
    assert.equal(stepEnd({ days: WEEKDAYS, from: 9, to: 13 }, 0, 6, 6), 26);
    const flow = deskFlow({ from: 9, to: 13, cards: ['h'] }, { takes: 6, work: 6, workSaid: { cards: ['w'] } });
    assert.deepEqual(
      simulateCases(flow, at(0), 1).cases.map(k => k.hours),
      [26],
    );
  },
);

await c.check(
  'a step with work and a longer time ends when both are done: its time on the clock, its work in hours',
  () => {
    // begun Monday 16:00, hour 7: 2 hours of work end Tuesday 10:00 (25), well before its 48 hours (55)
    assert.equal(workEnd(office, 7, 2), 25);
    assert.equal(stepEnd(office, 7, 48, 2), 55);
    // and 3 hours of work end Tuesday 11:00 (26), after its 10 hours on the clock (17), so the work decides
    assert.equal(stepEnd(office, 7, 10, 3), 26);
  },
);

await c.check('a person busy with work all of their hours is busy 100% of the time, not a third of it', () => {
  // a case each weekday at 09:00, each 8 hours of work: all of the 40 hours of the week, which were 40 of 120 before
  const flow = deskFlow(OFFICE, { takes: 8, work: 8, workSaid: { cards: ['w'] } });
  const r = simulateCases(flow, at(0, 24, 48, 72, 96), 1);
  assert.deepEqual(
    r.cases.map(k => k.hours),
    [8, 8, 8, 8, 8],
  );
  assert.equal(r.queues.find(q => q.person === 'desk')?.busy, 1);
});

await c.check('a role with a limit begins cases only in its hours: 3 a day at 09:00, 11:40 and 14:20', () => {
  const flow = deskFlow(OFFICE, { takes: 1 }, { handles: { cases: 3, per: 'day', cards: ['n'] } });
  const r = simulateCases(flow, at(0, 0, 0, 0), 1);
  const begun = r.queues.find(q => q.person === 'desk')?.begunAt.map(h => Math.round(h * 60) / 60);
  // 8 working hours over 3 is 2 h 40 min apart; the fourth begins at 09:00 the next day, hour 24, not 01:00
  assert.deepEqual(
    begun,
    [0, 8 / 3, 16 / 3, 24].map(h => Math.round(h * 60) / 60),
  );
  // one that comes in at night begins in the morning
  const night = simulateCases(flow, at(12), 1);
  assert.deepEqual(night.queues.find(q => q.person === 'desk')?.begunAt, [24]);
});

// a flow of one person with these `hours`, as flow.json writes them
const withHours = (hours: unknown): Raw => ({
  v: 1,
  name: 'Hours',
  people: [{ id: 'ana', name: 'Ana', hours }],
  steps: [{ id: 'do', name: 'Do', by: 'ana', takes: 2 }],
  ends: [{ id: 'done', name: 'Done' }],
  moves: [done('do')],
});

await c.check('flow.json’s hours are read, and ones out of the day or the wrong way round are refused', () => {
  const read = parseFlow(withHours({ from: 8, to: 16, cards: ['c'] }));
  assert.ok(read.kind === 'ok');
  assert.deepEqual(read.flow.people[0]?.hours, { from: 8, to: 16, cards: ['c'] });
  const told = parseFlow(withHours({ from: 0, to: 24, cards: [], source: 'request' }));
  assert.ok(told.kind === 'ok');
  assert.deepEqual(told.flow.people[0]?.hours, { from: 0, to: 24, cards: [], source: 'request' }, 'round the clock');
  for (const bad of [
    { from: 16, to: 8 },
    { from: 9, to: 9 },
    { from: 8, to: 25 },
    { from: -1, to: 8 },
    { from: 8 },
    9,
  ]) {
    const got = parseFlow(withHours({ cards: [], ...(typeof bad === 'object' ? bad : { at: bad }) }));
    assert.ok(got.kind === 'bad', JSON.stringify(bad));
    assert.match(got.errors.join(' '), /hours must be \{"from": 8, "to": 16\}/, JSON.stringify(bad));
  }
  const none = parseFlow(withHours(undefined));
  assert.ok(none.kind === 'ok');
  assert.equal(none.flow.people[0]?.hours, undefined, 'left out when nobody said');
});

const PILOTS: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));
const BOARD = {
  v: 1 as const,
  cards: [{ id: 'legal-hours', type: 'note' as const, title: 'Legal works 08:00 to 16:00' }],
};
const legalHours = (hours: Raw): Raw => {
  const people = PILOTS.people;
  assert.ok(Array.isArray(people));
  return { ...PILOTS, people: people.map(p => (p.id === 'legal' ? { ...p, hours } : p)) };
};

await c.check('a build that writes hours no card or request gave has them taken off, and keeps those one did', () => {
  const made = unasked({ board: BOARD, flow: PILOTS }, { board: BOARD, flow: legalHours({ from: 8, to: 16 }) });
  assert.deepEqual(
    made.parts.map(p => [p.part, p.id, p.kind, p.words]),
    [['people', 'legal', 'made up', 'a number no card or request gave: when Legal works, 08:00 to 16:00']],
  );
  assert.deepEqual(made.flow, PILOTS, 'off the file');
  const carded = legalHours({ from: 8, to: 16, cards: ['legal-hours'] });
  assert.deepEqual(unasked({ board: BOARD, flow: PILOTS }, { board: BOARD, flow: carded }).parts, [], 'a card');
  const asked = legalHours({ from: 8, to: 16, cards: [], source: 'request' });
  const side = { board: BOARD, flow: asked };
  assert.deepEqual(unasked({ board: BOARD, flow: PILOTS }, side, 'Legal works 8am to 4pm').parts, [], 'the request');
  assert.equal(
    unasked({ board: BOARD, flow: PILOTS }, side, 'Legal works mornings').parts.length,
    1,
    'a request that gives no such hours gave none',
  );
});

await c.check(
  'the builder writes hours from a card, and leaves them out for the app’s office day when none says',
  () => {
    assert.match(NUMBERS, /\("works 08:00 to 16:00", "part-time, mornings only"\): "hours": \{"from": 8, "to": 16, /);
    assert.match(NUMBERS, /leave it out when none says \(the app takes 09:00 to 17:00 and marks it a guess\)/);
  },
);

await c.check('an office day nobody said is one guess for all it is taken for, and asks them once', () => {
  const flow = readFlow(PILOTS);
  const hours = assumptions(flow).filter(a => a.kind === 'hours');
  assert.deepEqual(hours, [
    {
      kind: 'hours',
      id: '',
      value: { from: 9, to: 17 },
      people: ['owner', 'triage', 'assessors', 'security', 'legal', 'board'],
      cards: [],
      guess: true,
    },
  ]);
  const set = readGuesses({
    process: 'AI pilot ideas',
    one: 'idea',
    many: 'ideas',
    guesses: [{ kind: 'hours', who: ['Triage team', 'Legal', 'Governance board'], from: 9, to: 17 }],
    more: 0,
  });
  assert.ok(set.kind === 'ok');
  const [guess] = set.set.guesses;
  assert.ok(guess);
  assert.equal(
    guessItem(set.set, guess),
    'What hours do Triage team, Legal and Governance board work, on the days they work? Simulate guesses 09:00 to 17:00.',
  );
});

// a repair whose 6 hours of work begin at 13:00: 4 hours to 17:00, then 2 hours from Tuesday 09:00
const lateWork = (): Raw => ({
  v: 1,
  name: 'Repairs',
  people: [{ id: 'fixer', name: 'Fixer', people: { count: 1, cards: ['n'] } }],
  steps: [
    { id: 'wait', name: 'Book it', by: 'fixer', takes: 4, work: 0, workSaid: { cards: ['w'] } },
    { id: 'fix', name: 'Fix it', by: 'fixer', takes: 6, work: 6, workSaid: { cards: ['w'] } },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  moves: [{ id: 'wait-fix', from: 'wait', to: 'fix' }, done('fix')],
  cases: [{ id: 'k', name: 'K' }],
});

await c.check('Time draws the work in pieces with the night between them, and says how long it is paused', () => {
  const flow = readFlow(lateWork());
  const kase = flow.cases[0] ?? assert.fail('no case');
  const time = caseTime(flow, kase, runCase(flow, kase));
  const fix = time.lanes.find(l => l.step === 'fix')?.bars[0] ?? assert.fail('no bar');
  assert.deepEqual(
    [fix.start, fix.end, fix.work, fix.pieces],
    [
      4,
      26,
      6,
      [
        [4, 8],
        [24, 26],
      ],
    ],
  );
  assert.equal(
    fix.words,
    'Fix it, Fixer, first time: starts 4 h in, finishes 1 day 2 h in, takes 22 h, 6 h of work, paused 16 h outside working hours',
  );
  assert.equal(time.working, 'Someone is working on it for 23% of its time, 6 h in all.');
});

await c.check('Walk through says a step is paused until its person is back, while its work waits for them', () => {
  const flow = readFlow(lateWork());
  const kase = flow.cases[0] ?? assert.fail('no case');
  const fix = (h: number) => doingOf(advance(start(flow, kase), h), 'fixer').map(d => d.text);
  assert.deepEqual(fix(5), ['Fix it, 1 h so far']);
  assert.deepEqual(fix(10), ['Fix it, 6 h so far, paused until Tue 09:00'], '18:00 on Monday');
  assert.deepEqual(fix(25), ['Fix it, 21 h so far'], 'back at work on Tuesday at 10:00');
});

c.done();
console.log('FLOW HOURS OK');
