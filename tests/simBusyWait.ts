// Which roles "How busy people are" names, with no app: a role is named when its cases wait for it longer, in its working hours,
// than the work each brings it, or when its line keeps growing, and not by one share of its time for every size of role. One
// person kept at 78% by 4-hour cases leaves them waiting 4 times the work, and ten kept at 90% by 40-hour ones leave them
// waiting half of it. The wait in working hours (`queued`) is the part of a case's wait in line that more people would shorten.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { Over } from '../src/kit/process/engine/overRuns.ts';
import { BUSY, busyOf, waitsOn } from '../src/kit/process/views/simBusy.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contracts } from './support/simContracts.ts';

const c = checks();

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** A desk of `count` people with one step of `work` hours, `perWeek` cases a week for as many weeks as make some 500 cases,
 *  either round the clock, every day, or on an office day (09:00 to 17:00, Monday to Friday). */
function desk(count: number, work: number, perWeek: number, roundTheClock: boolean): Flow {
  return readFlow({
    v: 1,
    name: 'Desk',
    volume: {
      perWeek,
      weeks: Math.max(3, Math.min(52, Math.floor(500 / perWeek))),
      one: 'case',
      many: 'cases',
      cards: ['vol'],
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

const need = (d: Done | undefined): Done => d ?? assert.fail('no runs');
const rowOf = (done: Done) => busyOf(done)?.rows[0] ?? assert.fail('no row');

await c.check('one person at 78% of their time is named, since cases wait 4 times the work for them', () => {
  const done = need(doneAll(desk(1, 4, 29.4, true)));
  const row = rowOf(done);
  assert.ok(row.busy.middle < BUSY, `${row.busy.middle}`);
  assert.equal(row.named, true);
  assert.match(
    busyOf(done)?.named[0] ?? '',
    /^Desk is busy \d+% of the time, and cases wait about [\d.]+ hours for them once they could begin, longer than the [\d.]+ hours of work each brings\.$/,
  );
});

await c.check('ten people at 90% of their time are not named, since cases wait half the work for them', () => {
  const done = need(doneAll(desk(10, 40, 33.6, true)));
  const row = rowOf(done);
  assert.ok(row.busy.middle > BUSY, `${row.busy.middle}`);
  assert.equal(row.named, false);
  assert.deepEqual(busyOf(done)?.named, []);
  // so the line under the rows says what the rule counts, and that a role near the mark may read short in a short run
  const line = busyOf(done)?.line ?? '';
  assert.match(line, /, so a role near the mark may keep them waiting longer in a process that has run for months\./);
  assert.match(line, /wait longer for it, in its working hours, than the work each brings\.$/);
});

await c.check('a line that keeps growing is said to grow, whatever its people are busy with', () => {
  // the contracts' review keeps one of the 2 people busy for all their hours in its 2 days, so Legal gets through fewer than
  // reach them
  const done = contracts(2, {});
  assert.deepEqual(busyOf(done)?.named, [
    'Legal is busy 100% of the time, and contracts wait longer and longer for them.',
  ]);
});

await c.check('the wait in working hours is no more than the wait in line, and the same round the clock', () => {
  for (const [roundTheClock, perWeek] of [
    [false, 7],
    [true, 29.4],
  ] as const) {
    const done = need(doneAll(desk(1, 4, perWeek, roundTheClock)));
    const cases = done.results[0]?.cases ?? assert.fail('no run');
    assert.ok(cases.length > 100, `${cases.length}`);
    for (const k of cases) {
      const waited = k.waited.desk ?? assert.fail('no wait');
      const queued = k.queued?.desk ?? assert.fail('no queued');
      const inLine = waited - (k.closed?.desk ?? 0);
      assert.ok(queued <= inLine + 1e-6, `${queued} in working hours of ${inLine} in line`);
      if (roundTheClock) assert.ok(Math.abs(queued - inLine) <= 1e-6, `${queued} against ${inLine}`);
    }
  }
});

await c.check(
  'what counts as a wait: longer in working hours than the work each brings, and a tenth of a typical case',
  () => {
    const spread = (middle: number) => ({ middle, low: middle, high: middle });
    const row = (more: Partial<Over['people'][number]>): Over['people'][number] => ({
      person: 'desk',
      waitingAtLast: spread(0),
      growing: false,
      ...more,
    });
    const waits = { queued: spread(9), brings: spread(4), inLine: spread(30) };
    assert.equal(waitsOn(row(waits), 100), true);
    assert.equal(waitsOn(row({ ...waits, queued: spread(4) }), 100), false, 'as long as the work each brings');
    assert.equal(waitsOn(row({ ...waits, inLine: spread(9) }), 100), false, 'under a tenth of a typical case');
    assert.equal(waitsOn(row(waits), undefined), false, 'no case finished');
    assert.equal(waitsOn(row({ growing: true }), undefined), true, 'a line that keeps growing needs nothing else');
    assert.equal(
      waitsOn(row({ brings: spread(4), inLine: spread(30) }), 100),
      false,
      'a role that says nothing of its wait',
    );
  },
);

c.done();
console.log('SIM BUSY WAIT OK');
