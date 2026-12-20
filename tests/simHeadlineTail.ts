// What Simulate says first when a change is judged on the slowest tenth as well as a typical case, with no app, on columns judged
// by hand: a change that is faster only for the slowest tenth is the best when no typical case is clearly faster, one that is
// slower only for the slowest tenth is named, with what it adds, and is never the best, a typical case that is clearly slower or
// faster is named before it, a change whose typical case and slowest tenth go opposite ways says both, and an earlier version
// compared with is told on a typical case, then on the slowest tenth.
import assert from 'node:assert';
import type { Spread } from '../src/kit/process/engine/overRuns.ts';
import type { Judged } from '../src/kit/process/views/simColumns.ts';
import type { Effect } from '../src/kit/process/views/simQueue.ts';
import { checks } from './support/checks.ts';
import { judged, say } from './support/simJudged.ts';

const c = checks();

// a column that is faster for the slowest tenth, with the time it takes and what it saves there
const tenth = (c: Judged, slowTenth: number, tailSaved: Spread, tail: 'faster' | 'slower' = 'faster'): Judged => ({
  ...c,
  tail: { kind: tail, words: `Slowest tenth ${tail} in 90 of 100 runs`, of: '90 of 100 runs' },
  slowTenth: { low: slowTenth, middle: slowTenth, high: slowTenth },
  tailSaved,
});

await c.check(
  'a change that is faster only for the slowest tenth is the best when no typical case is clearly faster',
  () => {
    const none: Effect = { kind: 'none' };
    const saved = { low: 72, middle: 96, high: 120 };
    const only = tenth(judged('A', 'own', 'same', none, 100), 300, saved);
    assert.deepEqual(say(only), {
      text: '“A” makes the slowest tenth of cases faster, and a typical case is not clearly slower. It saves the slowest tenth 3 to 5 days in 8 in 10 runs.',
      best: 'A',
    });
    const gone = tenth(judged('A', 'own', 'same', { kind: 'gone', from: ['lead'] }, 100), 300, saved);
    assert.equal(
      say(gone).text,
      '“A” removes the queue. It saves the slowest tenth 3 to 5 days in 8 in 10 runs.',
      'a queue it removes is said first, and the saving is still the slowest tenth’s',
    );
    const worse = tenth(judged('A', 'own', 'same', { kind: 'worse', to: ['boss'] }, 100), 300, saved);
    assert.equal(
      say(worse).text,
      '“A” makes the slowest tenth of cases faster, but the queue in front of Boss is longer. It saves the slowest tenth 3 to 5 days in 8 in 10 runs.',
    );
    const mixed = tenth(judged('A', 'own', 'same', none, 100), 300, { low: -24, middle: 96, high: 120 });
    assert.match(
      say(mixed).text,
      /In 8 in 10 runs the difference for the slowest tenth is between 1 day longer and 5 days shorter\.$/,
    );
  },
);

await c.check(
  'of several that are faster only for the slowest tenth, the one with the shortest slowest tenth is the best',
  () => {
    const none: Effect = { kind: 'none' };
    const saved = { low: 72, middle: 96, high: 120 };
    const a = tenth(judged('A', 'own', 'same', none, 100), 300, saved);
    const b = tenth(judged('B', 'own', 'same', none, 100), 200, saved);
    assert.equal(
      say(a, b).text,
      '“B” makes the slowest tenth of cases faster, and a typical case is not clearly slower. It saves the slowest tenth 3 to 5 days in 8 in 10 runs. It cuts the slowest tenth more of 2 changes tried.',
    );
    assert.equal(say(a, b).best, 'B');
  },
);

await c.check(
  'a typical case that is clearly faster is the best before one that is faster only for the slowest tenth',
  () => {
    const none: Effect = { kind: 'none' };
    const saved = { low: 72, middle: 96, high: 120 };
    const only = tenth(judged('A', 'own', 'same', none, 100), 100, saved);
    const typical = judged('B', 'own', 'faster', none, 60);
    assert.equal(say(only, typical).best, 'B');
    assert.match(say(only, typical).text, /^“B” makes cases faster\./);
  },
);

await c.check(
  'a change whose typical case is clearly slower is not the best for being faster for the slowest tenth',
  () => {
    const none: Effect = { kind: 'none' };
    const slower = tenth(judged('A', 'own', 'slower', none, 160), 100, { low: 72, middle: 96, high: 120 });
    assert.equal(say(slower).best, undefined);
    assert.match(say(slower).text, /^“A” makes cases slower\./);
  },
);

await c.check(
  'a change faster for a typical case and slower for the slowest tenth says so, and the other way round',
  () => {
    const none: Effect = { kind: 'none' };
    const saved = { low: 6, middle: 8, high: 10 };
    const winner = tenth(
      judged('A', 'own', 'faster', none, 90, saved),
      400,
      { low: -96, middle: -72, high: -48 },
      'slower',
    );
    assert.equal(
      say(winner).text,
      '“A” makes cases faster. It saves 6 to 10 hours in 8 in 10 runs. A typical case takes 3.8 days, not 3.8 to 4.6 days. In the middle run it takes 3.8 days, not 4.2 days. Its slowest tenth of cases take longer, in 90 of 100 runs, by 2 to 4 days in 8 in 10 runs.',
      'after the sentences about a typical case, with how long',
    );
    const loser = tenth(judged('B', 'own', 'slower', none, 120, { low: -10, middle: -8, high: -6 }), 100, {
      low: 72,
      middle: 96,
      high: 120,
    });
    assert.equal(
      say(loser).text,
      '“B” makes cases slower. It adds 6 to 10 hours in 8 in 10 runs. A typical case takes 5 days, not 3.8 to 4.6 days. In the middle run it takes 5 days, not 4.2 days. Its slowest tenth of cases are faster, in 90 of 100 runs, by 3 to 5 days in 8 in 10 runs.',
    );
    const same = tenth(judged('C', 'own', 'faster', none, 90, saved), 100, saved);
    assert.ok(!say(same).text.includes('slowest tenth'), 'going the same way is one sentence, not two');
    const across = tenth(
      judged('D', 'own', 'faster', none, 90, saved),
      400,
      { low: -96, middle: -72, high: 24 },
      'slower',
    );
    assert.match(
      say(across).text,
      /Its slowest tenth of cases take longer, in 90 of 100 runs\.$/,
      'a range that runs from one way to the other has no one amount to say',
    );
    const unsaid = tenth(judged('E', 'own', 'faster', none, 90, saved), 400, { low: 0, middle: 0, high: 0 }, 'slower');
    delete unsaid.tailSaved;
    assert.match(
      say(unsaid).text,
      /Its slowest tenth of cases take longer, in 90 of 100 runs\.$/,
      'and so has none at all',
    );
  },
);

await c.check('a change that is slower only for the slowest tenth says so, and is not the best', () => {
  const none: Effect = { kind: 'none' };
  const adds = { low: -120, middle: -96, high: -72 };
  const slow = (e: Effect, name = 'A', at = 300) => tenth(judged(name, 'own', 'same', e, 100), at, adds, 'slower');
  assert.deepEqual(say(slow(none)), {
    text: '“A” makes the slowest tenth of cases slower, and a typical case is not clearly faster. It adds the slowest tenth 3 to 5 days in 8 in 10 runs.',
  });
  assert.equal(
    say(slow({ kind: 'moved', from: ['lead'], to: ['boss'] })).text,
    '“A” makes the slowest tenth of cases slower, and moves the queue to Boss. It adds the slowest tenth 3 to 5 days in 8 in 10 runs.',
  );
  assert.equal(
    say(slow({ kind: 'worse', to: ['boss'] })).text,
    '“A” makes it worse. The slowest tenth of cases take longer, and the queue in front of Boss is longer. It adds the slowest tenth 3 to 5 days in 8 in 10 runs.',
  );
  assert.match(
    say(slow({ kind: 'gone', from: ['lead'] })).text,
    /^“A” makes the slowest tenth of cases slower, and a typical case is not clearly faster\./,
    'a queue it shortens does not turn it into a change that helps',
  );
  const mixed = tenth(judged('A', 'own', 'same', none, 100), 300, { low: -120, middle: -96, high: 48 }, 'slower');
  assert.match(
    say(mixed).text,
    /In 8 in 10 runs the difference for the slowest tenth is between 5 days longer and 2 days shorter\.$/,
  );
});

await c.check(
  'of several that are slower only for the slowest tenth, the one with the longest is named, with no pick said',
  () => {
    const none: Effect = { kind: 'none' };
    const adds = { low: -120, middle: -96, high: -72 };
    const a = tenth(judged('A', 'own', 'same', none, 100), 300, adds, 'slower');
    const b = tenth(judged('B', 'own', 'same', none, 100), 500, adds, 'slower');
    assert.match(say(a, b).text, /^“B” makes the slowest tenth of cases slower/);
    assert.doesNotMatch(say(a, b).text, /changes tried/);
    assert.equal(say(a, b).best, undefined);
  },
);

await c.check(
  'a typical case that is clearly slower is named before one that is slower only for the slowest tenth',
  () => {
    const none: Effect = { kind: 'none' };
    const adds = { low: -120, middle: -96, high: -72 };
    const only = tenth(judged('A', 'own', 'same', none, 100), 900, adds, 'slower');
    const typical = judged('B', 'own', 'slower', none, 160);
    assert.match(say(only, typical).text, /^“B” makes cases slower\./);
    const faster = tenth(judged('C', 'own', 'faster', none, 60), 900, adds, 'slower');
    assert.match(say(only, faster).text, /^“C” makes cases faster\./, 'and a typical case that is faster is the best');
    assert.equal(say(only, faster).best, 'C');
  },
);

await c.check(
  'an earlier version is told on a typical case, then on the slowest tenth, then no clear difference',
  () => {
    const none: Effect = { kind: 'none' };
    const adds = { low: 72, middle: 96, high: 120 };
    const [before, now] = [judged('Before', 'was', 'same', none, 100), 'The process as it is now'];
    // the pairs are of the earlier version against now: faster for it is slower for now
    assert.equal(
      say(tenth(before, 100, adds)).text,
      `The slowest tenth of cases is slower now than in “Before”, and a typical case is not clearly faster. ${now} adds the slowest tenth 3 to 5 days in 8 in 10 runs.`,
    );
    assert.equal(
      say(tenth(before, 100, { low: -120, middle: -96, high: -72 }, 'slower')).text,
      `The slowest tenth of cases is faster now than in “Before”, and a typical case is not clearly slower. ${now} saves the slowest tenth 3 to 5 days in 8 in 10 runs.`,
    );
    assert.equal(say(before).text, 'No clear difference between now and “Before” in how long cases take.');
    const typical = tenth(
      judged('Before', 'was', 'slower', none, 200, { low: -144, middle: -100, high: -72 }),
      100,
      adds,
    );
    assert.equal(
      say(typical).text,
      'Faster now than in “Before”. The process as it is now saves 3 to 6 days in 8 in 10 runs. A typical case takes 3.8 to 4.6 days, not 8.3 days. In the middle run it takes 4.2 days, not 8.3 days. Now the slowest tenth of cases take longer, in 90 of 100 runs, by 3 to 5 days in 8 in 10 runs.',
      'a typical case first, and the slowest tenth when it goes the other way, from now’s side',
    );
  },
);

c.done();
console.log('SIM HEADLINE TAIL OK');
