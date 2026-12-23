// A person's step that says no work and usually takes no longer than their working day is done in their hours, with no app: an
// 8-hour step by someone who works 09:00 to 17:00, reached on Monday at 16:00, ends on Tuesday at 16:00 and not at midnight, as
// one that says its work does. Whether it is short is a fact of the step, or of the case's own time for it, and never of the
// time a visit is drawn at, so a visit drawn longer than the day is still done in their hours and one to a longer step drawn
// shorter is not. A wait, a step longer than their day and a system's step run on the clock as they did. Where the time goes
// says the hours such a step stood still, its rows still add up to a case's time, and the one-person try of someone with no
// limit adds only the wait in that person's line.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { advance, runCase, start } from '../src/kit/process/engine/run.ts';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { visitOf } from '../src/kit/process/engine/work.ts';
import { doneOf } from '../src/kit/process/views/simDone.ts';
import { splitOf, totalOf } from '../src/kit/process/views/simSplit.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

// hour 0 is Monday 09:00 on the engine's clock, so hour 4 is Monday 13:00, 7 is 16:00, 11 is 20:00, 28 is Tuesday 13:00, 102
// is Friday 15:00 and 168 is the next Monday 09:00
const MON_13 = 4;
const MON_16 = 7;
const MON_20 = 11;
const FRI_15 = 102;

// a system's step of `before` hours, so the case reaches B's step at that hour, and then B's step, which takes `takes` hours
// unless `under` says otherwise, and B works 09:00 to 17:00 with no limit unless `who` says otherwise
const flowOf = (before: number, under: Record<string, unknown> = {}, who: Record<string, unknown> = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Clock',
    people: [
      { id: 'a', name: 'A', system: true },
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

// the hour B's step finishes, for a case that has its own time for it when `own` says one
const endsAt = (flow: Flow, own?: number): number => {
  const kase = flow.cases[0] ?? assert.fail('no case');
  const events = runCase(flow, own === undefined ? kase : { ...kase, takes: { s1: own } }).events;
  const e = events.find(x => x.kind === 'finish' && x.step === 's1');
  return e?.at ?? assert.fail('the step never finished');
};

await c.check('an 8-hour step that says no work ends the next day at the hour it was reached', () => {
  assert.equal(endsAt(flowOf(MON_13)), 28, 'reached Monday at 13:00, it ends on Tuesday at 13:00, not at 21:00');
  assert.equal(endsAt(flowOf(MON_16)), 31, 'reached Monday at 16:00, it ends on Tuesday at 16:00, not at midnight');
  assert.equal(endsAt(flowOf(FRI_15)), 174, 'reached on Friday at 15:00, it ends on Monday at 15:00');
});

await c.check('a wait, a step longer than their day and a system’s step end on the clock', () => {
  assert.equal(endsAt(flowOf(MON_16, { work: 0 })), 15, 'a wait keeps nobody busy, so it ends 8 hours on, at midnight');
  assert.equal(endsAt(flowOf(MON_16, { takes: 9 })), 16, 'a step of 9 hours is longer than their 8, so 9 hours on');
  assert.equal(endsAt(flowOf(MON_16, {}, { system: true })), 15, 'a system works every hour');
  assert.equal(
    endsAt(flowOf(MON_20, { days: ['mon'] }, { system: true })),
    19,
    'even one whose step names Monday only, which is not held to Mondays once it has begun',
  );
  assert.equal(endsAt(flowOf(MON_16, { takes: 48 })), 55, 'two days run on, weekend or not');
});

await c.check('whether a step is short is for the case’s own time for it or the step’s, as written', () => {
  assert.equal(
    endsAt(flowOf(MON_16, { takes: 12 }), 4),
    27,
    'a case with 4 hours of a 12-hour step is done in their hours',
  );
  assert.equal(endsAt(flowOf(MON_16), 9), 16, 'and one with 9 hours of an 8-hour step is not');
});

// the hour B's 8-hour step finishes for a visit that luck number `n` draws, reached on Monday at 16:00, and the hours it was
// drawn at; the case's own time for the step before is the hour it is reached, so only B's visit is drawn
const drawnVisit = (flow: Flow, n: number): { drew: number; ends: number } => {
  const kase = { ...(flow.cases[0] ?? assert.fail('no case')), takes: { s0: MON_16 } };
  const step = flow.steps.find(x => x.id === 's1') ?? assert.fail('no step');
  const luck = { run: 0, n };
  const w = advance(start(flow, kase, { luck }), 1000);
  const e = w.events.find(x => x.kind === 'finish' && x.step === 's1');
  return { drew: visitOf(flow, step, kase, 1, luck).takes, ends: e?.at ?? assert.fail('the step never finished') };
};

await c.check('an 8-hour step drawn longer or shorter than 8 hours is done in their hours all the same', () => {
  const flow = flowOf(MON_16);
  const visits = Array.from({ length: 400 }, (_, i) => drawnVisit(flow, i + 1))
    .filter(v => v.drew > 7 && v.drew < 9)
    .toSorted((a, b) => a.drew - b.drew);
  assert.ok(visits.length > 20, `visits drawn from 7 to 9 hours: ${visits.length}`);
  const near = visits.reduce((a, b) => (Math.abs(b.drew - 8.25) < Math.abs(a.drew - 8.25) ? b : a));
  assert.ok(Math.abs(near.drew - 8.25) < 0.05, `a visit drawn at about 8.25 hours: ${near.drew}`);
  assert.ok(
    Math.abs(near.ends - (31 + near.drew - 8)) < 1e-6,
    `drawn ${near.drew}, it ends on Tuesday at 16:00 and the ${near.drew - 8} hours over, not at midnight: ${near.ends}`,
  );
  for (const v of visits)
    assert.ok(
      Math.abs(v.ends - (23 + v.drew)) < 1e-6,
      `drawn ${v.drew}, begun Monday at 16:00, it ends at hour ${v.ends}`,
    );
  for (const [i, v] of visits.entries()) {
    const before = visits[i - 1];
    if (before)
      assert.ok(v.ends >= before.ends, `a visit drawn at ${v.drew} ends no sooner than one at ${before.drew}`);
  }
});

await c.check('a step that usually takes longer than their day stays on the clock for a visit drawn shorter', () => {
  const flow = flowOf(MON_16, { takes: 48, takesRange: { from: 4, to: 120, cards: ['r'] } });
  const short = Array.from({ length: 400 }, (_, i) => drawnVisit(flow, i + 1)).filter(v => v.drew > 0 && v.drew < 7);
  assert.ok(short.length > 20, `visits drawn shorter than their day: ${short.length}`);
  for (const v of short)
    assert.ok(Math.abs(v.ends - (MON_16 + v.drew)) < 1e-6, `drawn ${v.drew}, it runs on the clock: ${v.ends}`);
});

// a step B does that was begun before the run: the case is in it with 3 hours left when the clock starts, and B works 13:00 to 17:00
const placedEnds = (step: Record<string, unknown>): number => {
  const flow = flowOf(0, step, { hours: { from: 13, to: 17 } });
  const kase = flow.cases[0] ?? assert.fail('no case');
  const w = advance(start(flow, kase, { from: 's1', left: { step: 's1', takes: 3 } }), 1000);
  return w.events.find(x => x.kind === 'finish' && x.step === 's1')?.at ?? assert.fail('the step never finished');
};

await c.check(
  'a case placed in a step that usually takes longer than their day is done 3 hours on, on the clock',
  () => {
    assert.equal(placedEnds({ takes: 48 }), 3, 'a 48-hour step with 3 hours left, whatever hours they work');
    assert.equal(placedEnds({ takes: 4 }), 7, 'and a 4-hour step with 3 left waits for their 13:00, then does them');
  },
);

// the top comment of flow.ts is what the builder is told to read as how a case runs, so it has to say what the engine does
await c.check("the builder's spec says such a step is done in their hours, by its usual time and not a draw", () => {
  const top = fs
    .readFileSync('src/kit/process/engine/flow.ts', 'utf8')
    .split('\n')
    .filter(line => line.startsWith('//'))
    .map(line => line.slice(2).trim())
    .join(' ');
  for (const said of [
    "A person's step that says no work and usually takes no longer than their working day is done in their hours",
    'never the time a visit is drawn at',
    "A wait, a system's step and a step that usually takes longer than their day run on the clock",
    'for a step that says no work and usually takes no longer than their working day, the hours of that step in their hours',
  ])
    assert.ok(top.includes(said), `flow.ts says: ${said}`);
});

await c.check('a step that says its work ends as it did, in their hours', () => {
  assert.equal(endsAt(flowOf(MON_16, { work: 8 })), 31, 'reached at 16:00, 8 hours of work end on Tuesday at 16:00');
});

// Ana's 4-hour check says no work, and Legal's review is 8 hours of work in 2 days, so the contracts have a split to draw
const checked = (): Flow =>
  readFlow({
    v: 1,
    name: 'Contracts',
    volume: { perWeek: 6, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
    people: [
      { id: 'ana', name: 'Ana' },
      { id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] } },
    ],
    fields: [],
    steps: [
      { id: 'check', name: 'Check the draft', by: 'ana', takes: 4, takesSaid: { cards: ['chk'] }, days: [] },
      {
        id: 'review',
        name: 'Legal review',
        by: 'legal',
        takes: 48,
        takesSaid: { cards: ['rev'] },
        work: 8,
        workSaid: { cards: ['w'] },
        days: [],
      },
    ],
    moves: [
      { id: 'm0', from: 'check', to: 'review' },
      { id: 'm1', from: 'review', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

await c.check('Where the time goes says the hours a short step that says no work stood still, and adds up', () => {
  const flow = checked();
  const results = Array.from({ length: 20 }, (_, run) => simulate(flow, run));
  const done = doneOf(flow, results);
  const split = done && splitOf(done, null);
  assert.ok(split, 'the contracts have a split');
  const row = split.rows.find(r => r.name === 'Check the draft') ?? assert.fail('no row for the check');
  assert.equal(
    `${row.name}: ${row.parts}`,
    'Check the draft: 4.5 hours, work not said, paused 13.7 hours outside Ana’s hours',
  );
  let [hours, cases] = [0, 0];
  for (const r of results)
    for (const k of r.cases)
      if (k.end !== undefined && k.hours !== undefined && !k.cut) {
        hours += k.hours;
        cases++;
      }
  const rows = split.rows.reduce((sum, r) => sum + totalOf(r), 0);
  assert.ok(Math.abs(rows - hours / cases) < 0.1, `the rows add up to ${rows} of the ${hours / cases} hours of a case`);
});

// a request Ana does in 4 hours, which says no work, 6 a week, and she has no limit
const requests = (): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    volume: {
      perWeek: 6,
      weeks: 26,
      one: 'request',
      many: 'requests',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
    people: [{ id: 'ana', name: 'Ana' }],
    fields: [],
    steps: [{ id: 'do', name: 'Do it', by: 'ana', takes: 4, takesSaid: { cards: ['t'] }, days: [] }],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

await c.check('the one-person try of a short step that says no work adds only the wait in their line', () => {
  const flow = requests();
  assert.ok(
    assumptions(flow).some(a => a.kind === 'nolimit'),
    'Ana has no limit, which Simulate guesses',
  );
  const one = guessesOf(flow).find(t => t.guess.kind === 'nolimit')?.lower?.flow ?? assert.fail('no one-person try');
  let [adds, line, n] = [0, 0, 0];
  for (let run = 0; run < 20; run++) {
    const alone = new Map(simulate(flow, run).cases.map(k => [k.n, k]));
    for (const tried of simulate(one, run).cases) {
      const k = alone.get(tried.n);
      if (k?.hours === undefined || tried.hours === undefined) continue;
      adds += tried.hours - k.hours;
      line += (tried.waited.ana ?? 0) - (tried.closed?.ana ?? 0);
      n++;
    }
  }
  assert.ok(n > 0, 'cases to compare');
  assert.ok(
    Math.abs(adds / n - line / n) < 1,
    `the try adds ${(adds / n).toFixed(1)} hours a case, the wait in Ana’s line once she could begin ${(line / n).toFixed(1)}`,
  );
});

c.done();
console.log('SHORT STEP HOURS OK');
