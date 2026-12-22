// How busy a role that handles a number or meets is, with no app: the share of the number its cases use, and of the places at
// its meetings they take, over the weeks cases come in, worked out exactly on cases made at fixed hours; and the rows of "How
// busy people are" for the pilots flow, whose roles handle a number or meet, where the two whose lines grow are named so.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { busyOf } from '../src/kit/process/views/simBusy.ts';
import { checks } from './support/checks.ts';
import { madeAt } from './support/queueFlow.ts';
import { readFlow } from './support/readFlow.ts';
import { pilotsDone } from './support/simPilots.ts';

const c = checks();

const WEEKS = 10;

/** One role with a limit and one step of an hour, which a case takes on each day it works, 09:00 to 17:00 from Monday. */
const desk = (limit: Record<string, unknown>): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    people: [{ id: 'legal', name: 'Legal', ...limit }],
    fields: [],
    steps: [
      {
        id: 'do',
        name: 'Do',
        by: 'legal',
        takes: 1,
        takesSaid: { cards: ['t'] },
        takesRange: { from: 1, to: 1, cards: ['t'] },
        days: [],
      },
    ],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

/** What a role's queue says of how busy it was, when cases reach it at these hours of each of the ten weeks, from Monday 09:00. */
function queueOf(limit: Record<string, unknown>, hours: number[]) {
  const at = Array.from({ length: WEEKS }, (_, w) => hours.map(h => w * 168 + h)).flat();
  const made = at.map((h, i) => madeAt(i + 1, h));
  return simulateCases(desk(limit), made, WEEKS).queues[0] ?? assert.fail('no queue');
}

const handles4 = { handles: { cases: 4, per: 'week', cards: ['c'] } };
const meets4 = { meets: { everyWeeks: 2, upTo: 4, cards: ['c'] } };

await c.check('a role that handles 4 a week is busy for the share of its 40 working hours its begins use', () => {
  // one begin every 10 working hours, so 40 of them fit in the 10 weeks. Monday and Wednesday begin 20 of them
  const some = queueOf(handles4, [0, 48]);
  assert.equal(some.busy, 0.5);
  assert.equal(some.brings, 10, 'each keeps them from the next for the 10 working hours between begins');
  // every weekday reaches 50 of them and begins the 40 it can: no more than all of it
  assert.equal(queueOf(handles4, [0, 24, 48, 72, 96]).busy, 1);
});

await c.check(
  'a role that meets every 2 weeks for 4 is busy for the share of the places at its meetings its cases take',
  () => {
    // the meetings of weeks 2, 4, 6 and 8 are 16 places (week 10's is where the window ends). Reached each Monday, 3 wait at the
    // first and 2 at each of the others, who came since the one before
    const some = queueOf(meets4, [0]);
    assert.equal(some.busy, 9 / 16);
    assert.equal(some.brings, undefined, 'cases wait for the next meeting however few come');
    assert.equal(queueOf(meets4, [0, 24, 48]).busy, 1, 'three a week fill every meeting');
  },
);

await c.check('a role has no share over no weeks, and one that meets has none when it holds no meeting in them', () => {
  assert.equal(
    simulateCases(desk({ meets: { everyWeeks: 12, upTo: 4, cards: ['c'] } }), [madeAt(1, 0)], WEEKS).queues[0]?.busy,
    undefined,
  );
  assert.equal(simulateCases(desk(handles4), [madeAt(1, 0)], 0).queues[0]?.busy, undefined);
});

await c.check('the pilots: a row for each role with a limit, and the two whose lines grow are named so', () => {
  const done = pilotsDone();
  const busy = busyOf(done) ?? assert.fail('no rows');
  assert.deepEqual(
    busy.rows.map(r => [r.name, r.limit]),
    [
      ['Triage team', '3 a day'],
      ['Assessment team', '8 a week'],
      ['Security', '6 a week'],
      ['Legal', '3 a week'],
      ['Governance board', 'up to 10 every 4 weeks'],
    ],
  );
  assert.deepEqual(
    busy.rows.map(r => r.named),
    [false, false, false, true, true],
  );
  assert.equal(busy.named.length, 2);
  assert.match(
    busy.named[0] ?? '',
    /^Legal takes on \d+% of what they can, and ideas wait longer and longer for them\.$/,
  );
  assert.match(
    busy.named[1] ?? '',
    /^Governance board fills \d+% of the places at their meetings, and ideas wait longer and longer for them\.$/,
  );
  assert.match(busy.rows[0]?.said ?? '', /^Takes on \d+% to \d+% of what they can$/);
  assert.match(busy.rows[4]?.said ?? '', /^Fills \d+% (to \d+% )?of the places at their meetings$/);
  assert.equal(
    busy.rows.some(r => r.kind === 'people'),
    false,
    'nobody here has people, so nobody can have a person more',
  );
});

await c.check('the share of a role whose line doesn’t grow is near what reaches it over what it can take', () => {
  const done = pilotsDone();
  const middle = done.results[done.over.middleRun ?? 0] ?? assert.fail('no middle run');
  const calm = (busyOf(done)?.rows ?? []).filter(r => !r.named);
  assert.ok(calm.length >= 3, `${calm.length} roles whose line doesn’t grow`);
  for (const row of calm) {
    const q = middle.queues.find(x => x.person === row.person) ?? assert.fail(row.person);
    const expected = q.reachedPerWeek / q.canTakePerWeek;
    assert.ok(Math.abs(row.busy.middle - expected) < 0.1, `${row.name}: ${row.busy.middle} against ${expected}`);
  }
});

await c.check(
  'the line under the rows says what a share is for each kind of role there, and when a role is named',
  () => {
    const line = busyOf(pilotsDone())?.line ?? '';
    assert.match(
      line,
      /^For a number they can take on, the share of it that ideas use, as if each kept them busy until the next could start\. For meetings, the share of their places that ideas take\. Each share is over the 26 weeks ideas come in/,
    );
    assert.match(line, /, so a role near the mark may keep them waiting longer in a process that has run for months\./);
    assert.match(
      line,
      /wait longer for it, in its working hours, than the work each brings, and a role that meets is named only when its line keeps growing/,
    );
  },
);

c.done();
console.log('SIM BUSY LIMITS OK');
