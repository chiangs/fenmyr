// What Time and Simulate say of work and waiting, with no app. Time: how each visit's time splits, the table's cell for it, and
// how much of one case's time someone is working on it, with what is guessed and which steps don't say. Simulate: the card for
// how much of a typical case's time someone is working on it, where a case's time goes step by step for the end the figures are
// for, how busy each role with a limit is with the one cases wait for named, and a growing line said of people as people. A
// flow that says nothing of work shows none of it. On the repairs fixture, a busier repairs and the pilots flow.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { spansOf } from '../src/kit/process/engine/time.ts';
import { busyLine, busyOf } from '../src/kit/process/views/simBusy.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { splitOf } from '../src/kit/process/views/simSplit.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { splitWords, workCell, workingLine } from '../src/kit/process/views/workWords.ts';
import { checks } from './support/checks.ts';
import { madeAt } from './support/queueFlow.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';
import { pilots } from './support/simPilots.ts';

const c = checks();

const repairsRaw = (perWeek = 12) => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  raw.volume.perWeek = perWeek;
  return raw;
};
const repairs = (perWeek?: number): Flow => readFlow(repairsRaw(perWeek));
const need = (d: Done | undefined): Done => d ?? assert.fail('no runs');
const caseOf = (flow: Flow, id: string) => flow.cases.find(k => k.id === id) ?? assert.fail(id);

await c.check('a visit’s time splits into its work and the waiting after it, and says when the work is a guess', () => {
  assert.equal(splitWords({ hours: 1, guess: false }, 4), '1 h of work, then 3 h waiting');
  assert.equal(splitWords({ hours: 6, guess: true }, 6), 'all of it work, a guess');
  assert.equal(splitWords({ hours: 0, guess: false }, 48), 'all of it waiting');
  assert.equal(splitWords(undefined, 1), '', 'a step that doesn’t say');
  assert.equal(splitWords({ hours: 0, guess: false }, 0), '', 'a step that takes no time');
  assert.deepEqual(
    [workCell({ hours: 1, guess: false }, 4), workCell({ hours: 6, guess: true }, 6), workCell(undefined, 1)],
    ['1 h', 'All, a guess', 'Not said'],
  );
  assert.equal(workCell({ hours: 0, guess: false }, 48), 'None');
});

await c.check('Time: the boiler is worked on for 13 of its 97 hours, and the bars carry the split', () => {
  const flow = repairs();
  const kase = caseOf(flow, 'boiler');
  const time = caseTime(flow, kase, runCase(flow, kase));
  assert.equal(
    time.working,
    'Someone is working on it for 13% of its time, 13 h in all. Some of that work is a guess. Sign the repair off doesn’t say how much of it is work, so it counts as waiting.',
  );
  const bar = (step: string) => time.lanes.find(l => l.step === step)?.bars[0] ?? assert.fail(step);
  assert.equal(bar('triage').work, 1);
  assert.match(bar('triage').words, /takes 4 h, 1 h of work, then 3 h waiting$/);
  assert.equal(bar('parts').work, 0);
  assert.equal(bar('visit').work, 6);
  assert.equal(bar('sign').work, undefined, 'the manager has no people, and the step says nothing of work');
  assert.deepEqual(
    time.facts.map(f => f.work),
    ['Not said', '1 h', '6 h, a guess', 'None', 'All, a guess', 'Not said'],
  );
});

await c.check('Time: a case’s own time for a step sets the work the visit says, as the run counts it', () => {
  // Legal's review of K takes 72 h, three working days: 8 h of each of the first three, which is 24 h of work and not the
  // 16 h that the step's own 48 h hold, so the bar and the table say the 24 h the run counts, a day of the clock like the
  // pause and the waiting beside it, and the line, which sums the work of every role, says it in hours
  const raw = contractsRaw(2, {});
  raw.cases = [{ id: 'k', name: 'K', takes: { review: 72 } }];
  const flow = readFlow(raw);
  const kase = caseOf(flow, 'k');
  const run = runCase(flow, kase);
  const time = caseTime(flow, kase, run);
  const bar = time.lanes.find(l => l.step === 'review')?.bars[0] ?? assert.fail('no review bar');
  assert.deepEqual(
    [run.hours, bar.work, bar.pieces],
    [
      72,
      24,
      [
        [0, 8],
        [24, 32],
        [48, 56],
      ],
    ],
  );
  assert.match(bar.words, /1 day of work, a guess, paused 1 day 8 h outside working hours, then 16 h waiting$/);
  assert.equal(time.facts.find(f => f.name === 'Legal review')?.work, '1 day, a guess');
  assert.match(time.working ?? '', /^Someone is working on it for 33% of its time, 24 h in all\./);
});

await c.check('Time on a flow that says nothing of work reads as it did: no line, and no work on a bar', () => {
  const flow = pilots();
  for (const kase of flow.cases) {
    const time = caseTime(flow, kase, runCase(flow, kase));
    assert.equal(time.working, undefined);
    assert.ok(time.lanes.every(l => l.bars.every(b => b.work === undefined && !b.words.includes('work'))));
  }
  assert.equal(workingLine(flow, spansOf(flow, runCase(flow, caseOf(flow, flow.cases[0]?.id ?? ''))), 10), undefined);
});

await c.check('Simulate: a card says how much of a typical repair’s time someone is working on it', () => {
  // at 6 a week, which keeps the one fixer busy most of an office day and lets them keep up
  const done = need(doneAll(repairs(6)));
  const card = figuresOf(done, defaultEnd(done))?.cards.find(k => k.id === 'working');
  assert.ok(card, 'a card for it');
  assert.equal(card.label, 'Someone is working on it for');
  assert.match(card.range, /^\d+% to \d+%$/);
  assert.equal(
    card.note,
    'of its time, counting only the steps that say how much is work. Some of that work is a guess.',
  );
  const share = done.over.finished.working ?? assert.fail('no share');
  assert.equal(card.middle, `${Math.round(share.middle * 100)}% in the middle run`);
  assert.equal(
    figuresOf(need(doneAll(pilots())), null)?.cards.find(k => k.id === 'working'),
    undefined,
    'pilots',
  );
});

await c.check('Simulate: where a repair’s time goes, step by step, on average over every case that finished', () => {
  // two repairs at once with one desk person: the second waits an hour for triage, and the fixer then for the first's visit
  const raw = repairsRaw(2);
  raw.volume.weeks = 1;
  raw.people[1].people.count = 1;
  const desk = readFlow(raw);
  const made = [madeAt(1, 0, { choices: { visit: ['Fixed'] } }), madeAt(2, 0, { choices: { visit: ['Fixed'] } })];
  const done = need(doneOf(desk, [simulateCases(desk, made, 1)]));
  const split = splitOf(done, 'done') ?? assert.fail('no split');
  assert.equal(split.title, 'Where a repair’s time goes');
  assert.equal(
    split.line,
    'What each step adds to a repair that ends at Fixed, on average over all such repairs of every run.',
  );
  // triage: 1 h of work then 3 h each, and the second waits 1 h for the desk; visit: 6 h of work each, the first from 13:00
  // to 17:00 and Tuesday 09:00 to 11:00 with the night between, 16 h paused, and the second reaching the fixer at 14:00 and
  // waiting for Tuesday 11:00, 21 h, then working 6 h with no night in it, so 8 h paused on average and no time waiting after;
  // sign: 1 h each, the first reached Tuesday 11:00, the second at 17:00 and waiting for Wednesday 09:00, 16 h, which is all
  // before the Manager's day begins and so is not a wait in line
  assert.deepEqual(
    split.rows.map(r => [r.step, r.work, r.paused, r.line, r.day, r.rest, r.untold, r.parts]),
    [
      [
        'triage',
        1,
        0,
        0.5,
        0,
        3,
        0,
        '1 hour of work, 0.5 hours waiting for Repairs desk, 3 hours waiting, nobody busy',
      ],
      [
        'visit',
        6,
        8,
        10.5,
        0,
        0,
        0,
        '6 hours of work, a guess, paused 8 hours outside Fixer’s hours, 10.5 hours waiting for Fixer',
      ],
      ['sign', 0, 0, 0, 8, 0, 1, '1 hour, work not said, 8 hours for Manager’s day to begin'],
    ],
  );
  assert.equal(split.most, 24.5);
  assert.equal(splitOf(need(doneAll(pilots())), null), undefined, 'pilots says nothing of work');
});

await c.check('Simulate: how busy each role with a limit is, and the one cases wait for is named', () => {
  // one fixer gets through some 6 visits in the 40 hours of a week. At 1 repair a week the ones in line wait for less than a
  // tenth of what a repair takes, so nobody is named. At 4 they wait for more than that, though the fixer can still take in as
  // many as reach them
  const calm = busyOf(need(doneAll(repairs(1)))) ?? assert.fail('no rows');
  assert.deepEqual(
    calm.rows.map(r => [r.name, r.limit]),
    [
      ['Repairs desk', '2 people'],
      ['Fixer', '1 person'],
      ['Manager', '40 a week'],
    ],
    'the manager, who handles so many a week, has a row too',
  );
  assert.deepEqual(calm.named, [], 'nobody is waited for at 1 a week');
  const done = need(doneAll(repairs(4)));
  const busy = busyOf(done) ?? assert.fail('no rows');
  const fixer = busy.rows.find(r => r.person === 'fixer') ?? assert.fail('no fixer');
  const over = done.over.people.find(p => p.person === 'fixer') ?? assert.fail('no fixer in the runs');
  assert.equal(over.growing, false, 'the fixer takes in as many as reach them');
  assert.deepEqual(busy.named, [busyLine(fixer, over, { one: 'repair', many: 'repairs' })]);
  assert.match(
    busy.named[0] ?? '',
    /^Fixer is busy \d+% of the time, and repairs wait about [\d.]+ (hours|days) for them once they could begin, a tenth or more of what a typical repair takes\.$/,
  );
});

await c.check('a line of people that keeps growing says how busy they are, not what they handle', () => {
  const done = need(doneAll(repairs(16)));
  const say = sayOf(done);
  assert.equal(say.headline, 'Repairs pile up in front of Fixer');
  assert.match(
    say.line,
    /^Fixer is busy (9\d|100)% of the time: about [\d.]+ repairs a week reach them, and they get through about [\d.]+\. /,
  );
  // the desk works all 4 hours of triage, every time, so its 2 people get through 20 in the 40 hours of their week, the fixer
  // has people enough that the desk falls behind, and the manager, who handles so many a week, keeps the words for that
  const raw = repairsRaw(24);
  raw.steps[1].work = 4;
  raw.steps[1].takesRange = { from: 4, to: 4, cards: ['triage-step'] };
  raw.people[2].people.count = 20;
  raw.people[3].handles.cases = 10;
  const two = sayOf(need(doneAll(readFlow(raw))));
  assert.equal(two.headline, 'Repairs pile up in front of Repairs desk, then Manager');
  assert.match(
    two.line,
    /^Repairs desk’s 2 people are busy (9\d|100)% of the time: about 2[345](\.\d)? repairs a week reach them, and they get through about 20\. Manager gets about [\d.]+ repairs a week and handles 10\. /,
  );
});

c.done();
console.log('WORK VIEWS OK');
