// Where a case's time goes in a simulation, worked out by hand with no app: each step's time split into the wait in its
// person's line, of which the hours before the person's day began are told apart, its work, the nights and weekends that work
// pauses over, and the rest of its time, which keeps nobody busy, or left whole when the step doesn't say how much is work; the hours someone was working on each case, two
// pieces of work at once counting once; the share of its time the middle case is worked on; and how busy a role is over the
// weeks cases come in. The repairs fixture's boiler is worked through step by step, and on 100 runs of it the steps add up to
// what each case waited and was worked on.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Hours } from '../src/kit/process/engine/flow.ts';
import { overRuns } from '../src/kit/process/engine/overRuns.ts';
import { madeFor, type SimResult, type StepTime, simulate, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { covered, hasWork, workIn } from '../src/kit/process/engine/work.ts';
import { checks } from './support/checks.ts';
import { madeAt, queueFlow } from './support/queueFlow.ts';
import { readFlow } from './support/readFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();

const done = (from: string, to = 'done') => ({ id: `${from}-${to}`, from, to });
const desk = (count: number) => ({ id: 'desk', name: 'Desk', people: { count, cards: ['n'] } });
const oneStep = (count: number, takes: number, work?: number) =>
  queueFlow(
    [desk(count)],
    [{ id: 'do', name: 'Do', by: 'desk', takes, ...(work === undefined ? {} : { work }) }],
    [done('do')],
  );
const at = (...hours: Hours[]) => hours.map((h, i) => madeAt(i + 1, h));
const steps = (r: SimResult): StepTime[] => r.steps ?? assert.fail('no steps');
const busy = (r: SimResult, person = 'desk') => r.queues.find(q => q.person === person)?.busy;
const repairs = () => readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8')));

await c.check('a step’s time is split into the wait in line, the work and the rest, which keeps nobody busy', () => {
  // one person, three cases at once, 2 hours of work in 2 days: they begin at 0, 2 and 4
  const r = simulateCases(oneStep(1, 48, 2), at(0, 0, 0), 1);
  assert.deepEqual(steps(r), [
    { end: 'done', step: 'do', line: 6, closed: 0, until: 0, work: 6, paused: 0, rest: 138, untold: 0 },
  ]);
  assert.deepEqual(
    r.cases.map(k => [k.hours, k.worked]),
    [
      [48, 2],
      [50, 2],
      [52, 2],
    ],
    'each case is worked on for its 2 hours, however long it waited',
  );
});

await c.check('the nights and weekends inside a step’s work are paused, once, and the wait is what comes after', () => {
  // ten people in the office day, so nobody is in line, and 12 hours of work in `takes`
  const office = (takes: number) =>
    queueFlow(
      [{ ...desk(10), hours: { from: 9, to: 17, cards: ['hours'] } }],
      [{ id: 'do', name: 'Do', by: 'desk', takes, work: 12 }],
      [done('do')],
    );
  const row = (paused: number, rest: number) => [
    { end: 'done', step: 'do', line: 0, closed: 0, until: 0, work: 12, paused, rest, untold: 0 },
  ];
  // begun on the Monday at 13:00, hour 4: 4 hours that day, the night, then 8 on the Tuesday to 17:00, 28 hours in all, so 16
  // are paused and the 20 after them are the wait
  const monday = simulateCases(office(48), at(4), 1);
  assert.deepEqual(steps(monday), row(16, 20));
  // begun on the Friday at 13:00, hour 100, it is paused through the weekend too: 4 hours that day, 64 to Monday 09:00, then
  // 8, so 76 hours in all and the wait is the 24 a time of 100 leaves
  const friday = simulateCases(office(100), at(100), 1);
  assert.deepEqual(steps(friday), row(64, 24));
  // the parts are the case's time, with no hour in two of them
  for (const [r, hours] of [
    [monday, 48],
    [friday, 100],
  ] as const) {
    const [t] = steps(r);
    assert.equal((t?.line ?? 0) + (t?.work ?? 0) + (t?.paused ?? 0) + (t?.rest ?? 0), hours);
    assert.equal(r.cases[0]?.hours, hours);
  }
  // a time the work fills has no wait: all the step takes after its work is the nights in it
  assert.deepEqual(steps(simulateCases(office(28), at(4), 1)), row(16, 0));
});

await c.check('a step that doesn’t say how much is work is left whole, and its person’s line still counts', () => {
  // a stamp after it that is work, so that the flow says something of work
  const flow = queueFlow(
    [{ id: 'clerk', name: 'Clerk', handles: { cases: 1, per: 'day', cards: ['n'] } }],
    [
      { id: 'file', name: 'File it', by: 'clerk', takes: 5 },
      { id: 'stamp', name: 'Stamp it', by: 'clerk', takes: 1, work: 1, workSaid: { cards: ['n'] } },
    ],
    [done('file', 'stamp'), done('stamp')],
  );
  const r = simulateCases(flow, at(0, 0), 1);
  // the clerk begins one a day, so the second waits a day
  assert.deepEqual(
    steps(r).find(t => t.step === 'file'),
    { end: 'done', step: 'file', line: 24, closed: 0, until: 0, work: 0, paused: 0, rest: 0, untold: 10 },
  );
  assert.deepEqual(
    r.cases.map(k => k.worked),
    [1, 1],
    'only the stamp is said to be work',
  );
  // a flow that says nothing of work adds nothing up
  const none = queueFlow(
    [{ id: 'clerk', name: 'Clerk', handles: { cases: 1, per: 'day', cards: ['n'] } }],
    [{ id: 'file', name: 'File it', by: 'clerk', takes: 5 }],
    [done('file')],
  );
  assert.equal(hasWork(none), false);
  const nothing = simulateCases(none, at(0, 0), 1);
  assert.deepEqual([nothing.steps, nothing.cases.map(k => k.worked)], [undefined, [undefined, undefined]]);
});

await c.check('the work of a visit: its own, all of a people step’s time as a guess, or none said', () => {
  const flow = repairs();
  const step = (id: string) => flow.steps.find(s => s.id === id) ?? assert.fail(id);
  assert.deepEqual(workIn(flow, step('triage'), 4), { hours: 1, guess: false });
  assert.deepEqual(workIn(flow, step('triage'), 0.5), { hours: 0.5, guess: false }, 'a case’s own time caps it');
  assert.deepEqual(workIn(flow, step('visit'), 6), { hours: 6, guess: true }, 'decision B');
  assert.deepEqual(workIn(flow, step('parts'), 48), { hours: 0, guess: false }, 'a wait');
  assert.equal(workIn(flow, step('sign'), 1), undefined, 'the manager has no people and the step says nothing');
  assert.equal(hasWork(flow), true);
});

await c.check('two pieces of work at once count once', () => {
  assert.equal(
    covered([
      [5, 6],
      [0, 2],
      [1, 3],
    ]),
    4,
  );
  assert.equal(
    covered([
      [0, 4],
      [1, 2],
    ]),
    4,
  );
  assert.equal(covered([]), 0);
});

await c.check('the repairs boiler, alone: 13 of its 97 hours are work, by hand', () => {
  const flow = repairs();
  const r = simulateCases(flow, [madeAt(1, 0, { choices: { visit: ['Needs parts', 'Fixed'] } })], 1);
  // triage 4 (1 work) from Monday 09:00, visit 6 (all its working hours, a guess) from 13:00 to 17:00 and Tuesday 09:00 to
  // 11:00, parts 48 (a wait) to Thursday 11:00, the visit again from 11:00 to 17:00, and sign 1 (not said), which waits for
  // the manager's Friday 09:00 (16 hours)
  const row = (step: string, line: number, closed: number, [work, paused, rest]: number[], untold: number) => ({
    end: 'done',
    step,
    line,
    closed,
    until: 0,
    work: work ?? 0,
    paused: paused ?? 0,
    rest: rest ?? 0,
    untold,
  });
  // the first visit's night, Monday 17:00 to Tuesday 09:00, is a pause in its work and no wait
  assert.deepEqual(steps(r), [
    row('report', 0, 0, [0, 0, 0], 0),
    row('triage', 0, 0, [1, 0, 3], 0),
    row('visit', 0, 0, [12, 16, 0], 0),
    row('parts', 0, 0, [0, 0, 48], 0),
    row('sign', 16, 16, [0, 0, 0], 1),
  ]);
  assert.deepEqual([r.cases[0]?.hours, r.cases[0]?.worked], [97, 13]);
  const share = overRuns([r])?.finished.working;
  assert.deepEqual(share, { middle: 13 / 97, low: 13 / 97, high: 13 / 97 });
});

await c.check(
  'the wait in line is split into the hours before its person’s day began and the rest, none for a meeting',
  () => {
    const hours = { from: 9, to: 17, cards: ['hours'] };
    // two cases reach one person at 17:00 on the Monday, hour 8. Their day begins at 09:00 on the Tuesday, hour 24, for both: 16
    // hours each. The first begins then and is done at 26, so the second, which can be begun from 26, waits 2 hours more.
    const desk = queueFlow(
      [{ id: 'desk', name: 'Desk', people: { count: 1, cards: ['n'] }, hours }],
      [{ id: 'do', name: 'Do', by: 'desk', takes: 2, work: 2 }],
      [done('do')],
    );
    const r = simulateCases(desk, at(8, 8), 1);
    assert.deepEqual(steps(r), [
      { end: 'done', step: 'do', line: 34, closed: 32, until: 0, work: 4, paused: 0, rest: 0, untold: 0 },
    ]);
    assert.deepEqual(
      r.cases.map(k => [k.waited.desk, k.closed?.desk]),
      [
        [16, 16],
        [18, 16],
      ],
      'the same split in each case',
    );
    // a meeting begins a case only at a meeting, so none of what a case waits for it is "before it could begin"
    const board = queueFlow(
      [{ id: 'board', name: 'Board', meets: { everyWeeks: 1, upTo: 5, cards: ['n'] }, hours }],
      [{ id: 'do', name: 'Do', by: 'board', takes: 1 }],
      [done('do')],
    );
    const met = simulateCases(board, at(8), 1, undefined, 0, true);
    assert.deepEqual(steps(met), [
      { end: 'done', step: 'do', line: 160, closed: 0, until: 0, work: 0, paused: 0, rest: 0, untold: 1 },
    ]);
  },
);

await c.check('a case in progress as the run begins waits no negative time and no more for a day than in line', () => {
  // one placed in the line in front of a person who works Tuesday to Friday, reached on the Monday, hour 0: the run's clock
  // counts the 24 hours to the Tuesday from there, in the wait and in the part before the day begins, and no more
  const flow = queueFlow(
    [{ id: 'desk', name: 'Desk', people: { count: 1, cards: ['n'] }, hours: { from: 9, to: 17, cards: ['hours'] } }],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 2, work: 2, days: ['tue', 'wed', 'thu', 'fri'] }],
    [done('do')],
  );
  const placed = { ...madeAt(1, 0), going: true as const, from: 'do' };
  const r = simulateCases(flow, [placed], 1, undefined, 0, true);
  assert.deepEqual(
    r.leftOut?.map(k => [k.waited.desk, k.closed?.desk]),
    [[24, 24]],
  );
  assert.deepEqual(r.steps, [], 'and left out of where the time goes, as of every figure');
  // and over runs of a board with cases in line and in steps, in every case and every step
  const raw = pilotsRaw();
  part(raw, 'volume').inProgress = { count: 30, cards: ['queue'] };
  const pilots = readFlow(raw);
  let [placedIn, beforeDay] = [0, 0];
  for (let run = 0; run < 10; run++) {
    placedIn += madeFor(pilots, run).filter(m => m.going && m.from !== undefined).length;
    // the pilots flow says nothing of work, so it is asked for where the time goes
    const result = simulateCases(pilots, madeFor(pilots, run), undefined, undefined, 0, true);
    for (const k of [...result.cases, ...(result.leftOut ?? [])])
      for (const [person, waited] of Object.entries(k.waited)) {
        const closed = k.closed?.[person];
        if (closed === undefined) continue;
        assert.ok(closed >= 0 && closed <= waited, `run ${run}, ${k.name}, ${person}: ${closed} of ${waited}`);
        beforeDay += closed;
      }
    for (const t of steps(result)) assert.ok(t.closed >= 0 && t.closed <= t.line, `run ${run}, ${t.step}: ${t.closed}`);
  }
  assert.ok(placedIn > 0 && beforeDay > 0, `${placedIn} placed, ${beforeDay} h before a day began`);
});

await c.check('the share worked on is the middle case’s, by that share', () => {
  const r = simulateCases(oneStep(1, 48, 2), at(0, 0, 0), 1);
  // 2 of 48, 2 of 50 and 2 of 52 hours
  assert.equal(overRuns([r])?.finished.working?.middle, 2 / 50);
});

await c.check('one person with 3 hours of work a weekday is busy 15 of their 120 hours, and two half that', () => {
  const weekdays = at(0, 24, 48, 72, 96);
  assert.equal(busy(simulateCases(oneStep(1, 3, 3), weekdays, 1)), 15 / 120);
  assert.equal(busy(simulateCases(oneStep(2, 3, 3), weekdays, 1)), 15 / 240);
  assert.equal(busy(simulateCases(oneStep(1, 48, 2), weekdays, 1)), 10 / 120, 'only the work keeps them busy');
  assert.equal(busy(simulateCases(oneStep(1, 3, 3), weekdays, 2)), 15 / 240, 'over every week cases come in');
});

await c.check('work past the last week counts only up to its end, and a role is never busier than always', () => {
  // begun at 23:00 on the Friday, hour 110, 60 hours of work take the hour to midnight, then none of the weekend the role
  // doesn't work, then Monday from 00:00, hour 159, to the week's end at 168
  assert.equal(busy(simulateCases(oneStep(1, 60, 60), at(110), 1)), 10 / 120);
  // 200 hours of work run through the weekend, which the role doesn't work, and fill the whole week
  assert.equal(busy(simulateCases(oneStep(1, 200, 200), at(0), 1)), 1);
  const flood = busy(simulateCases(oneStep(1, 3, 3), at(...Array.from({ length: 100 }, (_, i) => i)), 1)) ?? 0;
  assert.equal(flood, 1, 'a flooded role is busy all of its hours, and no more');
});

await c.check('the manager, who handles 40 a week, has the share of them its repairs use', () => {
  const r = simulate(repairs(), 0);
  const manager = busy(r, 'manager') ?? assert.fail('no share');
  assert.ok(manager > 0 && manager < 0.5, `${manager}`);
  assert.ok((busy(r, 'desk') ?? 0) > 0);
  assert.ok((busy(r, 'fixer') ?? 0) > 0);
});

await c.check(
  'on 100 runs of repairs, the steps add up to what each case that finished waited, before a day began and was worked on',
  () => {
    const flow = repairs();
    for (let run = 0; run < 100; run++) {
      const r = simulate(flow, run);
      const fixed = r.cases.filter(k => k.end === 'done' && k.cut === undefined);
      // to the thousandth, from the sums kept to the millionth, so that a sum on the edge of a thousandth doesn't round apart
      const sum = (xs: number[]) => Math.round(Math.round(xs.reduce((a, b) => a + b, 0) * 1e6) / 1e3) / 1e3;
      const rows = steps(r);
      assert.equal(
        sum(rows.map(t => t.line)),
        sum(fixed.flatMap(k => Object.values(k.waited))),
        `run ${run}: the line`,
      );
      assert.equal(
        sum(rows.map(t => t.closed)),
        sum(fixed.flatMap(k => Object.values(k.closed ?? {}))),
        `run ${run}: the part of the line before a day began`,
      );
      // one step at a time, so no two pieces of work overlap
      assert.equal(sum(rows.map(t => t.work)), sum(fixed.map(k => k.worked ?? 0)), `run ${run}: the work`);
      const spans = sum(rows.map(t => t.work + t.paused + t.rest + t.untold + t.line));
      assert.equal(spans, sum(fixed.map(k => k.hours ?? 0)), `run ${run}: and with the rest, each case’s whole time`);
    }
  },
);

c.done();
console.log('FLOW WORK WAIT OK');
