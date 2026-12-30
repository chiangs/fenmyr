// The step that brings a case in, with no app: a flow's first step, when a person who is not a system and has no limit does it,
// begins as the case comes in, at any hour, and its work is done then, so a claim that comes in at 03:00 doesn't wait for the
// morning of the person who submits it. It is the same whether a card says any hour or the panel tries it, and whether the step
// takes no time or a little. A case sent back to it waits for its person's hours, its days still hold it, a case in progress
// at it is as it was, and a first step by a role with people or by a system is as any other. Whose hours cases come in when no
// card says is tests/arriveHours.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import { bringsIn } from '../src/kit/process/engine/entry.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { mainOrder } from '../src/kit/process/engine/mainPath.ts';
import type { Event } from '../src/kit/process/engine/run.ts';
import { advance, runCase, start } from '../src/kit/process/engine/run.ts';
import { madeFor, simulate, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { spansOf } from '../src/kit/process/engine/time.ts';
import { partsOf, workFlow } from '../src/kit/process/engine/workTry.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { splitOf, totalOf } from '../src/kit/process/views/simSplit.ts';
import { doingOf } from '../src/kit/process/views/walkWords.ts';
import { spanPieces } from '../src/kit/process/views/workWords.ts';
import { HOURS, person, portalThenClerk, small, step, volume } from './support/arriveFlows.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');

const ANY_HOUR: Raw = { arrive: { at: 'always', cards: ['vol'] } };
const ALL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAYS = ALL_DAYS.slice(0, 5);
const typical = (flow: Flow): number => must(doneAll(flow)?.over.finished.typical?.middle);
const fixture = (name: string, more: Raw = {}): Flow =>
  readFlow({
    ...JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')),
    volume: volume(10, more),
  });

// the hour each case of run `run` came in and what happened to it
const casesOf = (flow: Flow, run: number): { at: number; events: Event[] }[] => {
  const made = madeFor(flow, run);
  return made.map((m, i) => ({ at: m.at, events: must(simulateCases(flow, made, undefined, i).events) }));
};
const startOf = (events: readonly Event[], id: string, visit = 1): number =>
  events.filter(e => e.kind === 'start' && e.step === id)[visit - 1]?.at ?? assert.fail(`${id} never started`);
const hourOfDay = (at: number): number => (at + 9) % 24;

// a customer who submits in `takes` hours, then a desk of one that works round the clock, busy 70% of it
const customer = (takes: number, more: Raw = {}): Flow =>
  readFlow(
    small(
      [
        person('cust'),
        person('desk', { people: { count: 1, cards: ['p'] }, hours: { from: 0, to: 24, cards: ['h'] } }),
      ],
      [
        step('submit', 'cust', { takes }),
        step('do', 'desk', { takes: 8, work: 8, workSaid: { cards: ['w'] }, days: ALL_DAYS }),
      ],
      { perWeek: 14.7, ...more },
    ),
  );

await c.check('the step that brings a case in is the first, when a person with no limit does it', () => {
  const by = (more: Raw): string | undefined =>
    bringsIn(readFlow(small([person('sam', more), person('clerk')], [step('ask', 'sam'), step('check', 'clerk')])));
  assert.equal(by({}), 'ask');
  assert.equal(by({ hours: HOURS }), 'ask', 'whatever hours they work');
  assert.equal(by({ system: true }), undefined, 'a system’s step is as it was');
  assert.equal(by({ people: { count: 2, cards: ['p'] } }), undefined, 'a role with people is staff');
  assert.equal(by({ handles: { cases: 5, per: 'week', cards: ['p'] } }), undefined, 'and one that handles a number');
  assert.equal(by({ meets: { everyWeeks: 1, upTo: 5, cards: ['p'] } }), undefined, 'and one that meets');
  assert.equal(bringsIn(readFlow(portalThenClerk())), undefined, 'a portal, then a clerk');
  for (const name of ['expense', 'leave', 'onboarding', 'clearance', 'pilots', 'repairs']) {
    const flow = fixture(name);
    assert.equal(mainOrder(flow)[0], flow.steps[0]?.id, `${name}: the first step is the first on its main path`);
  }
});

await c.check('a claim is submitted as it comes in, at any hour, in every run', () => {
  const flow = fixture('expense', ANY_HOUR);
  for (const run of [0, 1, 2]) {
    const cases = casesOf(flow, run);
    assert.ok(
      cases.some(k => hourOfDay(k.at) < 6),
      'some come in at night',
    );
    for (const { at, events } of cases) assert.equal(startOf(events, 'submit'), at, `run ${run}`);
  }
});

await c.check('a submit step of no time and one of a tenth of an hour give the same typical case', () => {
  for (const more of [{}, ANY_HOUR]) {
    const [none, some] = [typical(customer(0, more)), typical(customer(0.1, more))];
    assert.ok(Math.abs(some - none) < 1, `${none} and ${some} hours`);
  }
  const [office, any] = [typical(customer(0.1)), typical(customer(0.1, ANY_HOUR))];
  assert.ok(any < office - 5, `at any hour the desk's line is shorter: ${any} of ${office} hours`);
});

await c.check('the panel’s any-hour try gives what a card that says any hour gives', () => {
  for (const make of [(more?: Raw) => fixture('expense', more), (more?: Raw) => customer(0.1, more)]) {
    const tried = must(
      guessesOf(make()).find(t => t.key === 'arrive')?.higher ?? guessesOf(make()).find(t => t.key === 'arrive')?.lower,
    );
    assert.equal(typical(tried.flow), typical(make(ANY_HOUR)));
  }
});

await c.check('the panel says what night arrivals do to the rest of the expense flow, not to Sam', () => {
  const flow = fixture('expense');
  const effect = must(must(guessAll(must(doneAll(flow)))).effects.find(e => e.key === 'arrive'));
  // 11.1 hours when Sam's morning was in it
  assert.equal(effectLine(flow, effect), 'At any hour, a typical case would take 9.2 hours longer.');
});

await c.check('a case sent back to the first step waits for its person’s hours', () => {
  // the check ends at 20:00 on Monday, so the claim is Sam's again at night and waits for 09:00 on Tuesday
  const flow = readFlow({
    ...small(
      [person('sam'), person('desk', { system: true })],
      [step('ask', 'sam'), step('check', 'desk', { takes: 10 })],
    ),
    moves: [
      { id: 'm0', from: 'ask', to: 'check' },
      { id: 'back', from: 'check', to: 'ask', choice: 'Send back' },
      { id: 'ok', from: 'check', to: 'done', choice: 'Accept' },
    ],
    cases: [{ id: 'k', name: 'K', choices: { check: ['Send back', 'Accept'] } }],
  });
  const { events } = runCase(flow, must(flow.cases[0]));
  assert.deepEqual([startOf(events, 'ask'), startOf(events, 'ask', 2)], [0, 24]);
});

await c.check('the work of the first step is done as the case comes in, and Time and Walk through say so', () => {
  // 12 hours of work from Monday 09:00, which a day of 09:00 to 17:00 would end on Tuesday
  const raw = small([person('sam')], [step('ask', 'sam', { takes: 12, work: 12, workSaid: { cards: ['w'] } })]);
  const flow = readFlow(raw);
  const kase = must(flow.cases[0]);
  const run = runCase(flow, kase);
  assert.equal(run.hours, 12);
  assert.deepEqual(spanPieces(flow, must(spansOf(flow, run)[0])), { pieces: [[0, 12]], paused: 0 });
  assert.deepEqual(
    doingOf(advance(start(flow, kase), 10), 'sam').map(d => d.text),
    ['ask, 10 h so far'],
    'and is not paused at 19:00',
  );
});

await c.check('where the time goes adds up to a case’s time with the first step done at any hour', () => {
  const long = step('ask', 'sam', { takes: 12, work: 12, workSaid: { cards: ['w'] } });
  const flow = readFlow(small([person('sam'), person('clerk')], [long, step('check', 'clerk')], ANY_HOUR));
  const done = must(doneAll(flow));
  const rows = must(splitOf(done, null)).rows;
  const ends = done.results.flatMap(r => r.cases.flatMap(k => (k.hours === undefined ? [] : [k.hours])));
  const mean = ends.reduce((a, b) => a + b, 0) / ends.length;
  const sum = rows.reduce((a, r) => a + totalOf(r), 0);
  assert.ok(Math.abs(sum - mean) < 0.1, `${sum} of ${mean} hours`);
  assert.doesNotMatch(must(rows.find(r => r.step === 'ask')).parts, /paused|begin/);
});

await c.check('a first step by a role with people still queues, and begins in its hours', () => {
  const flow = readFlow(
    small([person('desk', { people: { count: 1, cards: ['p'] } })], [step('do', 'desk')], ANY_HOUR),
  );
  const cases = casesOf(flow, 0);
  for (const { events } of cases) {
    const hour = hourOfDay(startOf(events, 'do'));
    assert.ok(hour >= 9 && hour < 17, `begun at ${hour}`);
  }
  assert.ok(must(simulate(flow, 0).cases.find(k => hourOfDay(k.start) < 6)).waited.desk, 'after waiting for it');
});

await c.check('a first step that may start only on weekdays waits for Monday, and not for 09:00', () => {
  const flow = readFlow(small([person('sam')], [step('ask', 'sam', { days: WEEKDAYS })], ANY_HOUR));
  let weekend = 0;
  for (const { at, events } of casesOf(flow, 0)) {
    const day = Math.floor((at + 9) / 24);
    const over = day % 7 > 4;
    weekend += over ? 1 : 0;
    // the midnight that Monday begins at, or the hour it came in
    assert.equal(startOf(events, 'ask'), over ? (day - (day % 7) + 7) * 24 - 9 : at);
  }
  assert.ok(weekend > 0, 'some come in at a weekend');
});

await c.check('a case in progress at the first step as a run begins goes on in its person’s hours', () => {
  const ask = step('ask', 'sam', { takes: 12, work: 12, workSaid: { cards: ['w'] } });
  const flow = readFlow(small([person('sam')], [ask], { ...ANY_HOUR, inProgress: { count: 20, cards: ['ip'] } }));
  const made = madeFor(flow, 0);
  const at = made.findIndex(m => m.left !== undefined && (m.left.work ?? 0) > 8);
  const events = must(simulateCases(flow, made, undefined, at).events);
  const { work = 0 } = must(made[at]?.left);
  assert.ok(Math.abs(must(events.find(e => e.kind === 'finish')).at - (work + 16)) < 1e-6, 'after the night');
});

await c.check(
  'someone whose only step brings a case in has no hours row, until they do another or it comes back',
  () => {
    const listed = (steps: Raw[], more: Raw = {}): boolean =>
      assumptions(readFlow({ ...small([person('sam', { hours: HOURS }), person('clerk')], steps), ...more })).some(
        a => a.kind === 'hours' && a.id === 'sam',
      );
    const [ask, check] = [step('ask', 'sam'), step('check', 'clerk')];
    assert.equal(listed([ask, check]), false);
    assert.equal(listed([ask, check, step('sign', 'sam')]), true, 'a later step of theirs');
    const back = [
      { id: 'm0', from: 'ask', to: 'check' },
      { id: 'back', from: 'check', to: 'ask', choice: 'Send back' },
      { id: 'ok', from: 'check', to: 'done', choice: 'Accept' },
    ];
    assert.equal(listed([ask, check], { moves: back }), true, 'a case that can be sent back to them');
    const inProgress = { volume: volume(5, { inProgress: { count: 20, cards: ['ip'] } }) };
    assert.equal(
      listed([ask, check], inProgress),
      true,
      'a case that may be in progress at it, which goes on in their hours',
    );
  },
);

await c.check(
  'the wait after the work of the first step is what is left of its time, with no nights in the work',
  () => {
    const ask = step('ask', 'sam', { takes: 48, work: 12, workSaid: { cards: ['w'] } });
    const flow = readFlow(small([person('sam')], [ask]));
    assert.deepEqual(partsOf(flow, must(flow.steps[0])), { work: 12, wait: 36 });
    const none = workFlow(flow, { kind: 'wait', step: 'ask', hours: 0 });
    assert.equal(
      typeof none === 'string' ? none : none.steps[0]?.takes,
      12,
      'and with none of it the step is its work',
    );
  },
);

await c.check(
  'trying a limit on the person who brings cases in says what a card with it gives, their day and all',
  () => {
    const ask = step('ask', 'sam', { takes: 4, work: 4, workSaid: { cards: ['w'] } });
    const make = (more: Raw = {}) => readFlow(small([person('sam', more)], [ask], ANY_HOUR));
    const flow = make();
    const got = must(guessAll(must(doneAll(flow))));
    assert.match(
      must(matterLine(flow, got)),
      /^If Sam were 1 person and not free for every case at once, at any hour, a typical case would take \d+(\.\d)? hours longer\.$/,
    );
    // someone who also does a later step does that one in their hours already, so a limit doesn't take any hour from it
    const later = [step('start', 'sam', { takes: 0 }), step('check', 'sam', { takes: 4 })];
    const two = readFlow(small([person('sam')], later, ANY_HOUR));
    assert.match(
      must(matterLine(two, must(guessAll(must(doneAll(two)))))),
      /^If Sam were 1 person and not free for every case at once, a typical case /,
    );
    const tried = must(must(guessesOf(flow).find(t => t.key === 'limit:sam')).lower).flow;
    assert.equal(typical(tried), typical(make({ people: { count: 1, cards: ['p'] } })));
  },
);

await c.check(
  'the row of when cases come in says it is because the step of the person it names brings each one in',
  () => {
    const where = (raw: Raw): string => must(assumedOf(readFlow(raw)).rows.find(r => r.key === 'arrive')).where;
    assert.equal(
      where(small([person('sam', { hours: HOURS })], [step('ask', 'sam')])),
      'No card says when they come in, so when Sam works, as Sam’s first step brings each one in',
    );
    assert.equal(where(portalThenClerk()), 'No card says when they come in, so when Clerk works', 'not after a system');
  },
);

c.done();
