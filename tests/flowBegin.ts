// When a step begins, with no app: a step that takes time and isn't a wait begins in its person's hours on a day it may start,
// whether the person has a limit or not, so a case that reaches someone with no limit at night waits for their morning, in Time,
// Walk through and Simulate alike, and Where the time goes counts those hours as the wait for their day. A wait, a step of no
// time and a system's step begin at once, and so does a visit a case in progress is already partway through. On small flows,
// and on the pilots flow with Legal's review given some work to split.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { advance, type Event, nextAt, runCase, start } from '../src/kit/process/engine/run.ts';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { doneOf } from '../src/kit/process/views/simDone.ts';
import { splitOf, totalOf } from '../src/kit/process/views/simSplit.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilots, stepOf } from './support/simPilots.ts';

const c = checks();

// hour 0 is Monday 09:00 on the engine's clock, so 18 is Tuesday 03:00, 24 Tuesday 09:00 and 168 the next Monday 09:00
const TUE_3 = 18;
const TUE_9 = 24;

// `before` hours of a step with no limit that says nothing of work, so the case reaches the step under test at that hour; then
// the step under test, by `who`, and a last step that is a wait
const flowOf = (before: number, under: Record<string, unknown>, who: Record<string, unknown> = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Clock',
    people: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B', ...who },
    ],
    fields: [],
    steps: [
      { id: 's0', name: 'Before', by: 'a', takes: before, days: [] },
      { id: 's1', name: 'Under test', by: 'b', takes: 8, days: [], ...under },
    ],
    moves: [
      { id: 'm1', from: 's0', to: 's1' },
      { id: 'm2', from: 's1', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
const kase = (flow: Flow) => flow.cases[0] ?? assert.fail('no case');
const startOf = (events: Event[], step: string) => {
  const e = events.find(x => x.kind === 'start' && x.step === step);
  return e?.kind === 'start' ? e : assert.fail(`${step} never started`);
};
const beginsAt = (flow: Flow) => startOf(runCase(flow, kase(flow)).events, 's1');

await c.check('someone with no limit begins a step in their hours: at the next morning, or the Monday', () => {
  assert.equal(beginsAt(flowOf(18, {})).at, TUE_9, 'reached Tuesday 03:00, it begins at 09:00');
  assert.equal(beginsAt(flowOf(9, {})).at, TUE_9, 'reached Monday 18:00, it begins on Tuesday at 09:00');
  assert.equal(beginsAt(flowOf(121, {})).at, 168, 'reached Saturday 10:00, it begins on Monday at 09:00');
});

await c.check(
  'a case reached in their hours begins at once, and one on a day the step may not start waits for the day',
  () => {
    assert.equal(beginsAt(flowOf(4, {})).at, 4, 'reached Monday 13:00, in their hours');
    assert.equal(
      beginsAt(flowOf(TUE_3, { days: ['wed'] })).at,
      48,
      'a step only on a Wednesday begins at 09:00 that day',
    );
  },
);

await c.check('the start says how long the case waited for the day to begin', () => {
  assert.equal(beginsAt(flowOf(18, {})).day, 6, 'from Tuesday 03:00 to 09:00');
  assert.equal(beginsAt(flowOf(9, {})).day, 15, 'from Monday 18:00 to Tuesday 09:00');
  assert.equal(beginsAt(flowOf(121, {})).day, 47, 'from Saturday 10:00 to Monday 09:00');
  assert.equal(beginsAt(flowOf(4, {})).day, undefined, 'a step that begins when it is reached waited for nothing');
});

await c.check('a wait, a step of no time and a system’s step begin at once, whatever the hour', () => {
  assert.equal(beginsAt(flowOf(TUE_3, { work: 0 })).at, TUE_3, 'a wait is counted round the clock');
  assert.equal(beginsAt(flowOf(TUE_3, { takes: 0 })).at, TUE_3, 'a step that takes no time');
  assert.equal(beginsAt(flowOf(TUE_3, {}, { system: true })).at, TUE_3, 'a system works every hour');
  assert.equal(beginsAt(flowOf(TUE_3, { work: 0 })).day, undefined);
});

await c.check('Walk through begins the step when Time does, since the two run the same case', () => {
  const flow = flowOf(TUE_3, {});
  let s = start(flow, kase(flow));
  for (let at = nextAt(s); at !== undefined; at = nextAt(s)) s = advance(s, at);
  assert.deepEqual(s.events, runCase(flow, kase(flow)).events);
  assert.equal(startOf(s.events, 's1').at, TUE_9);
});

await c.check('a case placed partway through a step is not made to wait for the day of its person', () => {
  const flow = flowOf(0, {});
  const events = (more: Parameters<typeof start>[2]) => {
    let s = start(flow, kase(flow), more);
    for (let at = nextAt(s); at !== undefined; at = nextAt(s)) s = advance(s, at);
    return s.events;
  };
  const placed = startOf(events({ at: TUE_3, from: 's1', left: { step: 's1', takes: 4 } }), 's1');
  assert.equal(placed.at, TUE_3, 'the visit began before the run did, so it is under way at 03:00');
  assert.equal(placed.day, undefined);
  assert.equal(startOf(events({ at: TUE_3, from: 's1' }), 's1').at, TUE_9, 'a case that reaches the step then waits');
});

await c.check(
  'the rows of Where the time goes add up to the time of a case, with the hours for someone’s day to begin',
  () => {
    // Legal's review is given 4 hours of work, so the pilots have a split to draw, and the triage is a wait, which ends at any
    // hour, so that the idea owner is reached outside theirs: a short step that says no work ends in its person's hours
    const flow = pilots(raw => {
      stepOf(raw, 'legal').work = 4;
      stepOf(raw, 'triage').work = 0;
    });
    const results = Array.from({ length: 20 }, (_, run) => simulate(flow, run));
    const done = doneOf(flow, results);
    const split = done && splitOf(done, null);
    assert.ok(split, 'the pilots have a split');
    let [hours, cases] = [0, 0];
    for (const r of results)
      for (const k of r.cases)
        if (k.end !== undefined && k.hours !== undefined && !k.cut) {
          hours += k.hours;
          cases++;
        }
    const rows = split.rows.reduce((sum, r) => sum + totalOf(r), 0);
    assert.ok(
      Math.abs(rows - hours / cases) < 0.1,
      `the rows add up to ${rows} of the ${hours / cases} hours of a case`,
    );
    // the idea owner has no limit, so their step waits for nobody else but their day
    const ideaOwner =
      split.rows.find(r => r.name === 'Add the missing detail') ?? assert.fail('no row for the idea owner’s step');
    assert.ok(ideaOwner.day > 0 && ideaOwner.line === 0, `${ideaOwner.name}: ${ideaOwner.parts}`);
    assert.match(ideaOwner.parts, /hours for Idea owner’s day to begin/);
  },
);

c.done();
console.log('FLOW BEGIN OK');
