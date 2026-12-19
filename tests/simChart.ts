// The lines of Waiting, week by week, and the rules under the charts, with no app: which people get a line (those whose line
// keeps growing, three at most, or else the one waited for longest), that the lines can be told apart without colour, the whole
// numbers up the side and the weeks along the bottom, the names at the lines' ends kept apart, the reading of a week, and the
// rules a made case broke and the cases that reach no end, each with one case to show.
import assert from 'node:assert';
import type { SimResult } from '../src/kit/process/engine/simulate.ts';
import { doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { apart, linesOf, metOrder, reading, xTicks, yAxis } from '../src/kit/process/views/simLines.ts';
import { middleOf, ruleRows, shownCase } from '../src/kit/process/views/simRules.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { sim } from './support/simFlow.ts';
import { busyExpense, looseLimits, noLimits, pilots, pilotsDone } from './support/simPilots.ts';

const c = checks();

await c.check('a line for each person whose queue grows, from the middle run, in the order a case meets them', () => {
  const done = pilotsDone();
  assert.deepEqual(metOrder(done.flow), ['triage', 'owner', 'assessors', 'security', 'legal', 'board']);
  const lines = linesOf(done);
  assert.deepEqual(
    lines.map(l => l.name),
    ['Legal', 'Governance board'],
  );
  assert.equal(lines[0]?.values.length, 27, 'weeks 0 to 26');
  assert.deepEqual(lines[0]?.values.slice(0, 6), [0, 1, 1, 0, 1, 1]);
  assert.deepEqual(
    lines.map(l => l.values.at(-1)),
    [22, 14],
  );
  assert.equal(new Set(lines.map(l => l.colour)).size, lines.length, 'each in a colour of its own');
  assert.equal(
    new Set(lines.map(l => l.dash)).size,
    lines.length,
    'and a dash pattern of its own, so colour is not all there is',
  );
});

await c.check('when none grows, the one waited for longest has the line, and with no limits there is none', () => {
  assert.deepEqual(
    linesOf(pilotsDone(looseLimits)).map(l => l.name),
    ['Assessment team'],
  );
  assert.deepEqual(linesOf(pilotsDone(noLimits)), []);
});

await c.check('no more than three lines, the three that end highest, still in the order a case meets them', () => {
  const people = ['legal', 'board', 'security', 'assessors'];
  const queue = (person: string, last: number) => ({
    person,
    waiting: [0, last],
    reachedPerWeek: 5,
    canTakePerWeek: 1,
    waitingAtLast: last,
    reachedAt: [],
    begunAt: [],
  });
  const result: SimResult = {
    weeks: 1,
    ends: [],
    rules: [],
    cases: [],
    queues: people.map((p, i) => queue(p, [30, 5, 20, 10][i] ?? 0)),
  };
  const done = doneOf(
    pilots(),
    Array.from({ length: 10 }, () => result),
  );
  assert.ok(done);
  assert.deepEqual(
    linesOf(done).map(l => l.person),
    ['assessors', 'security', 'legal'],
    'the board, which ends lowest, has none',
  );
});

await c.check('the side has whole numbers and the least round step that gives at most five', () => {
  assert.deepEqual(yAxis(0), { top: 1, ticks: [0, 1] });
  assert.deepEqual(yAxis(3), { top: 3, ticks: [0, 1, 2, 3] });
  assert.deepEqual(yAxis(19), { top: 20, ticks: [0, 5, 10, 15, 20] });
  assert.deepEqual(yAxis(33), { top: 40, ticks: [0, 10, 20, 30, 40] });
  assert.deepEqual(yAxis(1000).ticks, [0, 200, 400, 600, 800, 1000]);
  for (const most of [0, 1, 7, 12, 99, 101, 2500])
    assert.ok(yAxis(most).ticks.every(Number.isInteger), `whole numbers for ${most}`);
});

await c.check('the bottom has week 0, every so many weeks and the last week', () => {
  assert.deepEqual(xTicks(26), [0, 5, 10, 15, 20, 26]);
  assert.deepEqual(xTicks(12), [0, 2, 4, 6, 8, 10, 12]);
  assert.deepEqual(xTicks(1), [0, 1]);
  assert.deepEqual(xTicks(52), [0, 13, 26, 39, 52]);
});

await c.check(
  'the names at the ends of the lines are kept apart and inside the chart, in the order the lines are',
  () => {
    assert.deepEqual(apart([10, 12, 40], 15, 0, 100), [10, 25, 40]);
    assert.deepEqual(apart([40, 10, 12], 15, 0, 100), [40, 10, 25], 'each name stays with its line');
    assert.deepEqual(apart([98, 99], 15, 0, 100), [85, 100], 'and not past the bottom of the chart');
    assert.deepEqual(apart([5], 15, 10, 100), [10], 'or the top');
  },
);

await c.check('a week is read as each line’s number', () => {
  const lines = linesOf(pilotsDone());
  assert.equal(reading(lines, 0), 'Week 0: Legal 0, Governance board 0');
  assert.equal(reading(lines, 26), 'Week 26: Legal 22, Governance board 14');
});

const expenseDone = () => need(doneAll(readFlow(busyExpense())));
const need = <T>(x: T | undefined): T => {
  if (x === undefined) assert.fail('no runs');
  return x;
};

await c.check(
  'each rule a case broke is a line with how many of the cases, and the cases that reach no end are one too',
  () => {
    assert.deepEqual(
      ruleRows(expenseDone()).map(r => r.words),
      [
        'Over £1,000 is paid only after finance approves: broken in 5 of 42 cases',
        'Every rejection tells Sam why: broken in 15 of 42 cases',
      ],
      'of the cases after the first 2 weeks, which are left out while the queues fill',
    );
    const stops = readFlow(
      sim({
        volume: { perWeek: 5, weeks: 2, cards: ['x'] },
        moves: [{ id: 'check-review', from: 'check', to: 'review' }],
      }),
    );
    assert.deepEqual(
      ruleRows(need(doneAll(stops))).map(r => r.words),
      ['Never reach an end: 11 of 11 cases'],
    );
    assert.deepEqual(ruleRows(pilotsDone()), [], 'nothing when there are none');
  },
);

await c.check('Show one opens a made case: what it was, where it went and when, and where the rule broke', () => {
  const done = expenseDone();
  const row = ruleRows(done).find(r => r.words.startsWith('Every rejection'));
  assert.ok(row);
  const shown = shownCase(done.flow, middleOf(done), row.first);
  assert.equal(shown.title, 'Case 10, started in week 3', 'the first to break it after the weeks left out');
  assert.equal(shown.facts, 'Amount £1,000, Purpose Laptop stand, Receipt yes');
  // Sam and Priya each handle 2 a week, so the case waits 2.4 weeks for its first step
  assert.deepEqual(
    shown.steps.map(s => [s.text, s.when, s.broke]),
    [
      ['Submit expense, Sam', 'after 2.4 weeks', false],
      ['Manager approves, Priya', 'after 2.4 weeks', false],
      ['Reached Rejected', 'after 2.6 weeks', false],
      ['Broke the rule: Every rejection tells Sam why', 'after 2.6 weeks', true],
    ],
  );
  const stops = readFlow(
    sim({
      volume: { perWeek: 5, weeks: 2, cards: ['x'] },
      moves: [{ id: 'check-review', from: 'check', to: 'review' }],
    }),
  );
  const open = need(doneAll(stops));
  const none = ruleRows(open)[0];
  assert.ok(none);
  assert.equal(shownCase(open.flow, middleOf(open), none.first).steps.at(-1)?.text, 'Nothing leads on from Review');
});

c.done();
