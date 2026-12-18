// What Simulate says first when changes are tried, with no app, on columns judged by hand: the best change is the clearly faster
// one with the shortest time and what it does to the queue is said (gone, shorter, moved to someone, worse), a change that moves
// a queue is named with where to before the best one, a change that is no clear difference is never the best, and the changes
// all together stand in only when none was made on its own.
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
): Judged => {
  const done = hundred(() => 100);
  const variant = { id: name, kind, name, said: '', was: '', apart: [], flow: done.flow };
  const sureWords = {
    faster: 'Faster in 90 of 100 runs',
    slower: 'Slower in 90 of 100 runs',
    same: 'No clear difference',
  };
  const spread = typeof typical === 'number' ? { low: typical, middle: typical, high: typical } : typical;
  return { variant, done, sure: { kind: sure, words: sureWords[sure] }, effect: e, typical: spread };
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
  assert.equal(say(moved, gone).text, '“Legal” moves the queue to Boss. “Route” removes it.');
  assert.equal(
    say(gone, moved).text,
    '“Legal” moves the queue to Boss. “Route” removes it.',
    'whatever the order they were tried in',
  );
  assert.equal(
    say(moved).text,
    '“Legal” moves the queue to Boss. It makes no clear difference to how long cases take.',
    'a change no faster or slower still says where it moved the queue',
  );
  const best = judged('Fast', 'own', 'faster', { kind: 'moved', from: ['lead'], to: ['boss'] }, 30);
  assert.equal(say(moved, best).text, '“Legal” moves the queue to Boss. “Fast” moves the queue to Boss.');
});

await c.check('the best is the clearly faster change with the shortest time, and never one that is not clear', () => {
  const [a, b] = [
    judged('A', 'own', 'faster', { kind: 'gone', from: ['lead'] }, 60),
    judged('B', 'own', 'faster', { kind: 'shorter', from: ['lead'] }, 50),
  ];
  assert.equal(say(a, b).text, '“B” shortens the queue.');
  assert.equal(say(a, b).best, 'B');
  const unclear = judged('C', 'own', 'same', { kind: 'gone', from: ['lead'] }, 10);
  assert.equal(say(a, unclear).text, '“A” removes the queue.', 'a time that is not clearly better is not the best');
  assert.equal(
    say(unclear).text,
    '“C” makes no clear difference to how long cases take.',
    'and it says so when none is',
  );
  const other = judged('E', 'own', 'same', { kind: 'none' }, 90);
  assert.equal(say(unclear, other).text, 'None of these changes makes a clear difference to how long cases take.');
  const worst = judged('D', 'own', 'slower', { kind: 'worse', to: ['boss'] }, 200);
  assert.equal(say(a, worst).text, '“A” removes the queue.', 'a slower one does not stand in the way of a faster one');
});

await c.check('all of them together stands in only when no change was made on its own', () => {
  const all = judged('All of them together', 'all', 'faster', { kind: 'gone', from: ['lead'] }, 20);
  const own = judged('A', 'own', 'faster', { kind: 'shorter', from: ['lead'] }, 60);
  assert.equal(say(all, own).text, '“A” shortens the queue.');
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

c.done();
console.log('SIM HEADLINE OK');
