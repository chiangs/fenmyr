// What Simulate blames a person for, with no app: the hours a case waits for someone are split at the hour they could first have
// begun it. The hours before that (their day not yet begun) do not move with how many people they are, so the headline names
// a person only for the hours after it, which more people would shorten, and says the others apart. A role that meets has no
// such hours: it begins a case only at its next meeting, and meeting more often is what shortens that wait. A contracts flow
// with Legal as people reviewing, run 100 times, with 2 hours of work in a 2-day review, with 8 and with a step that may start
// only on Mondays, and the pilots flow. The line says the hours before a role's day begins alone when they are a tenth of a typical
// case, and the whole wait with both its parts only when neither part is but the whole is.
import assert from 'node:assert';
import { queueOf } from '../src/kit/process/views/headQueue.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { splitOf } from '../src/kit/process/views/simSplit.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { contracts, work } from './support/simContracts.ts';
import { part, personOf, pilotsDone } from './support/simPilots.ts';

const c = checks();

const legalOf = (done: Done) => {
  const p = done.over.people.find(x => x.person === 'legal');
  assert.ok(p?.wait && p.inLine, 'Legal has a wait and the part of it in line');
  return { wait: p.wait.middle, inLine: p.inLine.middle, closed: p.wait.middle - p.inLine.middle };
};

await c.check('Legal at 15 to 19% busy is not blamed for the hours before its day begins, which are said apart', () => {
  const say = sayOf(contracts(2, work(2)));
  assert.equal(say.headline, 'Nothing piles up');
  assert.equal(
    say.line,
    'No line keeps growing, and no one’s line holds up a typical contract for a tenth of its time. A contract that reaches Legal waits 8.2 hours on average for Legal’s day to begin, which more people wouldn’t shorten.',
  );
});

await c.check('the hours for Legal’s day to begin are said alone when they are a tenth of a typical contract', () => {
  // 3 people, 8 hours of work: 1.7 of Legal's 10 hours of waiting are in line, which is not enough to say, and 8.3 are for its day
  // to begin, which are, so the line says those and not the 1.7 as well
  const done = contracts(3, work(8));
  const { wait, inLine } = legalOf(done);
  const typical = done.over.finished.typical?.middle ?? assert.fail('no typical contract');
  assert.ok((wait - inLine) * 10 >= typical, `${wait - inLine} of ${typical} hours is a tenth or more`);
  assert.ok(inLine > 1 && inLine * 10 < typical, `${inLine} hours in line is not`);
  const say = sayOf(done);
  assert.equal(say.headline, 'Nothing piles up');
  assert.match(
    say.line,
    /A contract that reaches Legal waits 8\.3 hours on average for Legal’s day to begin, which more people/,
  );
  assert.match(say.line, /wouldn’t shorten\.$/);
  assert.doesNotMatch(say.line, /once Legal could begin/);
});

await c.check(
  'the hours before Legal could begin stay put as people are added, and only the hours in line fall',
  () => {
    const [two, three, ten] = [2, 3, 10].map(n => legalOf(contracts(n, work(8))));
    assert.ok(two && three && ten);
    for (const each of [two, three, ten])
      assert.ok(Math.abs(each.closed - 8.3) < 0.25, `${each.closed} is about 8.3 hours`);
    assert.ok(two.inLine > 10, `${two.inLine} hours in line at 2 people`);
    assert.ok(three.inLine < two.inLine / 4 && three.inLine > 1, `${three.inLine} hours in line at 3`);
    assert.ok(ten.inLine < 0.05, `${ten.inLine} hours in line at 10`);
  },
);

await c.check('Legal is named when more people would shorten the wait, in the hours after its day begins', () => {
  const say = sayOf(contracts(2, work(8)));
  assert.equal(say.headline, 'Contracts wait longest for Legal');
  assert.equal(
    say.line,
    'A contract that reaches Legal waits 14.3 hours on average once Legal could begin, a tenth or more of what a typical contract takes.',
  );
  assert.equal(sayOf(contracts(3, work(8))).headline, 'Nothing piles up');
  assert.match(
    sayOf(contracts(10, work(8))).line,
    /waits 8\.1 hours on average for Legal’s day to begin, which more people wouldn’t shorten\.$/,
  );
});

await c.check(
  'a wait that is a tenth of a typical contract only as a whole is said, not left under “no one holds up”',
  () => {
    // 3 people, a 3-day review of 10 hours' work: Legal's wait is 15% of a typical contract's time, 8.5 hours for its day to begin
    // and 4.8 in line, neither a tenth, so no one is named, and the line must not say no one holds up a contract for a tenth
    const done = contracts(3, { takes: 72, ...work(10) });
    const { wait, inLine } = legalOf(done);
    const typical = done.over.finished.typical?.middle ?? assert.fail('no typical contract');
    assert.ok(wait * 10 >= typical, `${wait} of ${typical} hours is a tenth or more`);
    assert.ok((wait - inLine) * 10 < typical && inLine * 10 < typical, 'and neither part of it is');
    const say = sayOf(done);
    assert.equal(say.headline, 'Nothing piles up');
    assert.equal(
      say.line,
      'No line keeps growing, and no one’s line holds up a typical contract for a tenth of its time. A contract that reaches Legal waits 13.3 hours on average: 8.5 hours for Legal’s day to begin, which more people wouldn’t shorten, and 4.8 hours once Legal could begin.',
    );
    assert.match(
      splitOf(done, null)?.rows[0]?.parts ?? '',
      /14 hours waiting for Legal/,
      'as where the time goes says',
    );
  },
);

await c.check('the days a step may start are before Legal could begin it, not hours in line', () => {
  // 10 people, so that nobody ever waits behind another, and a step that may start only on Mondays after the review: the days
  // until Monday are all before Legal could begin, and none is in line
  const done = contracts(10, work(1), [{ id: 'sign', name: 'Sign', takes: 1, days: ['mon'] }]);
  const { wait, inLine } = legalOf(done);
  assert.ok(wait > 24, `${wait} hours waited, mostly for a Monday`);
  assert.ok(inLine < 0.05, `${inLine} hours in line`);
  assert.match(
    sayOf(done).line,
    /waits [\d.]+ days on average for Legal’s day to begin, which more people wouldn’t shorten\.$/,
  );
});

await c.check('a role that meets is not split: its whole wait is for its next meeting, which it is named for', () => {
  const done = pilotsDone(raw => {
    Object.assign(part(personOf(raw, 'board'), 'meets'), { upTo: 20 });
    Object.assign(part(personOf(raw, 'legal'), 'handles'), { cases: 6 });
  });
  const board = done.over.people.find(p => p.person === 'board');
  assert.ok(board?.wait && board.inLine, 'the board has a wait');
  assert.equal(board.inLine.middle, board.wait.middle, 'all of it is in line, as it was before the split');
  for (const r of done.results)
    for (const k of r.cases) assert.equal(k.closed?.board, undefined, 'no hours before it could begin are counted');
  const say = sayOf(done);
  assert.equal(say.headline, 'Ideas wait longest for Governance board');
  assert.match(say.line, /^An idea that reaches Governance board waits 2\.1 weeks on average before it starts, /);
  assert.doesNotMatch(say.line, /could begin/);
});

await c.check('the hours in line are never more than the hours waited, for each person and for each case', () => {
  const dones = [contracts(2, work(2)), contracts(2, work(8)), contracts(2, {}), pilotsDone()];
  for (const done of dones) {
    for (const p of done.over.people) {
      if (!p.wait) continue;
      assert.ok(p.inLine, `${p.person} waited, so some of it is in line`);
      assert.ok(p.inLine.middle <= p.wait.middle, `${p.person}: ${p.inLine.middle} of ${p.wait.middle}`);
    }
    for (const r of done.results)
      for (const k of r.cases)
        for (const [person, hours] of Object.entries(k.closed ?? {}))
          assert.ok(hours <= (k.waited[person] ?? 0), `${person}: ${hours} of ${k.waited[person]}`);
  }
});

await c.check('a line that keeps growing still comes before any wait, whoever is waited for most', () => {
  const done = pilotsDone();
  const queue = queueOf(done.flow, done.over);
  if (queue.kind !== 'grows') return assert.fail(`${queue.kind}, not a line that keeps growing`);
  assert.ok(queue.people.includes('board'), 'the Governance board, whose meetings are its limit, is named');
});

c.done();
