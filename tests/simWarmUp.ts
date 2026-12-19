// How a run of a process starts, with no app. A run starts with every queue empty, so the cases that come in first meet no
// line and take less time than the process would give them once it has been running: the figures leave out the cases that
// start in the first quarter of the weeks, rounded down (6 of 26), and say so in the count line. A volume can say instead
// how many are already in progress as it starts: those all start at the first step at hour 0, the figures leave them out
// and no weeks are left out. Either way a busy role's wait and the typical time are longer than an empty start's, which
// the left-out cases are measured against here.
import assert from 'node:assert';
import { warmWeeks } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { type SimResult, simulate } from '../src/kit/process/engine/simulate.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const need = (done: Done | undefined): Done => done ?? assert.fail('no runs');
const WEEK = 168;
const pilots = readFlow(pilotsRaw());
const going = (count: number): Flow => {
  const raw = pilotsRaw();
  part(raw, 'volume').inProgress = { count, cards: ['queue'] };
  return readFlow(raw);
};
// the same runs as an empty start would count them: every case, none left out
const emptyStart = (done: Done): Done =>
  need(
    doneOf(
      done.flow,
      done.results.map((r): SimResult => ({ ...r, cases: [...(r.leftOut ?? []), ...r.cases], leftOut: undefined })),
    ),
  );
const days = (h: number | undefined) => Math.round(((h ?? 0) / 24) * 10) / 10;
const legal = (done: Done) => done.over.people.find(p => p.person === 'legal')?.wait?.middle;

await c.check(
  'the first quarter of the weeks, rounded down, is left out, and none when a volume says what is in progress',
  () => {
    assert.deepEqual(
      [26, 12, 10, 4, 3, 1].map(weeks => warmWeeks({ weeks })),
      [6, 3, 2, 1, 0, 0],
    );
    assert.equal(warmWeeks({ weeks: 26, inProgress: { count: 20, cards: [] } }), 0);
  },
);

await c.check('a run counts the cases that start after the first 6 weeks, and keeps the rest apart', () => {
  for (const run of [0, 1, 2]) {
    const r = simulate(pilots, run);
    const left = r.leftOut ?? assert.fail('nothing left out');
    assert.ok(left.length > 0 && r.cases.length > 0);
    assert.ok(
      left.every(k => k.start < 6 * WEEK),
      `run ${run}: every case left out started in the first 6 weeks`,
    );
    assert.ok(
      r.cases.every(k => k.start >= 6 * WEEK),
      `run ${run}: every case counted started after`,
    );
    assert.deepEqual(
      [...left, ...r.cases].map(k => k.name),
      madeCases(pilots, run).map(m => m.kase.name),
      'every case made is one or the other, in the order they were made',
    );
  }
});

await c.check('leaving them out makes the typical time and Legal’s wait longer than an empty start’s', () => {
  const done = need(doneAll(pilots));
  const empty = emptyStart(done);
  const [now, was] = [done, empty].map(d => [days(d.over.finished.typical?.middle), days(legal(d))]);
  assert.deepEqual(was, [25.2, 16.2], 'an empty start: what the figures said before');
  assert.deepEqual(now, [37.9, 19.3], 'with the first 6 weeks left out');
});

await c.check(
  '20 in progress as it starts: they begin at the first step at hour 0, and the runs are as long again',
  () => {
    const flow = going(20);
    const made = madeCases(flow, 0);
    const own = made.slice(0, 20);
    assert.ok(
      own.every(m => m.going === true && m.at === 0 && m.kase.id.startsWith('going-')),
      'the first 20 made are in progress, at hour 0',
    );
    assert.deepEqual(
      made.slice(20).map(m => [m.kase.name, m.at]),
      madeCases(pilots, 0).map(m => [m.kase.name, m.at]),
      'and the cases that come in are the very ones an empty start makes, at the same hours',
    );
    const r = simulate(flow, 0);
    assert.equal(r.leftOut?.length, 20, 'the figures leave out only those in progress');
    assert.ok(
      r.cases.some(k => k.start < 6 * WEEK),
      'and no weeks',
    );
    assert.ok(
      r.leftOut?.every(k => k.path[0] === flow.steps[0]?.id),
      'each starts at the first step, so the flow’s own shares and limits take it where it waits',
    );
  },
);

await c.check('the more in progress as it starts, the longer the typical time and Legal’s wait', () => {
  const empty = emptyStart(need(doneAll(pilots)));
  const figures = (d: Done) => [days(d.over.finished.typical?.middle), days(legal(d))];
  const [none, ten, twenty] = [empty, need(doneAll(going(10))), need(doneAll(going(20)))].map(figures);
  assert.deepEqual(
    [none, ten, twenty],
    [
      [25.2, 16.2],
      [38.4, 24.2],
      [52.6, 36.8],
    ],
  );
});

await c.check('the count line says what the figures leave out', () => {
  assert.equal(
    sayOf(need(doneAll(pilots))).count.split('. ')[0],
    '139 to 172 made-up ideas over 26 weeks, run 100 times in this model with different luck; the first 6 weeks are left out while the queues fill, so the figures are of the 105 to 133 ideas after',
  );
  assert.equal(
    sayOf(need(doneAll(going(20)))).count.split('. ')[0],
    '139 to 172 made-up ideas over 26 weeks, run 100 times in this model with different luck, each starting with 20 already in progress, which the figures leave out',
    'the ideas in progress are not among those made up over the weeks',
  );
  const short = readFlow({ ...pilotsRaw(), volume: { perWeek: 6, weeks: 3, cards: ['v'] } });
  assert.doesNotMatch(sayOf(need(doneAll(short))).count, /left out/, 'a run of 3 weeks leaves none out');
  const four = readFlow({ ...pilotsRaw(), volume: { perWeek: 6, weeks: 4, cards: ['v'] } });
  assert.match(sayOf(need(doneAll(four))).count, /; the first week is left out while the queues fill, so the figures/);
});

c.done();
console.log('SIM WARM UP OK');
