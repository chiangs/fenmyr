// How a run of a process starts, with no app. A run starts with every queue empty, so the cases that come in first meet no
// line and take less time than the process would give them once it has been running: the figures leave out the cases that
// start in the first quarter of the weeks, rounded down (6 of 26), and say so in the count line. A volume can say instead
// how many are already in progress as it starts: those start at hour 0 along the main path, each in a step or in a line, the
// figures leave them out and no weeks are left out. Either way a busy role's wait and the typical time are longer than an
// empty start's, which the left-out cases are measured against here.
import assert from 'node:assert';
import { warmWeeks } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases, type Place } from '../src/kit/process/engine/madeCases.ts';
import { mainPath } from '../src/kit/process/engine/mainPath.ts';
import { type SimResult, simulate, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { shownCase } from '../src/kit/process/views/simRules.ts';
import { timeText } from '../src/kit/process/views/simTime.ts';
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

// A wait of two weeks for a supplier, which keeps nobody busy, then a desk of one person with 8 hours of work on an 8-hour
// step, at `perWeek` cases a week and `count` in progress.
const desk = (perWeek: number, count: number): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    volume: {
      perWeek,
      weeks: 26,
      one: 'case',
      many: 'cases',
      cards: ['vol'],
      inProgress: { count, cards: ['ip'] },
    },
    people: [
      { id: 'sup', name: 'Supplier', system: true },
      { id: 'desk', name: 'Desk', people: { count: 1, cards: ['p'] }, hours: { from: 9, to: 17, cards: ['h'] } },
    ],
    fields: [],
    steps: [
      {
        id: 'wait',
        name: 'Wait for supplier',
        by: 'sup',
        takes: 336,
        takesSaid: { cards: ['t1'] },
        work: 0,
        workSaid: { cards: ['w1'] },
        days: [],
      },
      {
        id: 'do',
        name: 'Do',
        by: 'desk',
        takes: 8,
        takesSaid: { cards: ['t'] },
        work: 8,
        workSaid: { cards: ['w'] },
        days: [],
      },
    ],
    moves: [
      { id: 'm0', from: 'wait', to: 'do' },
      { id: 'm', from: 'do', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
// the mean hours the cases the figures count waited for the desk, over runs 0 to 99
const deskWait = (flow: Flow): number => {
  const waits = Array.from({ length: 100 }, (_, run) => simulate(flow, run).cases.map(k => k.waited.desk ?? 0)).flat();
  return waits.reduce((sum, w) => sum + w, 0) / waits.length;
};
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
  '20 in progress as it starts: they begin at hour 0 along the main path, each in a step or in a line',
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
    const begins = new Set<string | undefined>();
    for (let run = 0; run < 10; run++) for (const k of simulate(flow, run).leftOut ?? []) begins.add(k.path[0]);
    assert.ok(begins.size > 1, `over 10 runs they begin at more than one step: ${[...begins]}`);
    const main = mainPath(flow);
    assert.ok(
      [...begins].every(step => step !== undefined && main.has(step)),
      `every step they begin at is on the main path: ${[...begins]}`,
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
      [47.8, 17.1],
      [75.6, 21.7],
    ],
  );
});

await c.check(
  'cases in progress begin in a step or a line along the main path, so some reach the desk in the first week',
  () => {
    const flow = desk(4, 12);
    const begins = new Map<string | undefined, number>();
    const reached: number[] = [];
    for (let run = 0; run < 100; run++) {
      const r = simulate(flow, run);
      for (const k of r.leftOut ?? []) begins.set(k.path[0], (begins.get(k.path[0]) ?? 0) + 1);
      const at = r.queues.find(q => q.person === 'desk')?.reachedAt ?? assert.fail('no desk');
      reached.push(at.filter(h => h < WEEK).length);
    }
    const total = [...begins.values()].reduce((sum, n) => sum + n, 0);
    assert.equal(total, 1200, '12 in each of 100 runs');
    assert.deepEqual([...begins.keys()].toSorted(), ['do', 'wait'], 'the two steps of the main path');
    const atDesk = (begins.get('do') ?? 0) / total;
    assert.ok(atDesk > 0.15 && atDesk < 0.4, `between 15% and 40% begin at the desk: ${atDesk}`);
    const mean = reached.reduce((sum, n) => sum + n, 0) / reached.length;
    assert.ok(mean >= 4, `at least 4 reach the desk in the first week of a run, on average: ${mean}`);
  },
);

await c.check(
  'a case opened under the charts is the case the run counted, placed as it was and ending when it did',
  () => {
    const flow = going(20);
    const r = simulate(flow, 0);
    const before = r.leftOut?.length ?? 0;
    assert.equal(before, 20);
    let ended = 0;
    r.cases.forEach((k, i) => {
      if (k.hours === undefined) return;
      ended++;
      const reached = shownCase(flow, 0, before + i).steps.find(s => s.text.startsWith('Reached'));
      assert.equal(reached?.when, `after ${timeText(k.hours)}`, `${k.name} reaches its end when the run counted`);
    });
    assert.ok(ended > 100, `most of the cases reach an end: ${ended}`);
  },
);

await c.check('a case shown is never said to be open when the run had it reach an end', () => {
  const flow = going(20);
  const r = simulate(flow, 0);
  const all = [...(r.leftOut ?? []), ...r.cases];
  assert.ok(all.length > r.cases.length, 'cases in progress are among those made');
  const open = all.flatMap((k, i) =>
    k.end !== undefined && shownCase(flow, 0, i).steps.some(s => s.text.startsWith('Was still open')) ? [k.name] : [],
  );
  assert.deepEqual(open, [], 'none of the cases that reached an end is said to be open');
});

await c.check('a case placed partway through a meeting step is in it at the start, not at the next meeting', () => {
  const flow = readFlow({
    v: 1,
    name: 'Meetings',
    volume: {
      perWeek: 3,
      weeks: 26,
      one: 'case',
      many: 'cases',
      cards: ['v'],
      inProgress: { count: 6, cards: ['i'] },
    },
    people: [
      { id: 'a', name: 'A' },
      {
        id: 'board',
        name: 'Board',
        meets: { everyWeeks: 1, upTo: 5, cards: ['m'] },
        hours: { from: 9, to: 17, cards: ['h'] },
      },
    ],
    fields: [],
    steps: [
      { id: 'prep', name: 'Prep', by: 'a', takes: 24, takesSaid: { cards: ['t'] }, days: [] },
      { id: 'decide', name: 'Decide', by: 'board', takes: 48, takesSaid: { cards: ['t'] }, days: [] },
    ],
    moves: [
      { id: 'm0', from: 'prep', to: 'decide' },
      { id: 'm1', from: 'decide', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
  const places: Place[] = [{ step: 'decide', where: 'in', weight: 1 }];
  const made = madeCases(flow, 0, places);
  const own = made.slice(0, 6);
  assert.ok(
    own.every(m => (m.kase.takes.decide ?? 0) > 0),
    'each has part of the meeting step still to go',
  );
  const r = simulateCases(flow, made, undefined, 0);
  const first = r.events?.find(e => e.kind === 'start');
  assert.equal(first?.at, 0, 'the first of them begins its step at hour 0');
  assert.deepEqual(
    r.leftOut?.map(k => k.waited.board ?? 0),
    own.map(() => 0),
    'and none of them waits for a meeting',
  );
});

await c.check('twice the count a running process holds reads under twice its long-run wait', () => {
  // the desk is about 80% busy at 3.58 a week, and holds about 10 cases in progress once it has run a while (Little's law:
  // that rate times the 2.9 weeks a case takes in all)
  const rate = 3.58;
  const base = desk(rate, 10);
  // 40 runs of 520 weeks, more than a flow may say, the first 52 left out
  const long: Flow = { ...base, volume: base.volume && { ...base.volume, weeks: 520 } };
  const waits = Array.from({ length: 40 }, (_, n) =>
    simulateCases(long, madeCases(long, 5000 + n), 520, undefined, 52).cases.map(k => k.waited.desk ?? 0),
  ).flat();
  const longRun = waits.reduce((sum, w) => sum + w, 0) / waits.length;
  const [steady, twice] = [deskWait(base), deskWait(desk(rate, 20))];
  assert.ok(
    Math.abs(steady / longRun - 1) <= 0.2,
    `the steady count is within 20% of the long run: ${steady / longRun}`,
  );
  assert.ok(twice / longRun < 2, `twice the count reads under twice the long run: ${twice / longRun}`);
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
