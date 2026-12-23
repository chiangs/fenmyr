// When cases come in when no card says, with no app: during the days and hours of the first person on the main path who is not a
// system, plus every weekday, and in the office day when there is no such person, the same hours as before for any board whose
// first person keeps the office day. A desk of one that works round the clock at 70% of its hours has the typical case that any
// hour gives it, and a desk of ten at that share has no line that keeps growing. The row of What this assumes says whose hours,
// and the panel tries any hour only against hours that are not every hour already. What a run does with the hours is
// tests/flowArrivals.ts, and when the office day is a row of its own is tests/arriveOffice.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { arrivals, weekRates } from '../src/kit/process/engine/arrivals.ts';
import { arrivalClock, arrivesWith } from '../src/kit/process/engine/arriveHours.ts';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import { officeOf } from '../src/kit/process/engine/clock.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import type { Guessed } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { HOURS, person, portalThenClerk, small, step, volume } from './support/arriveFlows.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import { type Raw, sim } from './support/simFlow.ts';
import { part } from './support/simPilots.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');

const ALL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAYS = [0, 1, 2, 3, 4];

// a desk of `count` people that works every hour of every day, with `hours` of work a case, and `perWeek` coming in
const desk = (count: number, hours: number, perWeek: number, more: Raw = {}): Raw => ({
  v: 1,
  name: 'Desk',
  volume: volume(perWeek, more),
  people: [{ id: 'desk', name: 'Desk', people: { count, cards: ['p'] }, hours: { from: 0, to: 24, cards: ['h'] } }],
  fields: [],
  steps: [
    {
      id: 'do',
      name: 'Do',
      by: 'desk',
      takes: hours,
      takesSaid: { cards: ['t'] },
      work: hours,
      workSaid: { cards: ['w'] },
      days: ALL_DAYS,
    },
  ],
  moves: [{ id: 'm', from: 'do', to: 'done' }],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
// the cases a desk gets in a week for it to be busy `share` of its hours: its hours in a week over the hours of work a case takes
const busyAt = (share: number, count: number, hours: number): number =>
  Math.round(((share * 168 * count) / hours) * 10) / 10;
const ANY_HOUR: Raw = { arrive: { at: 'always', cards: ['vol'] } };
const typical = (raw: Raw): number => Math.round(must(doneAll(readFlow(raw))?.over.finished.typical?.middle) * 10) / 10;

// the days the first three runs' cases come in on, Monday 0, and the hours of the day they come in at (the clock starts at
// Monday 09:00)
const comingIn = (flow: Flow) => [0, 1, 2].flatMap(run => madeCases(flow, run).flatMap(m => (m.going ? [] : [m.at])));
const weekday = (at: number) => Math.floor((at + 9) / 24) % 7;
const hourOfDay = (at: number) => (at + 9) % 24;
const daysOf = (flow: Flow) => [...new Set(comingIn(flow).map(weekday))].toSorted((a, b) => a - b);
const within = (flow: Flow, from: number, to: number) =>
  comingIn(flow).every(at => hourOfDay(at) >= from && hourOfDay(at) < to);
// the hours and days cases come in, which is all of the clock that counts
const clockOf = (flow: Flow) => {
  const { days, from, to } = arrivalClock(flow);
  return { days, from, to };
};
const rowOf = (flow: Flow) => must(assumedOf(flow).rows.find(r => r.key === 'arrive'));
// what trying the guesses of `flow` says when when cases come in is the one that moves the result most
const arriveMatters = (flow: Flow): Guessed => ({
  end: null,
  headline: { kind: 'none', people: [] },
  effects: [{ key: 'arrive', guess: must(assumptions(flow).find(a => a.kind === 'arrive')), tried: [], matters: true }],
  together: [],
});

await c.check('a desk of one that works every hour of every day has the typical case that any hour gives it', () => {
  // at 50%, 70% and 85% of its hours: the office day made up a queue for it, 11.5, 21.8 and 49.1 hours for a typical case
  const at = (more: Raw = {}) => [0.5, 0.7, 0.85].map(share => typical(desk(1, 4, busyAt(share, 1, 4), more)));
  assert.deepEqual(at(), [6.2, 10.6, 32.1]);
  assert.deepEqual(at(ANY_HOUR), [6.2, 10.6, 32.1], 'as when the volume says any hour');
});

await c.check('a desk of ten at 70% of its hours has no line that keeps growing', () => {
  const flow = readFlow(desk(10, 40, busyAt(0.7, 10, 40)));
  assert.equal(sayOf(must(doneAll(flow))).headline, 'Nothing piles up');
});

await c.check('boards whose first person keeps the office day have every case at the hour they always came in', () => {
  const fixture = (name: string): Raw => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
  // a fixture with a volume of its own, or one given, and with what it says of when its cases come in taken out
  const given = (name: string): Raw => {
    const { volume: own, ...rest } = fixture(name);
    const said: Raw =
      typeof own === 'object' && own !== null && !Array.isArray(own)
        ? Object.fromEntries(Object.entries(own))
        : volume(20);
    delete said.arrive;
    return { ...rest, volume: said };
  };
  const boards: [string, Flow][] = [
    ...['expense', 'clearance', 'leave', 'onboarding', 'pilots', 'repairs'].map((n): [string, Flow] => [
      n,
      readFlow(given(n)),
    ]),
    ['requests', readFlow(sim({ volume: volume(10) }))],
    ['contracts', readFlow(contractsRaw(2, work(2), [], { arrive: undefined }))],
    [
      'office hours said',
      readFlow(small([person('clerk', { hours: { from: 9, to: 17, cards: ['h'] } })], [step('check', 'clerk')])),
    ],
    ['a panel on Mondays', readFlow(small([person('panel')], [step('triage', 'panel', { days: ['mon'] })]))],
  ];
  const shorter = readFlow(small([person('clerk')], [step('check', 'clerk')]));
  boards.push(['a shorter office day', { ...shorter, office: { from: 10, to: 14, cards: ['o'] } }]);
  for (const [name, flow] of boards) {
    const { volume: said } = flow;
    assert.ok(said, `${name} has a volume`);
    assert.equal(said.arrive, undefined, `${name} says nothing of when its cases come in`);
    const office = { days: WEEKDAYS, ...officeOf(flow) };
    for (const run of [0, 1, 2])
      assert.deepEqual(
        madeCases(flow, run).flatMap(m => (m.going ? [] : [m.at])),
        arrivals(weekRates(said), run, office),
        `${name}, run ${run}`,
      );
    assert.deepEqual(
      clockOf(flow),
      { days: WEEKDAYS, from: office.from, to: office.to },
      `${name} follows the office day`,
    );
  }
});

await c.check('a system that takes the first step is passed over for the person after it', () => {
  const flow = readFlow(portalThenClerk());
  assert.equal(arrivesWith(flow), 'clerk');
  assert.deepEqual(clockOf(flow), { days: WEEKDAYS, from: 7, to: 19 });
  assert.deepEqual(daysOf(flow), WEEKDAYS, 'every weekday and no other');
  assert.ok(within(flow, 7, 19), 'from 07:00 to 19:00');
  assert.ok(
    comingIn(flow).some(at => hourOfDay(at) < 9) && comingIn(flow).some(at => hourOfDay(at) >= 17),
    'at both ends',
  );
});

await c.check('a flow of systems only has its cases come in in the office day', () => {
  const flow = readFlow(
    small(
      [person('portal', { system: true }), person('bank', { system: true })],
      [step('submit', 'portal'), step('pay', 'bank')],
    ),
  );
  assert.equal(arrivesWith(flow), undefined);
  assert.deepEqual(clockOf(flow), { days: WEEKDAYS, from: 9, to: 17 });
  assert.deepEqual(daysOf(flow), WEEKDAYS);
  assert.ok(within(flow, 9, 17), 'from 09:00 to 17:00');
});

await c.check('a flow of systems only has its cases come in in the office day a control sets', () => {
  const systems = small(
    [person('portal', { system: true }), person('bank', { system: true })],
    [step('submit', 'portal'), step('pay', 'bank')],
  );
  const flow: Flow = { ...readFlow(systems), office: { from: 10, to: 14, cards: [], source: 'control' } };
  assert.equal(arrivesWith(flow), undefined);
  assert.deepEqual(clockOf(flow), { days: WEEKDAYS, from: 10, to: 14 });
  assert.deepEqual(daysOf(flow), WEEKDAYS);
  assert.ok(within(flow, 10, 14), 'from 10:00 to 14:00');
  const { rows } = assumedOf(flow);
  assert.ok(!rows.some(r => r.key === 'hours:'), 'which is no row of its own');
  assert.deepStrictEqual(
    [rowOf(flow).value, rowOf(flow).edit],
    [
      'in the office day, 10:00 to 14:00, Monday to Friday',
      { kind: 'hours', person: '', name: 'The office day', from: 10, to: 14, office: true },
    ],
    'but is said on the row of when they come in, with the control that sets it',
  );
});

await c.check(
  'a first person whose only step may start on Mondays gets cases from Monday to Friday, in their hours',
  () => {
    const flow = readFlow(
      small(
        [person('panel', { hours: HOURS }), person('clerk')],
        [step('triage', 'panel', { days: ['mon'] }), step('check', 'clerk')],
      ),
    );
    assert.equal(arrivesWith(flow), 'panel');
    assert.deepEqual(daysOf(flow), WEEKDAYS, 'not Mondays alone');
    assert.ok(within(flow, 7, 19), 'from 07:00 to 19:00');
  },
);

await c.check('a first person who works 10:00 to 16:00 at weekends gets cases every day, in those hours', () => {
  const shop = person('shop', { hours: { from: 10, to: 16, cards: ['h'] } });
  const flow = readFlow(
    small([shop, person('clerk')], [step('sell', 'shop', { days: ['sat', 'sun'] }), step('check', 'clerk')]),
  );
  assert.deepEqual(clockOf(flow), { days: [0, 1, 2, 3, 4, 5, 6], from: 10, to: 16 });
  assert.deepEqual(daysOf(flow), [0, 1, 2, 3, 4, 5, 6], 'every day');
  assert.ok(within(flow, 10, 16), 'from 10:00 to 16:00');
});

await c.check('a volume that says the office day has the office day, though the first person works longer', () => {
  const flow = readFlow(portalThenClerk({ arrive: { at: 'office', cards: ['vol'] } }));
  assert.equal(arrivesWith(flow), undefined);
  assert.deepEqual(clockOf(flow), { days: WEEKDAYS, from: 9, to: 17 });
  assert.ok(within(flow, 9, 17), 'from 09:00 to 17:00');
  const any = readFlow(portalThenClerk({ arrive: { at: 'always', cards: ['vol'] } }));
  assert.equal(arrivesWith(any), undefined);
  assert.equal(daysOf(any).length, 7, 'and any hour is every hour');
});

await c.check('the row says whose hours cases come in, and that it is a guess', () => {
  const why = 'No card says when they come in, so';
  assert.deepStrictEqual(rowOf(readFlow(desk(1, 4, 20))), {
    key: 'arrive',
    label: 'When they come in',
    value: 'at any hour of any day',
    where: `${why} when Desk works`,
    guess: true,
  });
  assert.deepStrictEqual(rowOf(readFlow(portalThenClerk())), {
    key: 'arrive',
    label: 'When they come in',
    value: 'in Clerk’s hours, 07:00 to 19:00, Monday to Friday',
    where: `${why} when Clerk works`,
    guess: true,
  });
  const days = (...names: string[]) => {
    const shop = person('shop', { hours: { from: 10, to: 16, cards: ['h'] } });
    return rowOf(readFlow(small([shop], [step('sell', 'shop', { days: names })]))).value;
  };
  assert.equal(days('sat', 'sun'), 'in Shop’s hours, 10:00 to 16:00, every day');
  assert.equal(days('sat'), 'in Shop’s hours, 10:00 to 16:00, Monday to Saturday');
  assert.equal(days('sun'), 'in Shop’s hours, 10:00 to 16:00, Monday to Friday and Sunday');
  assert.equal(days('mon', 'wed'), 'in Shop’s hours, 10:00 to 16:00, Monday to Friday');
  const office = rowOf(readFlow(small([person('clerk')], [step('check', 'clerk')])));
  assert.deepStrictEqual(
    [office.value, office.where],
    ['in the office day, Monday to Friday', `${why} in the office day`],
    'a first person who keeps the office day gets the office day, whose hours are the row of their own',
  );
  // set by a person, it says what it was
  const written = readFlow(portalThenClerk());
  const { volume: own } = written;
  const set: Flow = { ...written, volume: own && { ...own, arrive: { at: 'always', cards: [], source: 'control' } } };
  const was = must(assumedOf(set, { written }).rows.find(r => r.key === 'arrive'));
  assert.deepStrictEqual(
    [was.value, was.where, was.was],
    [
      'at any hour of any day',
      'You set this',
      `Was in Clerk’s hours, 07:00 to 19:00, Monday to Friday. ${why} when Clerk works`,
    ],
  );
  const said = rowOf(readFlow(portalThenClerk({ arrive: { at: 'office', cards: ['vol'] } })));
  assert.deepStrictEqual(
    [said.value, said.guess],
    ['in the office day, Monday to Friday', false],
    'and a card still says',
  );
});

await c.check('the office day is listed only when something reads it', () => {
  const keys = (raw: Raw) => assumedOf(readFlow(raw)).rows.map(r => r.key);
  // Clerk works 07:00 to 19:00, which cases follow, so nothing reads the office day: no row, no guess in the count, no question.
  // The hours Clerk works are a number, said by a card, and so no guess
  const raw = small([person('clerk', { hours: HOURS })], [step('check', 'clerk')]);
  const clerk = readFlow(raw);
  assert.ok(!keys(raw).includes('hours:'));
  assert.match(
    must(guessLine(clerk)),
    /^This rests on 3 guesses of 6 numbers, such as how much check varies \(0\.5 to 1\.8 hours\)\./,
  );
  assert.match(
    must(guessLine(clerk, arriveMatters(clerk))),
    /^This rests on 3 guesses of 6 numbers, such as when cases come in \(when Clerk works\)\./,
  );
  const done = must(doneAll(clerk));
  const asked = must(guessFacts(clerk, must(guessAll(done)).effects));
  assert.ok(!asked.guesses.some(g => g.kind === 'hours'), 'and none is put on the board');
  // round the clock reads nothing of it either, with a limit and hours of its own listed beside it
  const round = small(
    [person('desk', { people: { count: 1, cards: ['p'] }, hours: { from: 0, to: 24, cards: ['h'] } })],
    [step('do', 'desk', { days: ALL_DAYS })],
  );
  assert.deepEqual(
    keys(round).filter(k => k.startsWith('hours')),
    ['hours:desk'],
  );
  // a system's cases come in in the office day, and so do those of a first person who keeps it or a card that says so, and
  // it is said on a row of its own when a card does, and else on the row of when they come in
  const listed = (flow: Raw) =>
    assumedOf(readFlow(flow)).rows.some(r => r.key === 'hours:' || (r.key === 'arrive' && r.edit?.kind === 'hours'));
  const systems = small([person('portal', { system: true })], [step('submit', 'portal')]);
  assert.ok(listed(systems), 'a flow of systems only');
  assert.ok(
    listed(small([person('clerk')], [step('check', 'clerk')])),
    'a first person who works no hours of their own',
  );
  assert.ok(listed(small([person('clerk', { hours: { from: 9, to: 17, cards: ['h'] } })], [step('check', 'clerk')])));
  assert.ok(listed(portalThenClerk({ arrive: { at: 'office', cards: ['vol'] } })), 'a card that says the office day');
  // and it is for those who follow it: a first person with their own hours, and a second with none, who has a limit
  const second = small(
    [person('clerk', { hours: HOURS }), person('bob', { people: { count: 1, cards: ['p'] } })],
    [step('check', 'clerk'), step('help', 'bob')],
  );
  assert.deepEqual(
    assumedOf(readFlow(second)).rows.filter(r => r.key === 'hours:'),
    [
      {
        key: 'hours:',
        label: 'Bob',
        value: 'work 09:00 to 17:00',
        where: 'No card says when they work, so an office day',
        guess: true,
        edit: { kind: 'hours', person: '', name: 'Bob', from: 9, to: 17 },
      },
    ],
  );
});

await c.check('the board is asked of the hours cases follow, which the row names', () => {
  const asked = (raw: Raw) => {
    const flow = readFlow(raw);
    const facts = must(guessFacts(flow, must(guessAll(must(doneAll(flow)))).effects));
    const read = readGuesses(facts);
    assert.ok(read.kind === 'ok', 'which Fenmyr reads');
    const at = facts.guesses.findIndex(g => g.kind === 'arrive');
    return [facts.guesses[at], guessItem(read.set, must(read.set.guesses[at]))];
  };
  assert.deepStrictEqual(asked(portalThenClerk()), [
    { kind: 'arrive', at: 'office', who: 'Clerk', hours: '07:00 to 19:00, Monday to Friday' },
    'When do cases come in: only in Clerk’s hours, or at any hour? Simulate guesses in Clerk’s hours, 07:00 to 19:00, Monday to Friday.',
  ]);
  const shop = person('shop', { hours: { from: 10, to: 16, cards: ['h'] } });
  const [weekend] = asked(
    small([shop, person('clerk')], [step('sell', 'shop', { days: ['sat', 'sun'] }), step('check', 'clerk')]),
  );
  assert.deepStrictEqual(weekend, { kind: 'arrive', at: 'office', who: 'Shop', hours: '10:00 to 16:00, every day' });
  // a first person who keeps the office day, and one who works every hour, are asked as before
  assert.deepStrictEqual(asked(small([person('clerk')], [step('check', 'clerk')]))[0], {
    kind: 'arrive',
    at: 'office',
  });
  assert.deepStrictEqual(asked(desk(1, 4, 20))[0], { kind: 'arrive', at: 'always' });
});

await c.check(
  'the guess line names the row, and the panel tries any hour only against hours that are not every hour',
  () => {
    const round = readFlow(desk(1, 4, 20));
    assert.match(
      must(guessLine(round, arriveMatters(round))),
      /such as when cases come in \(when Desk works\)\. A different answer could change it\.$/,
    );
    const tried = must(guessesOf(round).find(t => t.key === 'arrive'));
    assert.deepStrictEqual(
      [tried.lower, tried.higher],
      [undefined, undefined],
      'a guess that is every hour has no try',
    );
    // contracts whose Owner, who submits them, works 07:00 to 19:00 and whom Legal's 09:00 to 17:00 follows
    const raw = contractsRaw(2, work(2));
    delete part(raw, 'volume').arrive;
    Object.assign(must(Array.isArray(raw.people) ? raw.people[0] : undefined), { hours: HOURS });
    const flow = readFlow(raw);
    assert.equal(arrivesWith(flow), 'owner');
    assert.match(must(guessLine(flow, arriveMatters(flow))), /such as when contracts come in \(when Owner works\)\./);
    const done = must(doneAll(flow));
    assert.equal(
      matterLine(flow, must(guessAll(done))),
      'If contracts came in at any hour and not in Owner’s hours, a typical contract would take 11.4 hours longer.',
    );
  },
);

c.done();
console.log('ARRIVE HOURS OK');
