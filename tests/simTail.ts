// A change is judged on a typical case and on the slowest tenth, with no app. One that only shortens a path a few cases take
// leaves a typical case where it was and cuts the slowest tenth, so it reads faster for the slowest tenth (more than 7 in 10
// pairs and 5% of the middle pair's time, where a typical case needs 6 in 10), is named in the headline with what it saves the
// slowest tenth, and its column is not set aside as quiet. One that only lengthens the slowest tenth is named too, with what it
// adds, and an earlier version compared with is told the same way. One that helps a typical case and hurts the slowest tenth, or
// the other way round, says both. A change that does nothing stays "No clear difference", and the guess panel's verdict, which
// reads only a typical case, is as it was. The columns drawn, the ones set aside and the line a column says under how sure it is
// are chosen by functions here, which the page only maps.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { asideOf, type Judged, shownOf, tailLine } from '../src/kit/process/views/simColumns.ts';
import {
  pairOf,
  pairTenthsOf,
  type Sure,
  sureOf,
  type TailSure,
  tailSureOf,
} from '../src/kit/process/views/simPaired.ts';
import { checks } from './support/checks.ts';
import { hundred } from './support/simRuns.ts';
import { type Change, claims, claimsColumns, REVIEW, WEEK } from './support/simTailFlow.ts';

const c = checks();

/** The column of the change `after` set beside the process `before`, judged as the page judges it, and what the headline says. */
function against(before: Flow, after: Flow, name = 'Fix in a week', kind: 'own' | 'was' = 'own') {
  const cols = claimsColumns(before, [[name, after, kind]]);
  const [column] = cols.judged;
  return { ...cols, column: column ?? assert.fail('no column') };
}

// a typical claim goes straight through the review; only the 15 in 100 sent back go to the fix of 3 weeks
const NOW = claims(REVIEW, 3 * WEEK);
const quicker = (name = 'Quicker review'): Change => [name, claims(REVIEW * 0.8, 4 * WEEK)];

await c.check('a change that shortens only the path a few cases take reads faster for the slowest tenth', () => {
  const { column, now, dones, end } = against(NOW, claims(REVIEW, WEEK));
  const tail = pairTenthsOf(now, dones[1] ?? assert.fail('no runs'), end);
  assert.ok(tail.faster > 70, `the slowest tenth is faster in ${tail.faster} of ${tail.runs} runs, more than 70`);
  assert.equal(column.tail.kind, 'faster');
  assert.equal(column.tail.words, `Slowest tenth faster in ${column.tail.of}`);
  assert.match(column.tail.words, /^Slowest tenth faster in \d+ of 100 runs of this model$/);
  assert.equal(column.sure.kind, 'same', 'a typical claim never goes through the fix, so it is no clear difference');
  assert.equal(column.sure.words, 'No clear difference');
});

await c.check('the headline names that change, says it is the slowest tenth, and what it saves in 8 in 10 runs', () => {
  const { headline, column } = against(NOW, claims(REVIEW, WEEK));
  assert.equal(headline.best, 'Fix in a week');
  assert.match(
    headline.text,
    /^“Fix in a week” makes the slowest tenth of claims faster, and a typical claim is not clearly slower\. It saves the slowest tenth [\d.]+ to [\d.]+ (hours|days|weeks) in 8 in 10 runs\.$/,
  );
  assert.ok(column.tailSaved && column.tailSaved.low > 0, 'the saving is over the pairs of the slowest tenth');
});

await c.check('with several changes tried, the headline says how many it was picked from, after what it saves', () => {
  const two = claimsColumns(NOW, [
    ['Fix in a week', claims(REVIEW, WEEK)],
    ['Nothing', NOW],
  ]);
  assert.match(two.headline.text, /in 8 in 10 runs\. It cuts the slowest tenth more of 2 changes tried\.$/);
  const three = claimsColumns(NOW, [
    ['Fix in 2 weeks', claims(REVIEW, 2 * WEEK)],
    ['Fix in a week', claims(REVIEW, WEEK)],
    ['Nothing', NOW],
  ]);
  assert.equal(three.headline.best, 'Fix in a week', 'the one with the shortest slowest tenth');
  assert.match(
    three.headline.text,
    /^“Fix in a week” makes the slowest tenth of claims faster, and a typical claim is not clearly slower\. It saves the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\. It cuts the slowest tenth most of 3 changes tried\.$/,
    'said of the slowest tenth, not as the fastest of three, which a typical claim does not bear out',
  );
});

await c.check('a change that does nothing stays no clear difference and its column stays quiet', () => {
  const { column, headline, judged, variants } = against(NOW, NOW, 'Same again');
  assert.equal(column.sure.words, 'No clear difference');
  assert.equal(column.tail.kind, 'same');
  assert.equal(column.tail.words, 'No clear difference in the slowest tenth');
  assert.equal(headline.text, '“Same again” makes no clear difference to how long claims take.');
  assert.equal(headline.best, undefined);
  assert.deepEqual(
    asideOf(judged).map(j => j.variant.id),
    ['Same again'],
  );
  assert.deepEqual(
    shownOf(variants, judged, false).map(v => v.id),
    ['now'],
  );
});

await c.check('a change that lengthens only the slowest tenth says so, and what it adds, and is not best', () => {
  const { headline, column, judged, variants } = against(NOW, claims(REVIEW, 4 * WEEK), 'Fix in 4 weeks');
  assert.equal(column.tail.kind, 'slower');
  assert.equal(column.sure.kind, 'same', 'a typical claim never goes through the fix');
  assert.match(
    headline.text,
    /^“Fix in 4 weeks” makes the slowest tenth of claims slower, and a typical claim is not clearly faster\. It adds the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
  );
  assert.ok(column.tailSaved && column.tailSaved.high < 0, 'it adds time in the pairs of the slowest tenth');
  assert.equal(headline.best, undefined, 'a change that lengthens the slowest tenth is not the best');
  assert.deepEqual(
    shownOf(variants, judged, false).map(v => v.id),
    ['now', 'Fix in 4 weeks'],
    'and its column is not set aside as quiet',
  );
});

await c.check(
  'of changes that lengthen only the slowest tenth, the one with the longest is named, and no pick is said',
  () => {
    const { headline } = claimsColumns(NOW, [
      ['Fix in 4 weeks', claims(REVIEW, 4 * WEEK)],
      ['Fix in 6 weeks', claims(REVIEW, 6 * WEEK)],
      ['Same again', NOW],
    ]);
    assert.match(
      headline.text,
      /^“Fix in 6 weeks” makes the slowest tenth of claims slower, and a typical claim is not clearly/,
    );
    assert.doesNotMatch(headline.text, /changes tried/, 'a change that is worse is not picked from several');
    assert.equal(headline.best, undefined);
  },
);

await c.check(
  'a typical case that is clearly slower is named before a change that lengthens only the slowest tenth',
  () => {
    const { headline } = claimsColumns(NOW, [
      ['Fix in 4 weeks', claims(REVIEW, 4 * WEEK)],
      ['Longer review', claims(REVIEW * 1.3, 3 * WEEK)],
    ]);
    assert.match(headline.text, /^“Longer review” makes claims slower\./);
  },
);

await c.check('a change that helps a typical claim and hurts the slowest tenth says both, with how long', () => {
  // the review 2 days to 1.6, the fix 3 weeks to 4
  const { headline, judged } = claimsColumns(NOW, [quicker()]);
  const [column] = judged;
  assert.equal(column?.sure.kind, 'faster');
  assert.equal(column?.tail.kind, 'slower');
  assert.equal(headline.best, 'Quicker review', 'the typical claim is what wins');
  assert.match(
    headline.text,
    /^“Quicker review” makes claims faster\. It saves [\d.]+ to [\d.]+ hours in 8 in 10 runs\. A typical claim takes .*\. In the middle run it takes .*\. Its slowest tenth of claims take longer, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
    'the sentences about a typical claim stay together, and the trade-off follows them',
  );
});

await c.check('a change that hurts a typical claim and helps the slowest tenth says both the other way round', () => {
  const { headline, judged } = claimsColumns(claims(REVIEW * 0.8, 4 * WEEK), [['Longer review', NOW]]);
  const [column] = judged;
  assert.equal(column?.sure.kind, 'slower');
  assert.equal(column?.tail.kind, 'faster');
  assert.equal(headline.best, undefined, 'a change that is slower for a typical claim is not the best');
  assert.match(
    headline.text,
    /^“Longer review” makes claims slower\. It adds [\d.]+ to [\d.]+ hours in 8 in 10 runs\. .* Its slowest tenth of claims are faster, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
  );
});

await c.check('an earlier version is told on the slowest tenth when a typical case reads the same', () => {
  const faster = against(NOW, claims(REVIEW, WEEK), 'Before', 'was');
  assert.equal(faster.column.sure.kind, 'same');
  assert.equal(
    faster.column.tail.kind,
    'faster',
    'the column of the earlier version says it is faster for the slowest tenth',
  );
  assert.match(
    faster.headline.text,
    /^The slowest tenth of claims is slower now than in “Before”, and a typical claim is not clearly faster\. The process as it is now adds the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
  );
  const slower = against(NOW, claims(REVIEW, 4 * WEEK), 'Before', 'was');
  assert.match(
    slower.headline.text,
    /^The slowest tenth of claims is faster now than in “Before”, and a typical claim is not clearly slower\. The process as it is now saves the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
  );
  assert.equal(faster.headline.best, undefined);
  const same = against(NOW, NOW, 'Before', 'was');
  assert.equal(same.headline.text, 'No clear difference between now and “Before” in how long claims take.');
});

await c.check(
  'an earlier version is told on a typical case first, with the slowest tenth when it goes the other way',
  () => {
    // the earlier version has the quicker review and the longer fix
    const { headline, judged } = claimsColumns(NOW, [['Before', claims(REVIEW * 0.8, 4 * WEEK), 'was']]);
    const [column] = judged;
    assert.equal(column?.sure.kind, 'faster');
    assert.equal(column?.tail.kind, 'slower');
    assert.match(
      headline.text,
      /^Slower now than in “Before”\. The process as it is now adds [\d.]+ to [\d.]+ hours in 8 in 10 runs\. /,
    );
    assert.match(
      headline.text,
      /Now the slowest tenth of claims are faster, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
      'now the slowest tenth is the faster one',
    );
    const alike = claimsColumns(NOW, [['Before', claims(REVIEW * 0.8, 3 * WEEK), 'was']]);
    assert.doesNotMatch(alike.headline.text, /slowest tenth/, 'going the same way is said once');
  },
);

await c.check('a column says the slowest tenth under how sure it is of a typical case only when they differ', () => {
  const sure = (kind: Sure['kind']): Sure => ({ kind, words: `typical ${kind}` });
  const tail = (kind: Sure['kind']): TailSure => ({ kind, words: `tenth ${kind}`, of: '9 of 10 runs' });
  const line = (typical: Sure['kind'], tenth: Sure['kind']) => tailLine({ sure: sure(typical), tail: tail(tenth) });
  assert.equal(
    line('same', 'faster')?.words,
    'tenth faster',
    'a typical case with no clear difference and a faster tenth',
  );
  assert.equal(line('same', 'slower')?.words, 'tenth slower');
  assert.equal(line('faster', 'slower')?.words, 'tenth slower', 'opposite ways');
  assert.equal(line('slower', 'faster')?.words, 'tenth faster');
  assert.equal(line('faster', 'faster'), undefined, 'the same way is said once, by the typical case');
  assert.equal(line('slower', 'slower'), undefined);
  assert.equal(line('same', 'same'), undefined, 'nothing to say');
  assert.equal(line('faster', 'same'), undefined);
  assert.equal(line('same', 'unknown'), undefined);
  const { column } = against(NOW, claims(REVIEW, WEEK));
  assert.equal(tailLine(column)?.words, column.tail.words, 'on a column worked out from runs');
  assert.equal(tailLine(against(NOW, NOW).column), undefined);
});

await c.check('a column is set aside only when a typical case, the slowest tenth and the queue all say nothing', () => {
  const cols = claimsColumns(NOW, [
    ['Fix in a week', claims(REVIEW, WEEK)],
    ['Fix in 4 weeks', claims(REVIEW, 4 * WEEK)],
    quicker(),
    ['Same again', NOW],
  ]);
  const ids = (list: { id: string }[]) => list.map(v => v.id);
  assert.deepEqual(ids(shownOf(cols.variants, cols.judged, false)), [
    'now',
    'Fix in a week',
    'Fix in 4 weeks',
    'Quicker review',
  ]);
  assert.deepEqual(
    asideOf(cols.judged).map(j => j.variant.id),
    ['Same again'],
  );
  assert.deepEqual(ids(shownOf(cols.variants, cols.judged, true)), ids(cols.variants), 'every one when asked for');
  const noop = cols.judged.find((j: Judged) => j.variant.id === 'Same again') ?? assert.fail('no column');
  const moves = { ...noop, effect: { kind: 'gone' as const, from: ['clerk'] } };
  assert.deepEqual(asideOf([moves]), [], 'a column that does something to a queue is not set aside');
});

await c.check('the slowest tenth needs more than 7 in 10 pairs, where a typical case needs 6', () => {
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
  assert.equal(tail(71).words, 'Slowest tenth faster in 71 of 100 runs of this model');
  assert.equal(tail(71).of, '71 of 100 runs of this model');
  assert.equal(tail(30).kind, 'same', '70 slower is no clearer the other way');
  assert.equal(tail(29).kind, 'slower', 'and 71 slower is');
  assert.equal(tail(29).words, 'Slowest tenth slower in 71 of 100 runs of this model');
});

await c.check('a saving under 5% of the middle pair’s slowest tenth is not clear however often it wins', () => {
  // the middle pair, by what it saves, is run 49 when every run saves the same; it took 200 hours when no other run took more
  // than 100, so 5% of its time is 10 hours where 5% of what the others took, or of what the change took, is less
  const now = hundred(i => (i === 49 ? 200 : 100));
  const by = (hours: number) =>
    pairTenthsOf(
      now,
      hundred(i => (i === 49 ? 200 : 100) - hours),
      'done',
    );
  assert.equal(by(1).middleWas, 200, 'the middle pair is the one that took 200 hours');
  const [saves, adds] = [(hours: number) => tailSureOf(by(hours)), (hours: number) => tailSureOf(by(-hours))];
  assert.equal(saves(9.9).kind, 'same', 'just under 5% of the middle pair’s 200 hours');
  assert.equal(saves(10).kind, 'faster', 'and 5%');
  assert.equal(adds(9.9).kind, 'same', 'and as much longer');
  assert.equal(adds(10).kind, 'slower');
  const flat = hundred(() => 100);
  const flatBy = (hours: number) =>
    tailSureOf(
      pairTenthsOf(
        flat,
        hundred(() => 100 - hours),
        'done',
      ),
    );
  assert.equal(flatBy(4).kind, 'same', '4% in every run');
  assert.equal(flatBy(5).kind, 'faster', '5% in every run');
});

await c.check('with no runs on one side there is nothing to compare', () => {
  const none = tailSureOf({ faster: 0, slower: 0, runs: 0 });
  assert.deepEqual(none, { kind: 'unknown', words: 'Nothing to compare', of: '' });
});

c.done();
console.log('SIM TAIL OK');
