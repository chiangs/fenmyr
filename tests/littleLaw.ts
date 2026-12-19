// Little's law on every run of each flow with people: over a stretch of time that holds every case from the hour it is
// reached to the hour it is done, the mean number in progress is exactly the rate they come in times the mean time each
// spends. That holds for the cases in the whole process, for the cases waiting in a role's line, and for the people of a
// role busy with a case, so each count the engine keeps is checked against another kept apart from it:
//   - the process: the cases open at each hour, from when each started and closed, against each case's own hours;
//   - a line: how many wait at each hour, from the hours cases reached it and began (what the waiting chart draws), against
//     the hours each case says it waited for that role;
//   - the people: how many are busy at each hour, from the hours a case began and its person was free again, against the
//     work the flow gives each visit to a step a case went through (its `work`, or all of its time when it has none, as that
//     visit drew it), worked out here. Work a step says is done in the person's working hours, so for a role whose steps all
//     say theirs the hours are counted on that clock (engine/clock.ts), which stops outside them, and the law holds there.
// The stretch runs from the first hour anything happens to the last, and every case in these flows closes inside it, so the
// law holds with nothing cut off at either end, and the only gap left is the engine keeping hours to the millionth: each case
// can be out by a millionth of an hour, so the sums by the number of cases times that. The people are also never more busy
// than there are people. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { clockOf, worked } from '../src/kit/process/engine/clock.ts';
import type { Flow, Hours } from '../src/kit/process/engine/flow.ts';
import { type SimResult, simulate } from '../src/kit/process/engine/simulate.ts';
import { visited } from '../src/kit/process/engine/timeRange.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { personOf, pilotsRaw, stepOf } from './support/simPilots.ts';

const c = checks();
const RUNS = 100;
const MILLIONTH = 1e-6;
// a made case, which has no time of its own for any step
const NO_OWN = { id: 'made', name: 'Made', values: {}, choices: {}, takes: {}, cards: [] };

/** The area under a count that rises by one at each hour of `ins` and falls by one at each of `outs`: the hours spent in
 *  all, from a sweep over the hours in order, and the most there were at once. */
function area(ins: readonly Hours[], outs: readonly Hours[]): { sum: number; most: number } {
  const steps = [...ins.map(at => ({ at, by: 1 })), ...outs.map(at => ({ at, by: -1 }))].toSorted(
    (a, b) => a.at - b.at || a.by - b.by,
  );
  let [n, sum, most, last] = [0, 0, 0, steps[0]?.at ?? 0];
  for (const s of steps) {
    sum += n * (s.at - last);
    n += s.by;
    most = Math.max(most, n);
    last = s.at;
  }
  assert.equal(n, 0, 'everything that came in went out');
  return { sum, most };
}

/** That the mean in progress over the stretch, `sum` over `span`, is the rate `count` over `span` times the mean time,
 *  `spent` over `count`, to the millionth of an hour a case. */
function little(what: string, span: Hours, sum: number, count: number, spent: number) {
  const inProgress = sum / span;
  const law = (count / span) * (spent / count);
  assert.ok(
    Math.abs(inProgress - law) <= (count * MILLIONTH) / span,
    `${what}: ${inProgress} in progress on average, and ${law} from the rate times the mean time`,
  );
}

function checkRun(flow: Flow, run: SimResult, n: number) {
  // every case the engine ran, with those the figures leave out while the queues fill
  const r = { ...run, cases: [...(run.leftOut ?? []), ...run.cases] };
  checkAll(flow, r, n);
}

function checkAll(flow: Flow, r: SimResult, run: number) {
  const closed = r.cases.filter(k => k.hours !== undefined);
  assert.equal(closed.length, r.cases.length, `run ${run}: every case closes`);
  const starts = closed.map(k => k.start);
  const ends = closed.map(k => k.start + (k.hours ?? 0));
  const span = Math.max(...ends) - Math.min(...starts);
  const process = area(starts, ends);
  little(`run ${run}, the process`, span, process.sum, closed.length, closed.map(k => k.hours ?? 0).reduce(add, 0));

  for (const q of r.queues) {
    const line = area(q.reachedAt, q.begunAt);
    const waited = r.cases.map(k => k.waited[q.person] ?? 0).reduce(add, 0);
    little(`run ${run}, the line for ${q.person}`, span, line.sum, q.reachedAt.length, waited);
    if (q.people === undefined) continue;
    const { doneAt = [] } = q;
    // a role whose steps all say their work counts its people's hours on its own clock, and any other on the clock
    const mine = flow.steps.filter(s => s.by === q.person);
    const clock = clockOf(flow, q.person);
    const on = mine.every(s => s.work !== undefined) ? (t: Hours) => worked(clock, t) : (t: Hours) => t;
    const busy = area(q.begunAt.map(on), doneAt.map(on));
    const busySpan = on(Math.max(...ends)) - on(Math.min(...starts));
    assert.ok(busy.most <= q.people, `run ${run}: ${busy.most} of ${q.person}'s ${q.people} people busy at once`);
    // the work the flow gives each visit to a step of theirs a case went through, as the visit drew it; a step of no work
    // doesn't wait for them
    const work = r.cases.flatMap(k => {
      const visits = new Map<string, number>();
      return k.path.flatMap(id => {
        const visit = (visits.get(id) ?? 0) + 1;
        visits.set(id, visit);
        const step = flow.steps.find(s => s.id === id);
        if (step?.by !== q.person) return [];
        const now = visited(step, NO_OWN, visit, { run, n: k.n });
        const hours = now.work ?? now.takes;
        return hours > 0 ? [hours] : [];
      });
    });
    assert.equal(work.length, doneAt.length, `run ${run}: a busy stretch for each visit to a step of ${q.person}`);
    little(`run ${run}, ${q.person} busy`, busySpan, busy.sum, work.length, work.reduce(add, 0));
  }
}

const add = (a: number, b: number) => a + b;

// the repairs flow, made for this: a desk of two who work an hour of a 4-hour triage, a fixer who is busy for the whole of a
// visit as no card says how much of it is work, a wait for parts that is no work, and a manager who handles 40 a week
const repairs = readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8')));
// the pilots flow with Legal one person working 6 hours of each 3-day review, and Security one person busy for all of theirs
const raw = pilotsRaw();
for (const id of ['legal', 'security']) {
  const p = personOf(raw, id);
  delete p.handles;
  p.people = { count: 1, cards: [`${id}-load`] };
}
stepOf(raw, 'legal').work = 6;
const pilots = readFlow(raw);

for (const [name, flow] of [
  ['repairs', repairs],
  ['pilots with people', pilots],
] as const)
  await c.check(
    `${name}: Little's law holds on each of ${RUNS} runs, for the process, each line and each role's people`,
    () => {
      const roles = flow.people.filter(p => p.people).length;
      assert.ok(roles > 0, 'the flow has people');
      for (let run = 0; run < RUNS; run++) {
        const r = simulate(flow, run);
        assert.equal(r.queues.filter(q => q.people !== undefined).length, roles, 'a line for each role with people');
        checkRun(flow, r, run);
      }
    },
  );

await c.check(
  'the people are kept busy: someone waits in the repairs flow, and the fixer is busy most of their hours',
  () => {
    const r = simulate(repairs, 0);
    const fixer = r.queues.find(q => q.person === 'fixer');
    assert.ok(fixer?.doneAt, 'the fixer has busy stretches');
    assert.ok((fixer.busy ?? 0) > 0.9, `the fixer is busy ${fixer.busy} of their hours`);
    assert.ok(
      Object.values(r.cases).some(k => (k.waited.fixer ?? 0) > 0),
      'and some repairs wait for them',
    );
  },
);

c.done();
console.log('LITTLE LAW OK');
