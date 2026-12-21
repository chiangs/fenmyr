// A day typed in a step's work box is its role's working day (#1151). Work is done in its role's working hours, so 1 day of
// work on the contracts flow is the 8 hours Legal works in a day and 1 week the 40 of a working week, while a step's time
// stays on the clock, and a system's day is 24 hours. A work of 16 hours is said "2 days of work" and 12 hours "12 hours",
// and the guess that a step with no work is all work says the hours its role works in the step's time, not its time. A work
// is never more than those hours, so 3 days on a step of 2 is refused. No app runs.
import assert from 'node:assert';
import { workUnits } from '../src/kit/process/engine/clock.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import type { Effect, Tried } from '../src/kit/process/views/guessMoves.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf, guessLine } from '../src/kit/process/views/simAssume.ts';
import { takesUpdate, timeShown, workUpdate } from '../src/kit/process/views/simEdits.ts';
import { CLOCK, timeText, workScale } from '../src/kit/process/views/simTime.ts';
import { workedIn } from '../src/kit/process/views/workedWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw, work } from './support/simContracts.ts';

const c = checks();
type Raw = Record<string, unknown>;

const contracts = readFlow(contractsRaw(2, {}));
const scale = workScale(contracts, 'review');
const must = <T>(x: T | undefined): T => x ?? assert.fail('nothing there');
// contracts with Legal changed, and the other people of the flow after them, as the contracts have them
const owner = { id: 'owner', name: 'Owner' };
const legalOf = (change: Raw): Raw => ({ id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] }, ...change });
const withPeople = (raw: Raw, ...people: Raw[]): Raw => ({ ...raw, people: [owner, ...people] });
const legal = (change: Raw, more: Raw[] = []): Raw => withPeople(contractsRaw(2, {}, more), legalOf(change));
const workRow = (flow = contracts, written = flow) =>
  must(assumedOf(flow, { written }).rows.find(r => r.key === 'work:review'));

await c.check('a role’s day and week are the hours it works in them, a system’s the clock’s', () => {
  assert.deepStrictEqual(scale, { hours: 1, days: 8, weeks: 40 }, 'Legal works 09:00 to 17:00 on weekdays');
  assert.deepStrictEqual(workUnits(contracts, 'review'), { day: 8, week: 40 });
  assert.deepStrictEqual(workScale(readFlow(legal({ hours: { from: 9, to: 13 } })), 'review'), {
    hours: 1,
    days: 4,
    weeks: 20,
  });
  assert.deepStrictEqual(
    workScale(readFlow(legal({ hours: { from: 8, to: 18 } }, [{ id: 'sat', days: ['sat'], takes: 1 }])), 'review'),
    { hours: 1, days: 10, weeks: 60 },
    'a day the role is asked to work on is a working day of its week',
  );
  const bot = withPeople(contractsRaw(2, {}, [{ id: 'check', by: 'bot', takes: 2 }]), legalOf({}), {
    id: 'bot',
    name: 'Bot',
    system: true,
  });
  assert.deepStrictEqual(workScale(readFlow(bot), 'check'), CLOCK, 'a system works round the clock');
  assert.deepStrictEqual(workScale(contracts, 'nobody'), CLOCK, 'a step that is not there has the clock’s');
});

await c.check('a day typed is the role’s working day, a week their working week, and hours are hours', () => {
  assert.deepStrictEqual(workUpdate('review', 1, 'days', scale), { 'flow.steps.review.work': 8 });
  assert.deepStrictEqual(workUpdate('review', 0.5, 'weeks', scale), { 'flow.steps.review.work': 20 });
  assert.deepStrictEqual(workUpdate('review', 12, 'hours', scale), { 'flow.steps.review.work': 12 });
  assert.deepStrictEqual(
    workUpdate('review', 1, 'days'),
    { 'flow.steps.review.work': 24 },
    'with no scale, a day of the clock',
  );
  assert.deepStrictEqual(
    takesUpdate('review', 1, 'days'),
    { 'flow.steps.review.takes': 24 },
    'and the time stays on the clock',
  );
});

await c.check('a work is shown in its role’s days while it reads in them, and else in hours', () => {
  assert.deepStrictEqual(timeShown(16, undefined, scale), { figure: 2, unit: 'days' });
  assert.deepStrictEqual(timeShown(12, undefined, scale), { figure: 12, unit: 'hours' });
  assert.deepStrictEqual(timeShown(4, 'days', scale), { figure: 0.5, unit: 'days' }, 'the unit chosen stays');
  assert.deepStrictEqual(timeShown(20, 'weeks', scale), { figure: 0.5, unit: 'weeks' });
  assert.deepStrictEqual(timeShown(80, undefined, scale), { figure: 2, unit: 'weeks' });
  assert.deepStrictEqual(timeShown(16), { figure: 16, unit: 'hours' }, 'a time on the clock is as it was');
  assert.deepStrictEqual(timeShown(48), { figure: 2, unit: 'days' });
  assert.strictEqual(timeText(16, undefined, scale), '2 days');
  assert.strictEqual(timeText(16), '16 hours');
});

await c.check('Assumptions says a work of 16 hours is 2 days of work, and 12 hours 12 hours', () => {
  const sixteen = readFlow(contractsRaw(2, work(16)));
  assert.strictEqual(workRow(sixteen).value, '2 days of work');
  assert.strictEqual(workRow(readFlow(contractsRaw(2, work(12)))).value, '12 hours of work');
  const set = withTweaks(contracts, { 'flow.steps.review.work': 16 }).flow;
  const row = workRow(set, contracts);
  assert.strictEqual(row.value, '2 days of work', 'set in the panel as it is said');
  assert.match(row.was ?? '', /^Was all of it\. /);
  const again = withTweaks(sixteen, { 'flow.steps.review.work': 8 }).flow;
  assert.match(workRow(again, sixteen).was ?? '', /^Was 2 days\. /, 'what it was is said as its role’s days too');
  assert.strictEqual(
    workRow(again, sixteen).value,
    '8 hours of work',
    'a day is told in hours up to two, as on the clock',
  );
});

await c.check('the guess says the hours its role works in the step’s time, not the time', () => {
  assert.strictEqual(
    workRow().where,
    'No card says how much of it is work, so someone is busy for the 16 hours Legal works in its 2 days',
  );
  const short = readFlow(contractsRaw(2, { takes: 6 }));
  assert.strictEqual(
    workRow(short).where,
    'No card says how much of it is work, so someone is busy for all of its 6 hours',
    'a step that fits in a working day is all of its time',
  );
  const over = readFlow(contractsRaw(2, { takes: 10 }));
  assert.strictEqual(
    workRow(over).where,
    'No card says how much of it is work, so someone is busy for the 8 hours Legal works in its 10 hours',
    'and one that runs past 17:00 is the hours to then',
  );
});

await c.check('the line beside the headline and the words of a guess tried say them too', () => {
  assert.deepStrictEqual(workedIn(contracts, 'review', 48), {
    busyFor: 'the 16 hours Legal works in its 2 days',
    shareOf: 'the 16 hours Legal works in its 2 days',
  });
  assert.deepStrictEqual(workedIn(contracts, 'review', 6), { busyFor: 'all of its 6 hours', shareOf: 'its 6 hours' });
  const says = guessLine(readFlow(contractsRaw(2, { takesRange: { from: 24, to: 72, cards: ['r'] } })));
  assert.match(
    says ?? '',
    /such as how much of Legal review is work \(the 16 hours Legal works in its 2 days\)\. A different number could change it\.$/,
  );
});

await c.check(
  'a work of more days than its role works in the step’s time is refused, and one that fits is taken',
  () => {
    const typed = (days: number) => withTweaks(contracts, workUpdate('review', days, 'days', scale));
    const more = typed(3);
    assert.deepStrictEqual(
      more.ignored,
      ['flow.steps.review.work: is more than the 16 hours its role works in the 48 hours the step takes'],
      '3 days are 24 hours, and Legal works 16 of the 48 the review takes',
    );
    assert.strictEqual(more.flow.steps.find(s => s.id === 'review')?.work, undefined, 'and the step is as it was');
    const fits = typed(2);
    assert.deepStrictEqual(fits.ignored, []);
    assert.strictEqual(fits.flow.steps.find(s => s.id === 'review')?.work, 16, '2 days are the 16 hours it can hold');
  },
);

await c.check('the words of a guess tried say its work in its role’s days, as its row does', () => {
  const long = readFlow(contractsRaw(2, { takes: 96, work: 24 }));
  assert.strictEqual(workRow(long).value, '3 days of work', 'a step of 4 days on the clock, the work 24 hours');
  const guess = guessesOf(long).find(t => t.key === 'work:review')?.guess ?? assert.fail('no guess work:review');
  const same: Tried = {
    runs: 1,
    started: [],
    stopped: [],
    queue: { kind: 'none', people: [] },
    queueMoved: false,
    sure: 'same',
  };
  const effect: Effect = {
    key: 'work:review',
    guess,
    tried: [{ dir: 'lower', value: 16, tried: same }],
    matters: true,
  };
  assert.strictEqual(
    effectLine(long, effect),
    'At 2 days of work, it would make no clear difference to how long contracts take.',
    'the 16 hours tried are 2 working days, not “16 hours”',
  );
  assert.match(
    matterLine(long, { end: null, headline: same.queue, effects: [effect], together: [] }) ?? '',
    /kept Legal busy for 2 days and not 3 days, /,
  );
});

c.done();
console.log('WORK DAYS OK');
