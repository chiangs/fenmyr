// The wait after a step's work, which Wait less and Do the work faster set apart from the work, with no app: it is how long a
// visit waits after its work is done, on average over the hours its person could begin it, so the nights inside the work are
// the work's and no wait. On a contract review that takes 2 days, read off a clock of its own that steps a quarter of an
// hour at a time; the time that keeps a wait and the wait a time keeps are each other's inverse on other clocks; a try sets
// the time that keeps the other part, in tenths of an hour, so a build that writes it is found; Where the time goes says the
// same wait as the try, with the nights inside the work apart from it and the parts adding up to the time of a case.
import assert from 'node:assert';
import { type Clock, spansOf, takesFor, waitAfter } from '../src/kit/process/engine/clock.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { partsOf, workFlow } from '../src/kit/process/engine/workTry.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { splitOf, totalOf } from '../src/kit/process/views/simSplit.ts';
import { partSteps } from '../src/kit/process/views/tryOptions.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

// a contract review that takes `takes` hours by Legal's ten people, so nobody queues, with `work` of them work, and no range
const reviewRaw = (work: number, takes = 48) => ({
  v: 1,
  name: 'Contracts',
  volume: { perWeek: 3, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
  people: [
    { id: 'owner', name: 'Owner' },
    { id: 'legal', name: 'Legal', people: { count: 10, cards: ['c'] } },
  ],
  fields: [],
  steps: [
    { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
    {
      id: 'review',
      name: 'Legal review',
      by: 'legal',
      takes,
      takesSaid: { cards: ['rev'] },
      takesRange: { from: takes, to: takes, cards: ['rev'] },
      work,
      workSaid: { cards: ['w'] },
      days: [],
    },
  ],
  moves: [
    { id: 'm1', from: 'submit', to: 'review' },
    { id: 'm2', from: 'review', to: 'done' },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
const contracts = (work: number, takes?: number): Flow => readFlow(reviewRaw(work, takes));
const reviewOf = (f: Flow) => f.steps.find(s => s.id === 'review') ?? assert.fail('no review');
const tried = (f: Flow, t: Try) => reviewOf(applyTries(f, [t]).flow);
const typical = (f: Flow) =>
  (doneAll(f) ?? assert.fail('no runs')).over.finished.typical?.middle ?? assert.fail('no time');
const near = (a: number | undefined, b: number, by: number, why: string) =>
  assert.ok(a !== undefined && Math.abs(a - b) <= by, `${why}: ${a} is not ${b}`);

// Legal's week, stepped a quarter of an hour at a time from Monday 00:00: 09:00 to 17:00, Monday to Friday. Work done in a
// quarter that is open counts, and a visit's span is the time from its begin to the end of its last quarter.
const open = (h: number) => Math.floor(h / 24) % 7 < 5 && h % 24 >= 9 && h % 24 < 17;
function spanFrom(begin: number, work: number): number {
  let [done, t] = [0, begin];
  while (done < work - 1e-9) {
    if (open(t)) done += 0.25;
    t += 0.25;
  }
  return t - begin;
}
// what the visits wait after their work when they begin at each open quarter of the week in turn
function waitBy(work: number, takes: number): number {
  const waits: number[] = [];
  for (let q = 0; q < 7 * 24 * 4; q++) if (open(q / 4)) waits.push(Math.max(0, takes - spanFrom(q / 4, work)));
  return waits.reduce((sum, w) => sum + w, 0) / waits.length;
}

await c.check('the wait is what the visits wait on average after their work, not the time less the work', () => {
  // 2 days of 16 h of work leave nothing to wait for when begun at 09:00, nearly nothing on average, and the fewer hours of
  // work, the more of the 48 h are wait; "the time less the work" would have said 32, 36, 40 and 46 h
  for (const [work, wait] of [
    [16, 0.4],
    [12, 9.6],
    [8, 19.9],
    [2, 41.2],
  ] as const) {
    const f = contracts(work);
    const parts = partsOf(f, reviewOf(f)) ?? assert.fail('no parts');
    assert.equal(parts.work, work);
    near(parts.wait, wait, 0.05, `${work} h of work wait on average`);
    near(parts.wait, waitBy(work, 48), 1e-6, `${work} h of work wait, counted a quarter of an hour at a time`);
  }
});

await c.check('Wait less shortens the typical case where there is a wait to cut', () => {
  const f = contracts(12);
  const before = typical(f);
  const half = typical(applyTries(f, [{ kind: 'wait', step: 'review', hours: 4.8 }]).flow);
  const none = typical(applyTries(f, [{ kind: 'wait', step: 'review', hours: 0 }]).flow);
  assert.ok(half < before, `half of its wait makes it ${half} h, from ${before} h`);
  assert.ok(none <= half, `none of its wait makes it ${none} h, half ${half} h`);
});

await c.check('Where the time goes and the try say the same wait, and the nights in the work are apart from it', () => {
  // 26 weeks of contracts, each begun in Legal's day: one that begins late in a day has its work paused overnight, and what
  // the step takes after its work is done is the wait, the same hours "Wait less" offers to cut, to a few minutes over the
  // hours the visits happened to begin at
  for (const [work, wait, paused] of [
    [12, 9.6, 37.3],
    [2, 41.2, 5.4],
  ] as const) {
    const f = contracts(work);
    const done = doneAll(f) ?? assert.fail('no runs');
    const row = splitOf(done, null)?.rows.find(r => r.step === 'review') ?? assert.fail('no row for the review');
    const parts = partsOf(f, reviewOf(f)) ?? assert.fail('no parts');
    near(row.rest, parts.wait, 0.3, `${work} h of work: the wait Where the time goes shows, and the try's`);
    near(parts.wait, wait, 0.05, `${work} h of work: the try's wait`);
    near(row.paused, paused, 0.05, `${work} h of work: the nights and weekends inside it`);
    assert.equal(row.work, work);
    assert.match(
      row.parts,
      new RegExp(`^${work} hours of work, paused [\\d.]+ hours outside Legal’s hours, [\\d.]+ hours waiting`),
    );
    // each hour is one part's: the parts of the review are all of the time of a case that finished
    const [hours, cases] = done.results
      .flatMap(r => r.cases)
      .reduce(
        ([sum, n], k) => (k.end !== undefined && k.hours !== undefined && !k.cut ? [sum + k.hours, n + 1] : [sum, n]),
        [0, 0],
      );
    near(totalOf(row), hours / cases, 0.05, `${work} h of work: the parts and the time of a case`);
  }
});

await c.check('a step its work fills offers no wait worth cutting', () => {
  const f = contracts(16);
  assert.equal(partSteps(f, 'wait')[0]?.label, 'Legal review, now waits 24 min', 'under an hour of its 48 h');
  // the quickest 16 h of work can be done in is 32 h, begun at 09:00, so that is the time that keeps no wait
  const cut = tried(f, { kind: 'wait', step: 'review', hours: 0 });
  assert.equal(cut.takes, 32);
  assert.ok(typical(applyTries(f, [{ kind: 'wait', step: 'review', hours: 0 }]).flow) <= typical(f));
  // and less work takes as much off its time where no wait is left to keep
  const full = contracts(48, 48);
  assert.equal(partsOf(full, reviewOf(full))?.wait, 0);
  assert.equal(tried(full, { kind: 'work', step: 'review', hours: 40 }).takes, 40);
});

await c.check('the time that keeps a wait and the wait a time keeps are each other’s inverse', () => {
  const clocks: Record<string, Clock> = {
    'an office day': { days: [0, 1, 2, 3, 4], from: 9, to: 17 },
    'three short days': { days: [1, 3, 5], from: 10, to: 14.5 },
    'round the clock': { days: [0, 1, 2, 3, 4, 5, 6], from: 0, to: 24 },
    'a night shift': { days: [0, 1, 2, 3, 4], from: 20, to: 24 },
  };
  for (const [name, clock] of Object.entries(clocks)) {
    for (const work of [0.5, 2, 12, 16, 40]) {
      const spans = spansOf(clock, work);
      assert.ok(
        spans.every((s, i) => s >= work && s >= (spans[i - 1] ?? 0)),
        `${name}, ${work} h: from the quickest`,
      );
      for (const wait of [0, 1, 4.8, 9.6, 30, 100]) {
        near(waitAfter(spans, takesFor(spans, wait)), wait, 1e-4, `${name}, ${work} h of work, a wait of ${wait} h`);
      }
    }
  }
  // round the clock the work is never paused, so the wait is the time less the work, as it was counted before
  assert.deepEqual(new Set(spansOf(clocks['round the clock'] ?? assert.fail('no clock'), 6)), new Set([6]));
  assert.equal(waitAfter([6], 10), 4);
  assert.equal(takesFor([6], 4), 10);
  // a person who never works has no hours to pause the work: it is all they have
  assert.deepEqual(spansOf({ days: [], from: 9, to: 17 }, 5), [5]);
  assert.deepEqual(spansOf({ days: [0], from: 9, to: 9 }, 5), [5]);
});

await c.check('a try’s time is in tenths of an hour, so a build that writes it is found', () => {
  const f = contracts(12);
  for (const t of [
    { kind: 'wait', step: 'review', hours: 4.8 },
    { kind: 'wait', step: 'review', hours: 0 },
    { kind: 'wait', step: 'review', hours: 13 },
    { kind: 'work', step: 'review', hours: 6 },
    { kind: 'work', step: 'review', hours: 5.5 },
  ] as const) {
    const made = workFlow(f, t);
    assert.ok(typeof made !== 'string', `${t.kind} to ${t.hours} h: ${made}`);
    const { takes } = reviewOf(made);
    assert.ok(Math.abs(takes * 10 - Math.round(takes * 10)) < 1e-9, `${t.kind} to ${t.hours} h takes ${takes} h`);
    // a build that wrote the time as written on the card, to a tenth, has made the try
    const written = {
      ...made,
      steps: made.steps.map(s => (s.id === 'review' ? { ...s, takes: Number(takes.toFixed(1)) } : s)),
    };
    assert.deepEqual(triesMade(f, [t], written).missed, [], `${t.kind} to ${t.hours} h`);
  }
});

c.done();
