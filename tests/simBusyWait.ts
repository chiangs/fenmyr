// Which roles "How busy people are" names, with no app: the rule the headline names a role by, and not one share of a role's time
// for every size of role. A role is named when its line keeps growing, or when a typical case waits for it a tenth or more of
// its time once it could begin, since that is the wait one more person would shorten. One person kept at 78% by 4-hour cases
// is named, and ten kept at 78% by them are not, and ten kept at 89% by 40-hour ones, whose cases wait a day for them, are. The
// line under the rows says which weeks the shares are over: those after the warm-up, as the figures beside them are.
import assert from 'node:assert';
import fs from 'node:fs';
import { warmWeeks } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { Over } from '../src/kit/process/engine/overRuns.ts';
import type { Queue } from '../src/kit/process/engine/simulate.ts';
import { queueOf } from '../src/kit/process/views/headQueue.ts';
import { BUSY, busyOf, waitsOn } from '../src/kit/process/views/simBusy.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contracts, work } from './support/simContracts.ts';

const c = checks();

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** A desk of `count` people with one step of `work` hours, `perWeek` cases a week for as many weeks as make some 500 cases,
 *  either round the clock, every day, or on an office day (09:00 to 17:00, Monday to Friday), and what else `volume` says. */
function desk(count: number, work: number, perWeek: number, roundTheClock: boolean, volume = {}): Flow {
  return readFlow({
    v: 1,
    name: 'Desk',
    volume: {
      perWeek,
      weeks: Math.max(3, Math.min(52, Math.floor(500 / perWeek))),
      one: 'case',
      many: 'cases',
      cards: ['vol'],
      ...volume,
    },
    people: [
      {
        id: 'desk',
        name: 'Desk',
        people: { count, cards: ['p'] },
        hours: { from: roundTheClock ? 0 : 9, to: roundTheClock ? 24 : 17, cards: ['h'] },
      },
    ],
    fields: [],
    steps: [
      {
        id: 'do',
        name: 'Do',
        by: 'desk',
        takes: work,
        takesSaid: { cards: ['t'] },
        work,
        workSaid: { cards: ['w'] },
        days: roundTheClock ? DAYS : [],
      },
    ],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
}

const repairs = (perWeek: number): Flow => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  raw.volume.perWeek = perWeek;
  return readFlow(raw);
};

const need = (d: Done | undefined): Done => d ?? assert.fail('no runs');
const rowOf = (done: Done) => busyOf(done)?.rows[0] ?? assert.fail('no row');
const namedBy = (done: Done): string[] => (busyOf(done)?.rows ?? []).flatMap(r => (r.named ? [r.person] : []));

await c.check(
  'contracts that wait a tenth of their time for Legal are named, at under 85% busy, with the headline’s wait',
  () => {
    // at 7, 8 and 9 hours of work Legal is busy 59%, 67% and 75% of the time, under the mark, and a typical contract waits for
    // them a tenth or more of the time it takes
    for (const hours of [7, 8, 9]) {
      const done = contracts(2, work(hours));
      assert.ok(rowOf(done).busy.middle < BUSY, `${hours} hours: ${rowOf(done).busy.middle}`);
      assert.deepEqual(queueOf(done.flow, done.over), { kind: 'waits', people: ['legal'] }, `${hours} hours`);
      assert.deepEqual(namedBy(done), ['legal'], `${hours} hours`);
      const said =
        /wait about ([\d.]+ \w+) for them once they could begin, a tenth or more of what a typical contract takes\.$/;
      const busyWait =
        busyOf(done)?.named[0]?.match(said)?.[1] ?? assert.fail(`${hours} hours: ${busyOf(done)?.named[0]}`);
      const headWait = sayOf(done).line.match(/^A contract that reaches Legal waits ([\d.]+ \w+) on average once/)?.[1];
      assert.equal(busyWait, headWait, `${hours} hours: the same wait in both`);
      assert.match(busyOf(done)?.named[0] ?? '', /^Legal is busy \d+% of the time, and contracts wait about /);
    }
  },
);

await c.check('every role the headline names is named in the busy view, and with nothing piling up nobody is', () => {
  const boards: [string, Done, 'none' | 'waits' | 'grows'][] = [
    ['repairs at 1 a week', need(doneAll(repairs(1))), 'none'],
    ['repairs at 2 a week', need(doneAll(repairs(2))), 'waits'],
    ['repairs at 4 a week', need(doneAll(repairs(4))), 'waits'],
    ['repairs at 6 a week', need(doneAll(repairs(6))), 'grows'],
    ...[6, 7, 8, 9, 10].map((h): [string, Done, 'none' | 'waits' | 'grows'] => [
      `contracts at ${h} hours of work`,
      contracts(2, work(h)),
      h === 6 ? 'none' : 'waits',
    ]),
    ['a desk of 1 at 5 a week', need(doneAll(desk(1, 4, 5, false))), 'waits'],
    ['a desk of 2 at 14 a week', need(doneAll(desk(2, 4, 14, false))), 'waits'],
    ['a desk of 10 at 70 a week', need(doneAll(desk(10, 4, 70, false))), 'none'],
    ['a desk of 10 at 80 a week', need(doneAll(desk(10, 4, 80, false))), 'waits'],
  ];
  for (const [label, done, kind] of boards) {
    const q = queueOf(done.flow, done.over);
    assert.equal(q.kind, kind, `${label}: what the headline names`);
    assert.deepEqual(namedBy(done), q.people, `${label}: the roles the headline names`);
    if (kind === 'none') assert.equal(sayOf(done).headline, 'Nothing piles up', label);
  }
});

await c.check('one person at 78% of their time is named, and its line says the headline’s rule', () => {
  const done = need(doneAll(desk(1, 4, 29.4, true)));
  const row = rowOf(done);
  assert.ok(row.busy.middle < BUSY, `${row.busy.middle}`);
  assert.equal(row.named, true);
  assert.match(
    busyOf(done)?.named[0] ?? '',
    /^Desk is busy \d+% of the time, and cases wait about [\d.]+ hours for them once they could begin, a tenth or more of what a typical case takes\.$/,
  );
});

await c.check(
  'ten people at 78% of their time are not named, since cases wait under a tenth of their time for them',
  () => {
    const done = need(doneAll(desk(10, 4, 70, false)));
    const row = rowOf(done);
    assert.ok(row.busy.middle > 0.7 && row.busy.middle < BUSY, `${row.busy.middle}`);
    assert.equal(row.named, false);
    assert.deepEqual(busyOf(done)?.named, []);
    // so the line under the rows says what the rule counts, and that a role near the mark may read short in a short run
    const line = busyOf(done)?.line ?? '';
    assert.match(line, /, so a role near the mark may keep them waiting longer in a process that has run for months\./);
    assert.match(
      line,
      /so a role is named when its line keeps growing or a typical case waits for it a tenth or more of its time, as the headline counts a wait\.$/,
    );
  },
);

await c.check('ten people at 89% of their time are named when their cases wait for them a tenth of their time', () => {
  // 40-hour cases kept at 89% by ten round the clock wait 20 hours for them, a third of what a typical case takes, which one
  // more person would shorten
  const done = need(doneAll(desk(10, 40, 33.6, true)));
  const row = rowOf(done);
  assert.ok(row.busy.middle > BUSY, `${row.busy.middle}`);
  assert.equal(row.named, true);
  assert.deepEqual(queueOf(done.flow, done.over), { kind: 'waits', people: ['desk'] });
});

await c.check('a line that keeps growing is said to grow, whatever its people are busy with', () => {
  // the contracts' review keeps one of the 2 people busy for all their hours in its 2 days, so Legal gets through fewer than
  // reach them
  const done = contracts(2, {});
  assert.deepEqual(busyOf(done)?.named, [
    'Legal is busy 100% of the time, and contracts wait longer and longer for them.',
  ]);
});

await c.check(
  'what counts as a wait: a line that keeps growing, or a tenth of a typical case once they could begin',
  () => {
    const spread = (middle: number) => ({ middle, low: middle, high: middle });
    const row = (more: Partial<Over['people'][number]>): Over['people'][number] => ({
      person: 'desk',
      waitingAtLast: spread(0),
      growing: false,
      ...more,
    });
    assert.equal(waitsOn(row({ inLine: spread(10) }), 100), true, 'a tenth');
    assert.equal(waitsOn(row({ inLine: spread(9.9) }), 100), false, 'just under a tenth of a typical case');
    assert.equal(waitsOn(row({ inLine: spread(30) }), undefined), false, 'no case finished');
    assert.equal(waitsOn(row({}), 100), false, 'a role that says nothing of its wait');
    assert.equal(
      waitsOn(row({ wait: spread(60) }), 100),
      false,
      'the hours before their day begins are not a wait for them',
    );
    assert.equal(waitsOn(row({ growing: true }), undefined), true, 'a line that keeps growing needs nothing else');
  },
);

/** The share of hours `from` to `to` that the one person of `queue`, round the clock, was busy: the k-th case to begin is the
 *  k-th to be done, and every hour of their clock is a working hour. */
function shareOver(queue: Queue, from: number, to: number): number {
  const done = queue.doneAt ?? assert.fail('no doneAt');
  assert.equal(done.length, queue.begunAt.length, 'every case that began was done');
  const busy = queue.begunAt.reduce(
    (sum, began, k) => sum + Math.max(0, Math.min(done[k] ?? 0, to) - Math.max(began, from)),
    0,
  );
  return busy / (to - from);
}

await c.check('the line under the rows says the weeks the shares are over, which leave out the warm-up', () => {
  const done = need(doneAll(desk(1, 4, 29.4, true)));
  assert.equal(done.flow.volume?.weeks, 17);
  assert.equal(warmWeeks(done.flow.volume ?? assert.fail('no volume')), 4);
  assert.match(
    busyOf(done)?.line ?? '',
    /Each share is over the last 13 of the 17 weeks cases come in, so a role near/,
  );
  // the contracts' 26 weeks leave out the first 6
  assert.match(
    busyOf(contracts(2, work(8)))?.line ?? '',
    /Each share is over the last 20 of the 26 weeks contracts come in, so a role near/,
  );
});

await c.check('a share is of the hours the line says, and not of every week', () => {
  const done = need(doneAll(desk(1, 4, 29.4, true)));
  const middle = done.results[done.over.middleRun ?? assert.fail('no middle run')] ?? assert.fail('no middle run');
  const queue = middle.queues.find(q => q.person === 'desk') ?? assert.fail('no queue');
  const WEEK = 168;
  const after = shareOver(queue, 4 * WEEK, 17 * WEEK);
  assert.ok(Math.abs((queue.busy ?? NaN) - after) < 1e-9, `${queue.busy} against ${after}`);
  // counted from week 0 the empty start would be in it, and the share would be another
  const every = shareOver(queue, 0, 17 * WEEK);
  assert.ok(Math.abs(after - every) > 0.005, `${after} against ${every}`);
});

await c.check('with cases in progress as a run begins nothing is left out, and the line says every week', () => {
  const done = need(doneAll(desk(1, 4, 29.4, true, { inProgress: { count: 4, cards: ['ip'] } })));
  assert.match(busyOf(done)?.line ?? '', /Each share is over the 17 weeks cases come in, so a role near/);
  const middle = done.results[done.over.middleRun ?? assert.fail('no middle run')] ?? assert.fail('no middle run');
  const queue = middle.queues.find(q => q.person === 'desk') ?? assert.fail('no queue');
  const every = shareOver(queue, 0, 17 * 168);
  assert.ok(Math.abs((queue.busy ?? NaN) - every) < 1e-9, `${queue.busy} against ${every}`);
});

await c.check('a run of under 4 weeks leaves none out, and 4 weeks leave out the first', () => {
  const said = (weeks: number) =>
    busyOf(need(doneAll(desk(1, 4, 5, false, { weeks }))))?.line.match(/Each share is over (.*?) cases come in/)?.[1];
  assert.equal(said(3), 'the 3 weeks');
  assert.equal(said(4), 'the last 3 of the 4 weeks');
});

c.done();
console.log('SIM BUSY WAIT OK');
