// A change is judged on a typical case and on the slowest tenth, with no app. One that only shortens a path a few cases take
// leaves a typical case where it was and cuts the slowest tenth, so it reads faster for the slowest tenth (more than 7 in 10
// pairs and 5% of the middle pair's time, where a typical case needs 6 in 10), is named in the headline with what it saves the
// slowest tenth, and its column is not set aside as quiet. One that helps a typical case and hurts the slowest tenth, or the
// other way round, says both. A change that does nothing stays "No clear difference", and the guess panel's verdict, which
// reads only a typical case, is as it was.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { isQuiet, judge, type Variant } from '../src/kit/process/views/simColumns.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, timesFor } from '../src/kit/process/views/simFigures.ts';
import { headlineOf } from '../src/kit/process/views/simHeadline.ts';
import { pairOf, pairTenthsOf, sureOf, TAIL_WINS, tailSureOf } from '../src/kit/process/views/simPaired.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { hundred } from './support/simRuns.ts';

const c = checks();

// Claims go through a review; 15 in 100 are sent back to a fix that takes `fix` hours, and the review takes `review` hours
const claims = (review: number, fix: number): Flow =>
  readFlow({
    v: 1,
    name: 'Claims',
    volume: { perWeek: 10, weeks: 26, one: 'claim', many: 'claims', cards: ['vol'] },
    people: [
      { id: 'clerk', name: 'Clerk' },
      { id: 'owner', name: 'Owner' },
    ],
    fields: [],
    steps: [
      { id: 'review', name: 'Review', by: 'clerk', takes: review, takesSaid: { cards: ['r'] }, days: [] },
      { id: 'fix', name: 'Fix', by: 'owner', takes: fix, takesSaid: { cards: ['f'] }, days: [] },
    ],
    moves: [
      { id: 'back', from: 'review', to: 'fix', choice: 'Send back', share: { of: 0.15, cards: ['s'] } },
      { id: 'ok', from: 'review', to: 'done', choice: 'Accept' },
      { id: 'again', from: 'fix', to: 'review' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K', choices: { review: ['Accept'] } }],
  });

const [WEEK, REVIEW] = [168, 48];
const runs = (flow: Flow): Done => doneAll(flow) ?? assert.fail('no runs');
const variant = (id: string, kind: Variant['kind'], flow: Flow): Variant => ({
  id,
  kind,
  name: kind === 'now' ? 'As it is now' : id,
  said: '',
  was: '',
  apart: [],
  flow,
});

/** The column of the change `after` set beside the process `before`, judged as the page judges it, and what the headline says. */
function against(before: Flow, after: Flow, name = 'Fix in a week') {
  const [now, other] = [runs(before), runs(after)];
  const end = defaultEnd(now);
  const judged = judge([variant('now', 'now', before), variant(name, 'own', after)], [now, other], end);
  const [column] = judged;
  if (!column) assert.fail('no column');
  return { column, judged, headline: headlineOf(now.flow, timesFor(now, end).typical, judged), end, now, other };
}

// a typical claim goes straight through the review; only the 15 in 100 sent back go to the fix of 3 weeks
const NOW = claims(REVIEW, 3 * WEEK);

await c.check('a change that shortens only the path a few cases take reads faster for the slowest tenth', () => {
  const { column, now, other, end } = against(NOW, claims(REVIEW, WEEK));
  const tail = pairTenthsOf(now, other, end);
  assert.ok(tail.faster > 70, `the slowest tenth is faster in ${tail.faster} of ${tail.runs} runs, more than 70`);
  assert.equal(column.tail.kind, 'faster');
  assert.equal(column.tail.words, `Slowest tenth faster in ${column.tail.of}`);
  assert.match(column.tail.words, /^Slowest tenth faster in \d+ of 100 runs$/);
  assert.equal(column.sure.kind, 'same', 'a typical claim never goes through the fix, so it is no clear difference');
  assert.equal(column.sure.words, 'No clear difference');
  assert.equal(isQuiet(column), false, 'so its column is not set aside as quiet');
});

await c.check('the headline names that change, says it is the slowest tenth, and what it saves in 8 in 10 runs', () => {
  const { headline, column } = against(NOW, claims(REVIEW, WEEK));
  assert.equal(headline.best, 'Fix in a week');
  assert.match(
    headline.text,
    /^“Fix in a week” makes the slowest tenth of claims faster, and a typical claim no slower\. It saves the slowest tenth [\d.]+ to [\d.]+ (hours|days|weeks) in 8 in 10 runs\.$/,
  );
  assert.ok(column.tailSaved && column.tailSaved.low > 0, 'the saving is over the pairs of the slowest tenth');
});

await c.check('with several changes tried, the headline says how many it was picked from, after what it saves', () => {
  const other = against(NOW, claims(REVIEW, 3 * WEEK), 'Nothing');
  const mine = against(NOW, claims(REVIEW, WEEK));
  const [nothing] = other.judged;
  const [fix] = mine.judged;
  if (!nothing || !fix) return assert.fail('no columns');
  const { text } = headlineOf(mine.now.flow, timesFor(mine.now, mine.end).typical, [nothing, fix]);
  assert.match(text, /in 8 in 10 runs\. It is the faster of 2 changes tried\.$/);
});

await c.check('a change that does nothing stays no clear difference and its column stays quiet', () => {
  const { column, headline } = against(NOW, claims(REVIEW, 3 * WEEK), 'Same again');
  assert.equal(column.sure.words, 'No clear difference');
  assert.equal(column.tail.kind, 'same');
  assert.equal(column.tail.words, 'No clear difference in the slowest tenth');
  assert.equal(headline.text, '“Same again” makes no clear difference to how long claims take.');
  assert.equal(headline.best, undefined);
  assert.equal(isQuiet(column), true);
});

await c.check('a change that helps a typical claim and hurts the slowest tenth says both', () => {
  // the review 2 days to 1.6, the fix 3 weeks to 4
  const { headline, column } = against(NOW, claims(REVIEW * 0.8, 4 * WEEK), 'Quicker review');
  assert.equal(column.sure.kind, 'faster');
  assert.equal(column.tail.kind, 'slower');
  assert.equal(headline.best, 'Quicker review', 'the typical claim is what wins');
  assert.match(
    headline.text,
    /^“Quicker review” makes claims faster\. It saves [\d.]+ to [\d.]+ hours in 8 in 10 runs\. /,
  );
  assert.ok(
    headline.text.includes(`Its slowest tenth of claims take longer, in ${column.tail.of}.`),
    `the slowest tenth is said: ${headline.text}`,
  );
  assert.match(column.tail.words, /^Slowest tenth slower in \d+ of 100 runs$/);
});

await c.check('a change that hurts a typical claim and helps the slowest tenth says both the other way round', () => {
  const { headline, column } = against(claims(REVIEW * 0.8, 4 * WEEK), NOW, 'Longer review');
  assert.equal(column.sure.kind, 'slower');
  assert.equal(column.tail.kind, 'faster');
  assert.equal(headline.best, undefined, 'a change that is slower for a typical claim is not the best');
  assert.match(
    headline.text,
    /^“Longer review” makes claims slower\. It adds [\d.]+ to [\d.]+ hours in 8 in 10 runs\. /,
  );
  assert.ok(headline.text.includes(`Its slowest tenth of claims are faster, in ${column.tail.of}.`), headline.text);
});

await c.check('the slowest tenth needs more than 7 in 10 pairs, where a typical case needs 6', () => {
  assert.equal(TAIL_WINS, 7);
  const now = hundred(() => 100);
  const wins = (n: number) => hundred(i => (i < n ? 80 : 120));
  const [typical, tail] = [
    (n: number) => sureOf(pairOf(now, wins(n), 'done')),
    (n: number) => tailSureOf(pairTenthsOf(now, wins(n), 'done')),
  ];
  assert.equal(tail(70).kind, 'same', '70 of 100 is not more than 7 in 10');
  assert.equal(tail(70).words, 'No clear difference in the slowest tenth');
  assert.equal(typical(70).kind, 'faster', 'though it is more than 6 in 10 for a typical case');
  assert.equal(tail(71).kind, 'faster', 'and 71 is');
  assert.equal(tail(71).words, 'Slowest tenth faster in 71 of 100 runs');
  assert.equal(tail(71).of, '71 of 100 runs');
  assert.equal(tail(30).kind, 'same', '70 slower is no clearer the other way');
  assert.equal(tail(29).kind, 'slower', 'and 71 slower is');
  assert.equal(tail(29).words, 'Slowest tenth slower in 71 of 100 runs');
});

await c.check('a saving under 5% of the middle pair’s slowest tenth is not clear however often it wins', () => {
  const now = hundred(() => 100);
  const by = (hours: number) =>
    tailSureOf(
      pairTenthsOf(
        now,
        hundred(() => 100 - hours),
        'done',
      ),
    );
  assert.equal(by(4).kind, 'same', '4% in every run');
  assert.equal(by(5).kind, 'faster', '5% in every run');
  assert.equal(by(-4).kind, 'same', 'and 4% longer');
  assert.equal(by(-5).kind, 'slower', 'and 5% longer');
});

await c.check('with no runs on one side there is nothing to compare', () => {
  const none = tailSureOf({ faster: 0, slower: 0, runs: 0 });
  assert.deepEqual(none, { kind: 'unknown', words: 'Nothing to compare', of: '' });
});

c.done();
console.log('SIM TAIL OK');
