// What Simulate says first when changes are tried, with no app, on columns judged by hand: the best change is the clearly faster
// one with the shortest time and what it does to the queue is said (gone, shorter, moved to someone, worse), a change that moves
// a queue is named with where to before the best one, a change that is no clear difference is never the best, and the changes
// all together stand in only when none was made on its own. It says what the change saves over the pairs of runs, and how many
// changes the best was picked from.
import assert from 'node:assert';
import type { Spread } from '../src/kit/process/engine/overRuns.ts';
import type { Judged } from '../src/kit/process/views/simColumns.ts';
import { headlineOf } from '../src/kit/process/views/simHeadline.ts';
import type { Effect } from '../src/kit/process/views/simQueue.ts';
import { checks } from './support/checks.ts';
import { flow, hundred } from './support/simRuns.ts';

const c = checks();

// a column judged, for the headline: only what the headline reads of it
const judged = (
  name: string,
  kind: Judged['variant']['kind'],
  sure: 'faster' | 'slower' | 'same',
  e: Effect,
  typical: number | Spread,
  saved?: Spread,
  apart: Judged['variant']['apart'] = [],
  tail: 'faster' | 'slower' | 'same' = 'same',
  tailSaved?: Spread,
): Judged => {
  const done = hundred(() => 100);
  const variant = { id: name, kind, name, said: '', was: '', apart, flow: done.flow };
  const sureWords = {
    faster: 'Faster in 90 of 100 runs',
    slower: 'Slower in 90 of 100 runs',
    same: 'No clear difference',
  };
  const tailWords = {
    faster: { words: 'Slowest tenth faster in 90 of 100 runs', of: '90 of 100 runs' },
    slower: { words: 'Slowest tenth slower in 90 of 100 runs', of: '90 of 100 runs' },
    same: { words: 'No clear difference in the slowest tenth', of: '' },
  };
  const spread = typeof typical === 'number' ? { low: typical, middle: typical, high: typical } : typical;
  return {
    variant,
    done,
    sure: { kind: sure, words: sureWords[sure] },
    tail: { kind: tail, ...tailWords[tail] },
    effect: e,
    typical: spread,
    slowTenth: spread,
    ...(saved ? { saved } : {}),
    ...(tailSaved ? { tailSaved } : {}),
  };
};
// the process as it is now: a typical case takes 90 to 110 hours, 100 in the middle run
const say = (...columns: Judged[]) => headlineOf(flow, { low: 90, middle: 100, high: 110 }, columns);

await c.check('the headline says what the best change does to the queue: gone, shorter, moved or worse', () => {
  const gone = judged('A', 'own', 'faster', { kind: 'gone', from: ['lead'] }, 40);
  assert.deepEqual(say(gone), { text: '“A” removes the queue.', best: 'A' });
  const shorter = judged('A', 'own', 'faster', { kind: 'shorter', from: ['lead'] }, 40);
  assert.deepEqual(say(shorter), { text: '“A” shortens the queue.', best: 'A' });
  const moved = judged('A', 'own', 'faster', { kind: 'moved', from: ['lead'], to: ['boss', 'clerk'] }, 40);
  assert.deepEqual(say(moved), { text: '“A” moves the queue to Boss and Clerk.', best: 'A' });
  const worse = judged('A', 'own', 'slower', { kind: 'worse', to: ['boss'] }, 160);
  assert.deepEqual(say(worse), {
    text: '“A” makes it worse. Cases take longer, and the queue in front of Boss is longer.',
  });
  const slowerMoved = judged('A', 'own', 'slower', { kind: 'moved', from: ['lead'], to: ['boss'] }, 160);
  assert.equal(
    say(slowerMoved).text,
    '“A” makes cases slower, and moves the queue to Boss.',
    'slower is said when it moves one',
  );
  const quicker = judged('A', 'own', 'faster', { kind: 'worse', to: ['boss'] }, 40);
  assert.equal(say(quicker).text, '“A” is faster, but the queue in front of Boss is longer.');
});

await c.check(
  'with no queue to speak of it says how long a case takes, the ranges first and then the middle runs, in the units the figures use',
  () => {
    const faster = judged('A', 'own', 'faster', { kind: 'none' }, { low: 25, middle: 30, high: 35 });
    assert.equal(
      say(faster).text,
      '“A” makes cases faster. A typical case takes 25 to 35 hours, not 3.8 to 4.6 days. In the middle run it takes 30 hours, not 4.2 days.',
    );
    const slower = judged('A', 'own', 'slower', { kind: 'none' }, 300);
    assert.equal(
      say(slower).text,
      '“A” makes cases slower. A typical case takes 12.5 days, not 3.8 to 4.6 days. In the middle run it takes 12.5 days, not 4.2 days.',
    );
    const shorter = judged('A', 'own', 'slower', { kind: 'shorter', from: ['lead'] }, 300);
    assert.match(
      say(shorter).text,
      /^“A” makes cases slower\. A typical case takes 12\.5 days/,
      'and with a shorter queue',
    );
  },
);

await c.check('a change that moves a queue is named, with where to, before the best one', () => {
  const moved = judged('Legal', 'own', 'same', { kind: 'moved', from: ['lead'], to: ['boss'] }, 100);
  const gone = judged('Route', 'own', 'faster', { kind: 'gone', from: ['lead'] }, 40);
  assert.equal(
    say(moved, gone).text,
    '“Legal” moves the queue to Boss. “Route” removes it. “Route” is the faster of 2 changes tried.',
  );
  assert.equal(
    say(gone, moved).text,
    '“Legal” moves the queue to Boss. “Route” removes it. “Route” is the faster of 2 changes tried.',
    'whatever the order they were tried in',
  );
  assert.equal(
    say(moved).text,
    '“Legal” moves the queue to Boss. It makes no clear difference to how long cases take.',
    'a change no faster or slower still says where it moved the queue',
  );
  const best = judged('Fast', 'own', 'faster', { kind: 'moved', from: ['lead'], to: ['boss'] }, 30);
  assert.equal(
    say(moved, best).text,
    '“Legal” moves the queue to Boss. “Fast” moves the queue to Boss. It is the faster of 2 changes tried.',
  );
});

await c.check('the best is the clearly faster change with the shortest time, and never one that is not clear', () => {
  const [a, b] = [
    judged('A', 'own', 'faster', { kind: 'gone', from: ['lead'] }, 60),
    judged('B', 'own', 'faster', { kind: 'shorter', from: ['lead'] }, 50),
  ];
  assert.equal(say(a, b).text, '“B” shortens the queue. It is the faster of 2 changes tried.');
  assert.equal(say(a, b).best, 'B');
  const unclear = judged('C', 'own', 'same', { kind: 'gone', from: ['lead'] }, 10);
  assert.equal(
    say(a, unclear).text,
    '“A” removes the queue. It is the faster of 2 changes tried.',
    'a time that is not clearly better is not the best',
  );
  assert.equal(
    say(unclear).text,
    '“C” makes no clear difference to how long cases take.',
    'and it says so when none is',
  );
  const other = judged('E', 'own', 'same', { kind: 'none' }, 90);
  assert.equal(say(unclear, other).text, 'None of these changes makes a clear difference to how long cases take.');
  const worst = judged('D', 'own', 'slower', { kind: 'worse', to: ['boss'] }, 200);
  assert.equal(
    say(a, worst).text,
    '“A” removes the queue. It is the faster of 2 changes tried.',
    'a slower one does not stand in the way of a faster one',
  );
});

await c.check('all of them together stands in only when no change was made on its own', () => {
  const all = judged('All of them together', 'all', 'faster', { kind: 'gone', from: ['lead'] }, 20);
  const own = judged('A', 'own', 'faster', { kind: 'shorter', from: ['lead'] }, 60);
  assert.equal(say(all, own).text, '“A” shortens the queue.', 'one change on its own is no pick from several');
  assert.equal(say(all).text, '“All of them together” removes the queue.');
  assert.equal(
    say(judged('Before', 'was', 'slower', { kind: 'none' }, 200)).text,
    'Faster now than in “Before”. A typical case takes 3.8 to 4.6 days, not 8.3 days. In the middle run it takes 4.2 days, not 8.3 days.',
    'an earlier version compared with is not a change worth making',
  );
  assert.equal(
    say(judged('Before', 'was', 'same', { kind: 'none' }, 100)).text,
    'No clear difference between now and “Before” in how long cases take.',
  );
});

await c.check('it says what the change saves a typical case over the pairs of runs, as a range', () => {
  const gone: Effect = { kind: 'gone', from: ['lead'] };
  assert.equal(
    say(judged('A', 'own', 'faster', gone, 40, { low: 48, middle: 72, high: 96 })).text,
    '“A” removes the queue. It saves 2 to 4 days in 8 in 10 runs.',
  );
  assert.equal(
    say(judged('A', 'own', 'slower', { kind: 'none' }, 160, { low: -96, middle: -72, high: -48 })).text,
    '“A” makes cases slower. It adds 2 to 4 days in 8 in 10 runs. A typical case takes 6.7 days, not 3.8 to 4.6 days. In the middle run it takes 6.7 days, not 4.2 days.',
    'what a slower one adds, before the times',
  );
  assert.equal(
    say(judged('A', 'own', 'faster', gone, 40, { low: -24, middle: 48, high: 96 })).text,
    '“A” removes the queue. In 8 in 10 runs the difference is between 1 day longer and 4 days shorter.',
    'a range from longer to shorter says both',
  );
  assert.equal(
    say(judged('A', 'own', 'faster', gone, 40, { low: 50, middle: 50, high: 50.5 })).text,
    '“A” removes the queue. It saves 2.1 days in 8 in 10 runs.',
    'and one figure when both ends read the same',
  );
  assert.equal(
    say(judged('Before', 'was', 'slower', { kind: 'none' }, 200, { low: -144, middle: -100, high: -72 })).text,
    'Faster now than in “Before”. The process as it is now saves 3 to 6 days in 8 in 10 runs. A typical case takes 3.8 to 4.6 days, not 8.3 days. In the middle run it takes 4.2 days, not 8.3 days.',
    'an earlier version’s pairs are the other way round',
  );
});

await c.check('when it picks the best of several changes it says how many were tried', () => {
  const [a, b, d] = [60, 50, 70].map((t, i) =>
    judged(`C${i}`, 'own', 'faster', { kind: 'none' }, { low: t, middle: t, high: t }),
  );
  if (!a || !b || !d) assert.fail('no columns');
  assert.match(say(a, b, d).text, /^“C1” makes cases faster\. It is the fastest of 3 changes tried\. A typical/);
  assert.match(say(a, b).text, /It is the faster of 2 changes tried\./);
  const slow = judged('S', 'own', 'slower', { kind: 'none' }, 200);
  assert.match(say(a, slow).text, /It is the faster of 2 changes tried\./, 'every change tried counts, faster or not');
  assert.doesNotMatch(say(a).text, /changes tried/, 'one is no pick');
  assert.doesNotMatch(
    say(slow, judged('T', 'own', 'slower', { kind: 'none' }, 190)).text,
    /changes tried/,
    'nor the slowest',
  );
  const all = judged('All of them together', 'all', 'faster', { kind: 'none' }, 20, undefined, [
    { what: 'Start it sooner', why: 'needs another change' },
  ]);
  assert.match(
    say(a, b, all).text,
    /It is the faster of 2 changes tried on their own\./,
    'one only made with the others',
  );
});

await c.check('a time that reads the same on both sides is not said as a difference', () => {
  const same = judged(
    'A',
    'own',
    'faster',
    { kind: 'none' },
    { low: 90, middle: 100, high: 110 },
    {
      low: 5,
      middle: 6,
      high: 7,
    },
  );
  assert.equal(say(same).text, '“A” makes cases faster. It saves 5 to 7 hours in 8 in 10 runs.');
  const middle = judged('A', 'own', 'faster', { kind: 'none' }, { low: 70, middle: 100, high: 105 });
  assert.equal(
    say(middle).text,
    '“A” makes cases faster. A typical case takes 2.9 to 4.4 days, not 3.8 to 4.6 days.',
    'the range differs and the middle run does not',
  );
});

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
      text: '“A” makes the slowest tenth of cases faster, and a typical case no slower. It saves the slowest tenth 3 to 5 days in 8 in 10 runs.',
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
      '“B” makes the slowest tenth of cases faster, and a typical case no slower. It saves the slowest tenth 3 to 5 days in 8 in 10 runs. It is the faster of 2 changes tried.',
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
      '“A” makes cases faster. It saves 6 to 10 hours in 8 in 10 runs. Its slowest tenth of cases take longer, in 90 of 100 runs. A typical case takes 3.8 days, not 3.8 to 4.6 days. In the middle run it takes 3.8 days, not 4.2 days.',
    );
    const loser = tenth(judged('B', 'own', 'slower', none, 120, { low: -10, middle: -8, high: -6 }), 100, saved);
    assert.equal(
      say(loser).text,
      '“B” makes cases slower. It adds 6 to 10 hours in 8 in 10 runs. Its slowest tenth of cases are faster, in 90 of 100 runs. A typical case takes 5 days, not 3.8 to 4.6 days. In the middle run it takes 5 days, not 4.2 days.',
    );
    const same = tenth(judged('C', 'own', 'faster', none, 90, saved), 100, saved);
    assert.ok(!say(same).text.includes('slowest tenth'), 'going the same way is one sentence, not two');
    const noCount = judged('D', 'own', 'faster', none, 90, saved);
    noCount.tail = { kind: 'slower', words: 'Slowest tenth slower', of: '' };
    assert.match(say(noCount).text, /Its slowest tenth of cases take longer\. /, 'with no count the sentence has none');
  },
);

c.done();
console.log('SIM HEADLINE OK');
