// What Simulate's headline says of a count stated as in progress, with no app: the stated cases wait and keep people busy like
// any other, but they don't count as reaching someone each week, since no more of them come, so a backlog being worked off is
// not said to pile up. The line under the headline then says how many were in progress at the start and at the end. A desk
// that gets more than it can take still has cases piling up, and a count that is right for the flow is no backlog.
import assert from 'node:assert';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { desk } from './support/deskFlow.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
const doneOf = (o: Parameters<typeof desk>[0]): Done => must(doneAll(desk(o)));
// how many reach the desk in a week and how many it can take, on average over the runs
const perWeek = ({ results }: Done, of: 'reachedPerWeek' | 'canTakePerWeek'): number =>
  results.reduce((sum, r) => sum + must(r.queues[0])[of], 0) / results.length;
const GROWS = /The longer cases keep coming, the longer they wait/;
const WORKED_OFF = /so that backlog (is being|gets) worked off\.$/;

await c.check('50 in progress at a desk that keeps up are a backlog being worked off, and not cases piling up', () => {
  const done = doneOf({ perWeek: 4, going: 50 });
  const { headline, line } = sayOf(done);
  assert.equal(headline, 'Cases wait longest for Desk');
  assert.doesNotMatch(line, GROWS);
  assert.match(
    line,
    / About 50 cases were in progress at the start and about 30 at the end of week 26, so that backlog is being worked off\.$/,
  );
  const reach = perWeek(done, 'reachedPerWeek');
  assert.ok(Math.abs(reach - 4) < 0.5, `4 a week come in, and ${reach} reach the desk`);
});

await c.check('40 in progress before the same desk, after a wait for a supplier, are too', () => {
  const { headline, line } = sayOf(doneOf({ perWeek: 4, going: 40, wait: true }));
  assert.equal(headline, 'Cases wait longest for Desk');
  assert.doesNotMatch(line, GROWS);
  assert.match(line, WORKED_OFF);
});

await c.check('a desk that gets more than it can take has cases piling up, however many are in progress', () => {
  const done = doneOf({ perWeek: 6, going: 50 });
  assert.ok(perWeek(done, 'reachedPerWeek') > perWeek(done, 'canTakePerWeek'));
  const { headline, line } = sayOf(done);
  assert.equal(headline, 'Cases pile up in front of Desk');
  assert.match(line, GROWS);
  assert.doesNotMatch(line, WORKED_OFF);
});

await c.check('a count the flow holds anyway is no backlog, and nor is none', () => {
  for (const o of [
    { perWeek: 4, going: 13, wait: true },
    { perWeek: 4, going: 5 },
    { perWeek: 3, going: 3 },
    { perWeek: 4 },
  ])
    assert.doesNotMatch(sayOf(doneOf(o)).line, WORKED_OFF, JSON.stringify(o));
});

await c.check('a backlog that is gone by the end leaves none', () => {
  assert.match(
    sayOf(doneOf({ perWeek: 1, going: 10 })).line,
    / About 10 cases were in progress at the start and none at the end of week 26, so that backlog gets worked off\.$/,
  );
  assert.match(
    sayOf(doneOf({ perWeek: 0.2, going: 1 })).line,
    / 1 case was in progress at the start and none at the end of week 26, so that backlog gets worked off\.$/,
  );
});

await c.check('the stated cases still wait in the line and keep the desk busy', () => {
  const [with50, without] = [doneOf({ perWeek: 4, going: 50 }), doneOf({ perWeek: 4 })];
  const weekOne = (d: Done) => must(must(d.results[0]?.queues[0]).waiting[1]);
  assert.ok(weekOne(with50) > weekOne(without) + 30, `${weekOne(with50)} wait after a week, and ${weekOne(without)}`);
  const busy = (d: Done) => must(d.over.people[0]?.busy).middle;
  assert.ok(busy(with50) > busy(without));
  const wait = (d: Done) => must(d.over.people[0]?.wait).middle;
  assert.ok(wait(with50) > wait(without) * 2, 'and the cases behind them wait longer');
});

c.done();
