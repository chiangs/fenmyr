// What many runs of a simulation say together: the typical time is the middle case's and the slowest tenth's is the nearest
// rank, each figure is its middle run's with the range 8 in 10 runs fall in, a figure nobody has is none and never 0 or NaN,
// the share that broke a rule counts the cases that closed, a line keeps growing when more reach it than it can take in
// 9 of 10 runs, and a case cut off at a step is counted on its own and in no figure of time. Then the pilots flow over 200 runs: the lines in front of Legal and the board grow, Legal's keeps growing,
// and doubling Legal clears Legal's and lengthens the board's. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { overRuns } from '../src/kit/process/engine/overRuns.ts';
import { type CaseResult, type Queue, type SimResult, simulate } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit, type Raw } from './support/simFlow.ts';

const c = checks();

// a case of a run by hand: the end it reached and its hours, either left out when it has none, and what else it has
const kase = (
  n: number,
  end: string | undefined,
  hours: number | undefined,
  more: Partial<CaseResult> = {},
): CaseResult => ({
  n,
  name: `Case ${n}`,
  start: 0,
  ...(end === undefined ? {} : { end }),
  ...(hours === undefined ? {} : { hours }),
  waited: {},
  path: [],
  broke: [],
  ...more,
});
const queue = (person: string, more: Partial<Queue> = {}): Queue => ({
  person,
  waiting: [],
  reachedPerWeek: 0,
  canTakePerWeek: 0,
  waitingAtLast: 0,
  reachedAt: [],
  begunAt: [],
  ...more,
});
const run = (cases: CaseResult[], queues: Queue[] = []): SimResult => ({
  weeks: 1,
  ends: ['a', 'b'],
  rules: ['r1', 'r2'],
  cases,
  queues,
});
const all = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
const spread = (middle: number, low: number, high: number) => ({ middle, low, high });

await c.check(
  'the typical time is the middle case’s and the slowest tenth’s the nearest rank, within a target as a share',
  () => {
    const ten = run(all(10, i => kase(i + 1, 'a', 10 * (i + 1))));
    const o = overRuns([ten], 55);
    assert.deepEqual(o?.finished.count, spread(10, 10, 10));
    assert.deepEqual(o?.finished.typical, spread(50, 50, 50), 'the 5th of 10, not between the 5th and 6th');
    assert.deepEqual(o?.finished.slowTenth, spread(90, 90, 90), 'the 9th of 10, over which only one case takes');
    assert.deepEqual(o?.finished.within, spread(0.5, 0.5, 0.5));
    const twelve = overRuns([run(all(12, i => kase(i + 1, 'a', i + 1)))], 12);
    assert.deepEqual(
      [twelve?.finished.typical?.middle, twelve?.finished.slowTenth?.middle],
      [6, 11],
      'ranks 6 and 11 of 12',
    );
    assert.deepEqual(twelve?.finished.within, spread(1, 1, 1), 'a case that takes the target exactly is within it');
    assert.equal(overRuns([ten])?.finished.within, undefined, 'with no target there is no share within it');
    assert.equal(overRuns([]), undefined, 'no runs, no figures');
  },
);

await c.check('each figure is its middle run’s and the range 8 in 10 runs fall in, and the middle run is named', () => {
  // run i has one case that takes i + 1 hours, the runs given out of order
  const order = [6, 2, 9, 4, 1, 10, 7, 3, 8, 5];
  const runs = order.map(h =>
    run([kase(h, 'a', h), kase(100 + h, 'b', 1000 + h), kase(200 + h, undefined, undefined)]),
  );
  const o = overRuns(runs);
  assert.deepEqual(o?.finished.count, spread(2, 2, 2));
  assert.deepEqual(o?.open, spread(1, 1, 1));
  assert.deepEqual(
    o?.ends.map(e => [e.end, e.times.typical]),
    [
      ['a', spread(5, 1, 9)],
      ['b', spread(1005, 1001, 1009)],
    ],
  );
  // the middle by typical time over both ends: each run's typical is its a case, the first of the 2 in hours
  assert.deepEqual(o?.finished.typical, spread(5, 1, 9));
  assert.equal(order[o?.middleRun ?? -1], 5, 'the run whose typical time is the middle one');
});

await c.check('a figure nobody has is none, never 0 or NaN, and a run without one leaves it to the others', () => {
  // no case finished: one ran out of clock, one stopped at a step that had no way on
  const o = overRuns(
    [run([kase(1, undefined, undefined), kase(2, undefined, 40)]), run([kase(1, undefined, undefined)])],
    100,
  );
  assert.deepEqual(o?.finished.count, spread(0, 0, 0), 'how many is a real 0');
  assert.deepEqual(
    [o?.finished.typical, o?.finished.slowTenth, o?.finished.within, o?.middleRun],
    [undefined, undefined, undefined, undefined],
  );
  assert.deepEqual(
    o?.ends.map(e => [e.end, e.times.typical, e.times.within]),
    [
      ['a', undefined, undefined],
      ['b', undefined, undefined],
    ],
  );
  assert.deepEqual(o?.open, spread(1, 1, 1));
  assert.ok(!JSON.stringify(o).includes('null'), 'nothing is NaN or infinite, which would be written as null');
  // only the third run ends at b: its figure is that run's alone
  const some = overRuns([run([kase(1, 'a', 10)]), run([kase(1, 'a', 20)]), run([kase(1, 'b', 70), kase(2, 'a', 30)])]);
  assert.deepEqual(
    some?.ends.map(e => [e.end, e.times.typical, e.times.count]),
    [
      ['a', spread(20, 10, 30), spread(1, 1, 1)],
      ['b', spread(70, 70, 70), spread(0, 0, 1)],
    ],
  );
});

await c.check(
  'the share that broke each rule counts the cases that closed, and the runs without any leave it out',
  () => {
    const closedIn = (broke: string[][], open = 0) =>
      run([
        ...broke.map((b, i) => kase(i + 1, 'a', 10, { broke: b })),
        ...all(open, i => kase(50 + i, undefined, undefined, { broke: ['r2'] })),
      ]);
    const o = overRuns([
      closedIn([['r1'], [], [], []], 4),
      closedIn([['r1', 'r2'], ['r1'], [], []]),
      closedIn([[], [], [], []]),
      run([kase(1, undefined, undefined)]),
    ]);
    // r1: 1 of 4, 2 of 4 and 0 of 4 closed; r2: 0, 1 of 4, 0 (an open case that broke it doesn't count); the last run has none closed
    assert.deepEqual(o?.rules, [
      { rule: 'r1', share: spread(0.25, 0, 0.5) },
      { rule: 'r2', share: spread(0, 0, 0.25) },
    ]);
    assert.deepEqual(overRuns([run([kase(1, undefined, undefined)])])?.rules, [{ rule: 'r1' }, { rule: 'r2' }]);
  },
);

await c.check(
  'a person’s wait is the average of the cases that reached them, and their line grows in 9 of 10 runs',
  () => {
    const lines = (growing: number) =>
      all(10, i =>
        run(
          [
            kase(1, 'a', 100, { waited: { legal: 10 * (i + 1) } }),
            kase(2, 'a', 100, { waited: { legal: 0 } }),
            kase(3, 'a', 100),
          ],
          [queue('legal', { reachedPerWeek: i < growing ? 3.5 : 3, canTakePerWeek: 3, waitingAtLast: i })],
        ),
      );
    const nine = overRuns(lines(9));
    assert.deepEqual(nine?.people, [
      {
        person: 'legal',
        wait: spread(25, 5, 45),
        inLine: spread(25, 5, 45),
        day: spread(0, 0, 0),
        waitingAtLast: spread(4, 0, 8),
        growing: true,
      },
    ]);
    assert.equal(overRuns(lines(8))?.people[0]?.growing, false, '8 of 10 is not enough');
    assert.equal(overRuns(lines(10))?.people[0]?.growing, true);
    assert.equal(
      overRuns([run([kase(1, 'a', 1)], [queue('legal')])])?.people[0]?.wait,
      undefined,
      'nobody reached them',
    );
  },
);

await c.check('a person’s wait is split into the part before they could have begun and the part in line', () => {
  const runs = all(10, i =>
    run(
      [
        kase(1, 'a', 100, { waited: { legal: 10 + i }, closed: { legal: 4 } }),
        kase(2, 'a', 100, { waited: { legal: 10 + i }, closed: { legal: 4 } }),
        // one who meets has none before, and so all of its wait in line
        kase(3, 'a', 100, { waited: { board: 30 } }),
      ],
      [queue('legal'), queue('board')],
    ),
  );
  const [legal, board] = overRuns(runs)?.people ?? [];
  assert.deepEqual(
    [legal?.wait, legal?.inLine, legal?.day],
    [spread(14, 10, 18), spread(10, 6, 14), spread(4, 4, 4)],
    'in line plus before is the whole wait',
  );
  assert.deepEqual([board?.wait, board?.inLine, board?.day], [spread(30, 30, 30), spread(30, 30, 30), spread(0, 0, 0)]);
  assert.equal(overRuns([run([kase(1, 'a', 1)], [queue('legal')])])?.people[0]?.day, undefined, 'nobody reached them');
});

await c.check(
  'a case cut off at a step is counted on its own, with the runs that had one, its share and the step most were cut at',
  () => {
    const cut = (n: number, step: string, hours = 99) =>
      kase(n, undefined, hours, { cut: { kind: 'visits', step, cap: 50 } });
    const ended = all(8, i => kase(i + 1, 'a', 10 * (i + 1)));
    const runs = [
      run([...ended, cut(20, 'b'), cut(21, 'a')]),
      run([...ended, cut(20, 'b'), kase(21, 'b', 500)]),
      run([...ended, kase(20, 'b', 500), kase(21, 'b', 500)]),
    ];
    const o = overRuns(runs);
    assert.deepEqual(o?.cut, { count: spread(1, 0, 2), runs: 2, share: 3 / 30, step: 'b' });
    assert.deepEqual(o?.open, spread(0, 0, 0), 'a case cut off is not open');
    // the figures of the cases that finished are those of the same runs with the cut cases left out altogether
    const without = overRuns(runs.map(r => run(r.cases.filter(k => k.cut === undefined))));
    assert.deepEqual([o?.finished, o?.ends], [without?.finished, without?.ends]);
    assert.deepEqual(
      overRuns([run(ended)])?.cut,
      { count: spread(0, 0, 0), runs: 0, share: 0 },
      'no case cut off, no step',
    );
  },
);

const pilots = (): Raw => JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));
const hundreds = (raw: Raw): SimResult[] => {
  const flow = read(raw);
  return all(200, i => simulate(flow, i + 1));
};
const legalOf = (cases: number) => edit(pilots(), 'people', 'legal', { handles: { cases, per: 'week', cards: [] } });
// the runs are made by the first check that needs them, so that a failure in making them is that check's
const lazily = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
const [baseRuns, doubledRuns] = [lazily(() => hundreds(pilots())), lazily(() => hundreds(legalOf(6)))];
const person = (r: ReturnType<typeof overRuns>, id: string) => r?.people.find(p => p.person === id);

await c.check(
  'the pilots flow over 200 runs: the line grows in front of Legal and the board, and Legal’s keeps growing',
  () => {
    const base = baseRuns();
    const o = overRuns(base, 1008);
    assert.equal(o?.runs, 200);
    const [legal, board] = [person(o, 'legal'), person(o, 'board')];
    assert.ok(
      (legal?.waitingAtLast.middle ?? 0) >= 8,
      `${legal?.waitingAtLast.middle} wait for Legal as the last idea starts`,
    );
    assert.ok((board?.waitingAtLast.middle ?? 0) >= 8, `${board?.waitingAtLast.middle} wait for the board`);
    assert.equal(legal?.growing, true, 'more reach Legal than it can take');
    for (const other of ['triage', 'assessors', 'security']) {
      assert.equal(person(o, other)?.growing, false, `${other} keeps up`);
      assert.ok((person(o, other)?.waitingAtLast.high ?? 99) <= 3, `${other} has few waiting`);
    }
    const middle = base[o?.middleRun ?? -1];
    assert.ok(middle, 'a middle run');
    // one run's line wanders, the middle run's too, so it is the runs' middle line that grows from week 10 to the last
    const lineAt = (week: number) =>
      base.map(r => r.queues.find(q => q.person === 'legal')?.waiting.at(week) ?? 0).toSorted((x, y) => x - y)[
        base.length / 2
      ];
    assert.ok((lineAt(-1) ?? 0) > 1.5 * (lineAt(10) ?? 99), `Legal's line grows: ${lineAt(10)} to ${lineAt(-1)}`);
    // the run in the middle by typical time is one whose typical time is the middle figure
    const own = base[o?.middleRun ?? -1]?.cases
      .flatMap(k => (k.end === undefined ? [] : [k.hours ?? 0]))
      .toSorted((a, b) => a - b);
    assert.equal(own?.[Math.ceil((own?.length ?? 0) / 2) - 1], o?.finished.typical?.middle);
    const approved = o?.ends.find(e => e.end === 'approved')?.times.typical;
    assert.ok(approved && approved.low < approved.middle && approved.middle < approved.high, JSON.stringify(approved));
    assert.ok(
      approved.middle > 4 * 168 && approved.middle < 12 * 168,
      `${approved.middle / 168} weeks for an approved idea`,
    );
  },
);

await c.check('doubling Legal clears the line in front of Legal and makes the board’s longer', () => {
  const [was, now] = [overRuns(baseRuns()), overRuns(doubledRuns())];
  assert.ok((person(was, 'legal')?.waitingAtLast.middle ?? 0) >= 8);
  assert.ok((person(now, 'legal')?.waitingAtLast.high ?? 99) <= 1, 'Legal keeps up in 9 of 10 runs');
  assert.equal(person(now, 'legal')?.growing, false);
  assert.ok((person(now, 'legal')?.wait?.middle ?? 1e9) < 24, 'a day or less at Legal, on average');
  assert.ok(
    (person(now, 'board')?.waitingAtLast.middle ?? 0) > 1.5 * (person(was, 'board')?.waitingAtLast.middle ?? 99),
  );
  assert.ok((person(now, 'board')?.wait?.middle ?? 0) > (person(was, 'board')?.wait?.middle ?? 1e9));
});

c.done();
