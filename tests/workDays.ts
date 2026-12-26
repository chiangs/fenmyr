// A day typed in a step's work box is its role's working day (#1151). Work is done in its role's working hours, so 1 day of
// work on the contracts flow is the 8 hours Legal works in a day and 1 week the 40 of a working week, while a step's time
// stays on the clock, and a system's day is 24 hours. A work of 16 hours is said "2 days of work" and 12 hours "12 hours",
// and the guess that a step with no work is all work says the hours its role works in the step's time, not its time. A work
// is never more than those hours, so 3 days on a step of 2 is refused. The tries that set a step's work say it the same way:
// "Legal review, now 2 days of work", the form for it starting on 1 day, and "Legal review is 1 day of work", while a
// waiting stays on the clock. Everywhere else a step's work is said on its own it is said in those days as well: the board's
// and the comparison's lines and the words of a change a build made. A line that breaks one step's time into parts, as Time
// does, says every part on the clock, the work too, so the parts add up to how long the step takes, and the sum of every
// role's work is told in hours. No app runs.
import assert from 'node:assert';
import { workUnits } from '../src/kit/process/engine/clock.ts';
import { hoursText } from '../src/kit/process/engine/cond.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { read } from '../src/kit/process/engine/numberSlots.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { tryText } from '../src/kit/process/engine/tries.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import type { Effect, Tried } from '../src/kit/process/views/guessMoves.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { takesUpdate, timeShown, workUpdate } from '../src/kit/process/views/simEdits.ts';
import { CLOCK, timeText, workScale } from '../src/kit/process/views/simTime.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { daysAndHours, hoursFrom, partSteps } from '../src/kit/process/views/tryOptions.ts';
import { workedIn } from '../src/kit/process/views/workedWords.ts';
import { splitWords, workCell } from '../src/kit/process/views/workWords.ts';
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

await c.check('a day is the hours it is told in, and the clock’s 24 when none is', () => {
  assert.strictEqual(hoursText(12, 8), '1 day 4 h');
  assert.strictEqual(hoursText(16, 8), '2 days');
  assert.strictEqual(hoursText(8, 8), '1 day');
  assert.strictEqual(hoursText(1.5, 8), '1 h 30 min', 'a time inside the day has no day');
  assert.strictEqual(
    hoursText(9, 7.5),
    '1 day 1 h 30 min',
    'the hours and minutes are those left in a day of 7.5 hours',
  );
  assert.strictEqual(hoursText(7.5, 7.5), '1 day', 'and the minutes of the day are not left over');
  assert.strictEqual(hoursText(12), '12 h', 'a time on the clock is as it was');
  assert.strictEqual(hoursText(36), '1 day 12 h');
  assert.strictEqual(hoursText(0, 8), '0 h');
});

await c.check('the boxes of a work are filled and read in days of its role’s working day', () => {
  assert.deepStrictEqual(daysAndHours(12, scale), { days: '1', hours: '4' });
  assert.deepStrictEqual(daysAndHours(8, scale), { days: '1', hours: '0' }, 'half of the 16 hours is a day');
  assert.deepStrictEqual(daysAndHours(5, scale), { days: '', hours: '5' });
  assert.deepStrictEqual(daysAndHours(12), { days: '', hours: '12' }, 'on the clock 12 hours are not a day');
  assert.strictEqual(hoursFrom('1', '', scale), 8);
  assert.strictEqual(hoursFrom('1', '4', scale), 12);
  assert.strictEqual(hoursFrom('', '6', scale), 6);
  assert.strictEqual(hoursFrom('1', ''), 24, 'a day of the clock when no scale is given');
});

await c.check('the tries that set a work say it in its role’s days, and the wait stays on the clock', () => {
  const label = must(partSteps(contracts, 'work')[0]);
  assert.strictEqual(label.label, 'Legal review, now 2 days of work');
  assert.strictEqual(label.hours, 16);
  assert.deepStrictEqual(tryText({ kind: 'work', step: 'review', hours: 8 }, contracts), {
    what: 'Legal review is 1 day of work',
    was: 'Was 2 days',
  });
  assert.strictEqual(
    tryText({ kind: 'work', step: 'review', hours: 12 }, contracts).what,
    'Legal review is 1 day 4 h of work',
  );
  assert.strictEqual(
    must(partSteps(contracts, 'wait')[0]).label,
    'Legal review, now waits 24 min',
    'the 2 days of work fill all but 24 minutes of its 48 hours on average, and what is left is told on the clock',
  );
  assert.deepStrictEqual(tryText({ kind: 'wait', step: 'review', hours: 24 }, contracts), {
    what: 'Legal review waits 1 day after its work',
    was: 'Was 24 min',
  });
  const bot = readFlow(
    withPeople(contractsRaw(2, {}, [{ id: 'check', by: 'bot', takes: 48, ...work(36) }]), legalOf({}), {
      id: 'bot',
      name: 'Bot',
      system: true,
    }),
  );
  assert.strictEqual(
    must(partSteps(bot, 'work').find(p => p.value === 'check')).label,
    'Legal step, now 1 day 12 h of work',
    'a system works round the clock, so its day is 24 hours',
  );
  assert.strictEqual(tryText({ kind: 'work', step: 'check', hours: 24 }, bot).what, 'Legal step is 1 day of work');
});

// contracts with a system's step of 36 hours of work after Legal review, and contracts with Legal review saying `review`
const botFlow = () =>
  readFlow(
    withPeople(contractsRaw(2, {}, [{ id: 'check', by: 'bot', takes: 48, ...work(36) }]), legalOf({}), {
      id: 'bot',
      name: 'Bot',
      system: true,
    }),
  );
const contractsWith = (review: Raw) => readFlow(contractsRaw(2, review));

await c.check('the board says a step’s work in its role’s days, and a system’s in days of the clock', () => {
  const said = (flow: Flow) => numberLines(flow).filter(l => l.includes('of work'));
  assert.deepStrictEqual(said(contractsWith(work(16))), ['Legal review is 2 days of work.']);
  assert.deepStrictEqual(said(contractsWith(work(12))), ['Legal review is 1 day 4 h of work.']);
  assert.deepStrictEqual(
    said(contractsWith(work(6))),
    ['Legal review is 6 h of work.'],
    'a time inside a day has no day',
  );
  assert.ok(
    said(botFlow()).includes('Legal step is 1 day 12 h of work.'),
    'a system works round the clock, so a day of its work is 24 hours',
  );
  assert.deepStrictEqual(
    said(contractsWith({ takes: 10 })),
    ['Legal review is 1 day of work (a guess).'],
    'the guess is the 8 hours Legal works in its 10, not the 10',
  );
  assert.deepStrictEqual(said(contractsWith({})), ['Legal review is 2 days of work (a guess).']);
});

await c.check('the comparison and a change build say a step’s work in its role’s days', () => {
  assert.deepStrictEqual(changeLines(contractsWith(work(4)), contractsWith(work(16))), [
    'Changed the step Legal review: is 2 days of work (was 4 h of work).',
  ]);
  assert.strictEqual(
    read(contractsWith(work(16)), { key: 'work', id: 'review' })?.words,
    'how much of Legal review is work, 2 days',
  );
  assert.strictEqual(read(contractsWith(work(4)), { key: 'work', id: 'review' })?.words.endsWith(', 4 h'), true);
  assert.strictEqual(
    read(botFlow(), { key: 'work', id: 'check' })?.words,
    'how much of Legal step is work, 1 day 12 h',
    'a system’s day is the clock’s',
  );
});

await c.check('Time says every part of a visit’s time on the clock, so the parts add up to how long it takes', () => {
  const flow = readFlow(contractsRaw(2, work(16)));
  const kase = must(flow.cases[0]);
  const bar = must(caseTime(flow, kase, runCase(flow, kase)).lanes.find(l => l.step === 'review')?.bars[0]);
  // Legal's review runs over a night: 16 hours of work in their day, the 16 hours of night and the morning after waiting
  assert.match(
    bar.words,
    /, takes 2 days, 16 h of work, paused 16 h outside working hours, then 16 h waiting$/,
    'the work is not 2 days of Legal’s here, beside a time of 2 days of the clock’s',
  );
  const parts = [...bar.words.matchAll(/(\d+(?:\.\d+)?) h/g)].map(m => Number(m[1]));
  assert.deepStrictEqual(parts, [16, 16, 16]);
  assert.strictEqual(
    parts.reduce((a, b) => a + b, 0),
    bar.end - bar.start,
    'the parts add up to how long the visit takes',
  );
  assert.strictEqual(
    splitWords({ hours: 16, guess: false }, 48, 16),
    '16 h of work, paused 16 h outside working hours, then 16 h waiting',
  );
  assert.strictEqual(workCell({ hours: 12, guess: true }, 48), '12 h, a guess');
  assert.strictEqual(workCell({ hours: 30, guess: false }, 48), '1 day 6 h', 'a day of the clock, as the time is');
});

await c.check('Time’s table says a visit’s work on the clock, and the sum over every role in hours', () => {
  // Legal works 8 hours a day and Ops 10, so Ops' 25 hours of work are 1 day 1 h of the clock's, not 2 days 5 h of theirs, and
  // the 41 hours the two work are no number of either's days
  const raw = {
    ...contractsRaw(2, work(16), [{ id: 'ship', by: 'ops', takes: 100, ...work(25) }]),
    people: [
      owner,
      { id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] } },
      { id: 'ops', name: 'Ops', people: { count: 1, cards: ['c'] }, hours: { from: 8, to: 18 } },
    ],
  };
  const flow = readFlow(raw);
  const kase = must(flow.cases[0]);
  const time = caseTime(flow, kase, runCase(flow, kase));
  const words = (step: string) => must(time.lanes.find(l => l.step === step)?.bars[0]).words;
  assert.match(words('review'), /, 16 h of work, paused 16 h outside working hours, then 16 h waiting$/);
  assert.match(words('ship'), /, 1 day 1 h of work, paused /);
  assert.deepStrictEqual(
    time.facts.map(f => [f.name, f.work]),
    [
      ['Submit', 'Not said'],
      ['Legal review', '16 h'],
      ['Legal step', '1 day 1 h'],
    ],
  );
  assert.match(time.working ?? '', /, 41 h in all\./);
});

c.done();
console.log('WORK DAYS OK');
