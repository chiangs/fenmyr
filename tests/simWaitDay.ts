// With no app, the words a pill says of a wait that has hours in it before its role's day begins: the wait in line leads, each part
// in the unit its own middle reads best in, and those hours come on a line of their own, so a role that is barely busy doesn't
// read as a queue for its overnight hours. Where there is no wait in line to speak of, the hours lead and the line is left out.
// A wait with no split is worded as before (tests/simWaits.ts).
import assert from 'node:assert';
import { type WaitPart, waitWords } from '../src/shared/simWaits.ts';
import { checks } from './support/checks.ts';

type Spread = WaitPart['wait'];
const spread = (middle: number, low: number, high: number): Spread => ({ middle, low, high });
// a wait of two parts, the whole being their sum
const halved = (line: Spread, day: Spread, growing = false): WaitPart => ({
  cards: ['a'],
  wait: spread(line.middle + day.middle, line.low + day.low, line.high + day.high),
  growing,
  split: { line, day },
});
// the figures of Legal reviewing 2 hours of work in the contracts flow: the wait in line is barely there
const [line, day] = [spread(0.15171, 0.070219, 0.246251), spread(8.13125, 6.997748, 9.845339)];
const begins = 'and 7 to 9.8 hours for the day to begin';

const c = checks();

await c.check('a split wait leads with the wait in line and says the hours before the day on a line of its own', () => {
  assert.deepStrictEqual(waitWords(halved(line, day), false), {
    shown: 'Waits 0.1 to 0.2 hours',
    day: begins,
    more: '0.2 hours in line in the middle run',
  });
  assert.strictEqual(waitWords(halved(line, day), true).shown, 'Waits 0.1 to 0.2 hours in all', 'a lane’s says in all');
});

await c.check('each part is told in the unit its own middle reads best in', () => {
  assert.deepStrictEqual(waitWords(halved(spread(3, 2, 5), spread(72, 60, 100)), false), {
    shown: 'Waits 2 to 5 hours',
    day: 'and 2.5 to 4.2 days for the day to begin',
    more: '3 hours in line in the middle run',
  });
  assert.strictEqual(waitWords(halved(line, spread(8, 8, 8)), false).day, 'and 8 hours for the day to begin');
});

await c.check('a line that keeps growing says so first, with the hours before the day after it', () => {
  assert.deepStrictEqual(waitWords(halved(spread(448.8, 225.8, 797.4), spread(15.3, 13.3, 18.7), true), false), {
    shown: 'Piles up: waits 1.3 to 4.7 weeks',
    day: 'and 13.3 to 18.7 hours for the day to begin',
    more: '2.7 weeks in line in the middle run',
  });
});

await c.check('with no wait in line to speak of the hours before the day lead, and are said once', () => {
  const none = spread(0.01, 0, 0.04);
  assert.deepStrictEqual(waitWords(halved(none, day), false), {
    shown: 'Waits 7 to 9.8 hours for the day to begin',
    day: '',
    more: '8.1 hours in the middle run',
  });
  assert.strictEqual(
    waitWords(halved(none, day), true).shown,
    'Waits 7 to 9.8 hours for the day to begin',
    'a lane’s too',
  );
  assert.strictEqual(waitWords(halved(spread(0.05, 0.05, 0.05), day), false).day, '', '3 minutes is none');
  assert.strictEqual(waitWords(halved(spread(0.06, 0.05, 0.06), day), false).day, begins, 'a little over is not');
  // as Where the time goes, which tells a step's average: a run whose longest wait is over 3 minutes doesn't bring it back
  assert.strictEqual(waitWords(halved(spread(0.025, 0.003, 0.052), day), false).day, '', 'the middle decides');
});

c.done();
