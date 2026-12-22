// The tries and boxes that change a step's work, its waiting and a role's people, with no app: doing a step's work faster and
// waiting less after it each change their own part and set the step's time to keep the other, and move a range a card gave
// for the time in proportion, are refused where a step doesn't say how much of it is work, are read from outside, said in
// words, found in a build and offered on the steps that have that part. Adding a person to a role is a limit like the others, and takes the
// role below 85% busy where one person more is enough. The boxes in What this assumes set a step's work and a role's people
// as controls, refuse what the flow wouldn't take and put back what the cards said. On the repairs fixture, and for the
// range a contract review's time is given, a review of its own.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { BUSY, busyOf } from '../src/kit/process/views/simBusy.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import {
  awayUpdate,
  type Edits,
  peopleUpdate,
  putBackUpdate,
  refusal,
  workUpdate,
} from '../src/kit/process/views/simEdits.ts';
import { partSteps } from '../src/kit/process/views/tryOptions.ts';
import { LIMIT_KINDS, limitBoxes, limitFrom } from '../src/kit/process/views/volumeOptions.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

const repairsRaw = (perWeek = 12) => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  raw.volume.perWeek = perWeek;
  return raw;
};
const repairs = (perWeek?: number): Flow => readFlow(repairsRaw(perWeek));
const flow = repairs();
const step = (f: Flow, id: string) => f.steps.find(s => s.id === id) ?? assert.fail(id);
const tried = (t: Try, on: Flow = flow) => applyTries(on, [t]);
const control = { cards: [], source: 'control' };
const boiler = (f: Flow) => runCase(f, f.cases.find(k => k.id === 'boiler') ?? assert.fail('boiler')).hours;

await c.check(
  'doing the work faster cuts the step’s work and sets its time to keep the waiting after it as it was',
  () => {
    // an hour of work begun in the last three quarters of an hour of Desk's day runs on into the next, so Triage's 4 h wait
    // 2.7 h on average after it, not 3; half an hour of work runs on from only the last, so the time that keeps that wait is
    // 3.3 h, not 3.5
    const triage = step(tried({ kind: 'work', step: 'triage', hours: 0.5 }).flow, 'triage');
    assert.deepEqual([triage.takes, triage.work, triage.workSaid, triage.takesSaid], [3.3, 0.5, control, control]);
    // Visit and fix has no work of its own: its Fixer has people, so all 6 h are a guess at work
    const visit = step(tried({ kind: 'work', step: 'visit', hours: 2 }).flow, 'visit');
    assert.deepEqual([visit.takes, visit.work, visit.workSaid], [2, 2, control]);
    const twice = boiler(tried({ kind: 'work', step: 'visit', hours: 2 }).flow);
    // all 6 h of a visit are the fixer's work, done in their hours, so a visit that ran past 17:00 loses its night too
    assert.equal(twice, boiler(flow) - 24, 'the boiler, visited twice, takes 24 h less');
  },
);

await c.check('waiting less cuts the step’s time and leaves its work, still said by whoever said it', () => {
  const triage = step(tried({ kind: 'wait', step: 'triage', hours: 1 }).flow, 'triage');
  assert.deepEqual([triage.takes, triage.work, triage.workSaid], [2.1, 1, step(flow, 'triage').workSaid]);
  const parts = step(tried({ kind: 'wait', step: 'parts', hours: 24 }).flow, 'parts');
  assert.deepEqual([parts.takes, parts.work], [24, 0]);
  assert.equal(boiler(tried({ kind: 'wait', step: 'parts', hours: 24 }).flow), boiler(flow) - 24);
  // 6 h of a visit's work, begun after 11:00, run on into the next day, so a wait of 2 h after them is a time of 13.1 h
  const guessed = step(tried({ kind: 'wait', step: 'visit', hours: 2 }).flow, 'visit');
  assert.deepEqual(
    [guessed.takes, guessed.work, guessed.workSaid],
    [13.1, 6, undefined],
    'a guessed work stays a guess',
  );
});

// a contract review that takes `takes` hours by Legal's ten people, so nobody queues, with `work` of them work and a range
// the cards gave, or none
const reviewRaw = (work: number, takes: number, range?: [number, number]) => ({
  v: 1,
  name: 'Contracts',
  volume: { perWeek: 3, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
  people: [
    { id: 'owner', name: 'Owner' },
    { id: 'legal', name: 'Legal', people: { count: 10, cards: ['c'] } },
  ],
  fields: [],
  steps: [
    { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
    {
      id: 'review',
      name: 'Legal review',
      by: 'legal',
      takes,
      takesSaid: { cards: ['rev'] },
      ...(range ? { takesRange: { from: range[0], to: range[1], cards: ['rev'] } } : {}),
      work,
      workSaid: { cards: ['w'] },
      days: [],
    },
  ],
  moves: [
    { id: 'm1', from: 'submit', to: 'review' },
    { id: 'm2', from: 'review', to: 'done' },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
const review = (f: Flow) => step(f, 'review');
const near = (a: number | undefined, b: number, why: string) =>
  assert.ok(a !== undefined && Math.abs(a - b) < 1e-5, `${why}: ${a} is not ${b}`);

await c.check('a work or wait try moves a range a card gave with the step’s time, in the same ratio', () => {
  const given = readFlow(reviewRaw(12, 48, [36, 72]));
  // the review waits 9.6 h after its 12 h of work: halved, that is a time of 39.3 h, and with the work at 6 h, 28 h
  for (const [t, takes] of [
    [{ kind: 'wait', step: 'review', hours: 4.8 }, 39.3],
    [{ kind: 'work', step: 'review', hours: 6 }, 28],
  ] as const) {
    const after = review(tried(t, given).flow);
    near(after.takes, takes, `${t.kind} try's time`);
    near(after.takesRange?.from, (36 * takes) / 48, `${t.kind} try's quickest of 8 in 10`);
    near(after.takesRange?.to, (72 * takes) / 48, `${t.kind} try's slowest of 8 in 10`);
    assert.deepEqual(after.takesRange?.cards, ['rev'], 'the cards that gave the range still do');
  }
  assert.equal(review(given).takesRange?.from, 36, 'the flow tried is as it was');
  const none = readFlow(reviewRaw(12, 48));
  assert.equal(review(tried({ kind: 'wait', step: 'review', hours: 4.8 }, none).flow).takesRange, undefined);
  // a step that takes no time has nothing to scale a range by, so it keeps the one it was given
  const nothing = readFlow(reviewRaw(0, 0, [2, 4]));
  const filled = review(tried({ kind: 'wait', step: 'review', hours: 5 }, nothing).flow);
  assert.deepEqual([filled.takes, filled.takesRange?.from, filled.takesRange?.to], [5, 2, 4]);
});

await c.check('waiting less or working faster never makes the typical case longer than it was', () => {
  // 16 h of work are two of Legal's days, so a shorter time can't make the review quicker: but a range left at 48 h round
  // a time of 32 h drew a long tail, which made the typical contract take far longer than it was
  const given = readFlow(reviewRaw(16, 48, [48, 48]));
  const typical = (f: Flow) =>
    (doneAll(f) ?? assert.fail('no runs')).over.finished.typical?.middle ?? assert.fail('no time');
  const before = typical(given);
  for (const t of [
    { kind: 'wait', step: 'review', hours: 0.2 },
    { kind: 'wait', step: 'review', hours: 0 },
    { kind: 'work', step: 'review', hours: 8 },
  ] as const) {
    const after = typical(tried(t, given).flow);
    assert.ok(after <= before + 1e-9, `${t.kind} to ${t.hours} h makes it ${after} h, from ${before} h`);
  }
});

await c.check(
  'a step that doesn’t say how much is work, a step that isn’t there and a time below 0 are refused',
  () => {
    const why = (t: Try) => tried(t).ignored.map(i => i.why);
    assert.deepEqual(why({ kind: 'work', step: 'sign', hours: 0.5 }), ['doesn’t say how much of it is work']);
    assert.deepEqual(why({ kind: 'wait', step: 'sign', hours: 0 }), ['doesn’t say how much of it is work']);
    assert.deepEqual(why({ kind: 'wait', step: 'nope', hours: 1 }), ['names no step nope']);
    assert.deepEqual(why({ kind: 'work', step: 'triage', hours: -1 }), ['needs a number of hours of 0 or more']);
    assert.equal(tried({ kind: 'work', step: 'triage', hours: 1 }).flow, flow, 'the same work changes nothing');
  },
);

await c.check('each try is said with what its part was, read from outside, and found in a build', () => {
  assert.deepEqual(tryText({ kind: 'work', step: 'triage', hours: 0.5 }, flow), {
    what: 'Triage the repair is 30 min of work',
    was: 'Was 1 h',
  });
  assert.deepEqual(tryText({ kind: 'wait', step: 'parts', hours: 24 }, flow), {
    what: 'Wait for parts waits 1 day after its work',
    was: 'Was 2 days',
  });
  // the wait is what the visits wait on average after their work, so Triage's 4 h, 1 of them work, wait 2.7 h and not 3
  assert.deepEqual(tryText({ kind: 'wait', step: 'triage', hours: 1 }, flow), {
    what: 'Triage the repair waits 1 h after its work',
    was: 'Was 2 h 43 min',
  });
  const list: Try[] = [
    { kind: 'work', step: 'visit', hours: 3 },
    { kind: 'wait', step: 'triage', hours: 1 },
    { kind: 'limit', person: 'fixer', limit: { kind: 'people', count: 2 } },
  ];
  assert.deepEqual(readTries(JSON.parse(JSON.stringify(list))), list);
  assert.equal(readTries([{ kind: 'work', step: 'visit' }]), null, 'a work with no hours');
  assert.equal(
    readTries([{ kind: 'limit', person: 'fixer', limit: { kind: 'people' } }]),
    null,
    'people with no count',
  );
  const built = applyTries(flow, list).flow;
  assert.deepEqual(triesMade(flow, list, built), { made: list, missed: [] });
  assert.deepEqual(triesMade(flow, list, flow), { made: [], missed: list });
  // a build that gave the visit its shorter time but not its work missed the try
  const visit = step(built, 'visit');
  const { work: _work, ...noWork } = visit;
  const half = { ...built, steps: built.steps.map(s => (s === visit ? noWork : s)) };
  assert.deepEqual(triesMade(flow, list, half).missed, [list[0]]);
});

await c.check('the forms offer the steps that have some of each part, with how long it is now', () => {
  assert.deepEqual(
    partSteps(flow, 'work').map(p => [p.value, p.label, p.hours]),
    [
      ['triage', 'Triage the repair, now 1 h of work', 1],
      ['visit', 'Visit and fix, now 6 h of work', 6],
    ],
  );
  assert.deepEqual(
    partSteps(flow, 'wait').map(p => [p.value, p.label, p.hours]),
    [
      ['triage', 'Triage the repair, now waits 2 h 43 min', 2.71875],
      ['parts', 'Wait for parts, now waits 2 days', 48],
    ],
  );
});

await c.check(
  'adding a person is a limit: said, made, refused past what a role can be, and offered as one more',
  () => {
    const more: Try = { kind: 'limit', person: 'fixer', limit: { kind: 'people', count: 2 } };
    const fixer = tried(more).flow.people.find(p => p.id === 'fixer');
    assert.deepEqual(fixer?.people, { count: 2, ...control });
    assert.deepEqual(tryText(more, flow), {
      what: 'Fixer has 2 people',
      was: 'Was 1 person',
      note: tryText(more, flow).note,
    });
    const manager = tried({ kind: 'limit', person: 'manager', limit: { kind: 'people', count: 3 } }).flow;
    const m = manager.people.find(p => p.id === 'manager');
    assert.deepEqual([m?.people?.count, m?.handles], [3, undefined], 'it replaces the limit they had');
    assert.deepEqual(
      tried({ kind: 'limit', person: 'fixer', limit: { kind: 'people', count: 0 } }).ignored.map(i => i.why),
      ['needs a whole number of people from 1 to 1000'],
    );
    assert.ok(LIMIT_KINDS.some(k => k.value === 'people'));
    const boxes = limitBoxes(flow, 'fixer');
    assert.deepEqual([boxes.kind, boxes.count], ['people', '2'], 'the form starts on one person more');
    assert.deepEqual(limitFrom(boxes), { kind: 'people', count: 2 });
    assert.equal(limitFrom({ ...boxes, count: '1.5' }), undefined);
  },
);

await c.check('a Fixer over 85% busy is under it with one person more, and repairs take less time', () => {
  const busy = repairs(4);
  const fixerOf = (f: Flow) => {
    const done = doneAll(f) ?? assert.fail('no runs');
    const row = busyOf(done)?.rows.find(r => r.person === 'fixer') ?? assert.fail('no Fixer');
    return { busy: row.busy.middle, hours: done.over.finished.typical?.middle ?? assert.fail('no time') };
  };
  const one = fixerOf(busy);
  const two = fixerOf(tried({ kind: 'limit', person: 'fixer', limit: { kind: 'people', count: 2 } }, busy).flow);
  assert.ok(one.busy > BUSY, `one Fixer is busy ${one.busy}`);
  // one Fixer can't be busier than all the time, so two share more than one could do: a visit's time varies, which takes its
  // mean above the time the cards give, and two are busy about half as long as one
  assert.ok(two.busy < BUSY && two.busy < one.busy * 0.7, `two are busy ${two.busy}`);
  assert.ok(two.hours < one.hours, `${two.hours} < ${one.hours}`);
});

const edits = (controls: Record<string, unknown> = {}): Edits => {
  const set = withTweaks(flow, controls);
  return { written: flow, base: set.flow, controls, ignored: set.ignored };
};
const row = (e: Edits, key: string) =>
  assumedOf(e.base, { written: flow }).rows.find(r => r.key === key) ?? assert.fail(key);

await c.check('a step’s work has a box that sets it, says what it was, and puts it back', () => {
  assert.deepEqual(row(edits(), 'work:triage').edit, {
    kind: 'work',
    step: 'triage',
    name: 'Triage the repair',
    hours: 1,
  });
  assert.deepEqual(
    row(edits(), 'work:visit').edit,
    { kind: 'work', step: 'visit', name: 'Visit and fix', hours: undefined },
    'all of the step is no figure to type over: its box is empty',
  );
  assert.strictEqual(row(edits(), 'work:visit').value, 'all of it');
  assert.deepEqual(workUpdate('triage', 30, 'hours'), { 'flow.steps.triage.work': 30 });
  assert.deepEqual(workUpdate('parts', 1, 'days'), { 'flow.steps.parts.work': 24 });
  const set = edits(workUpdate('visit', 2, 'hours'));
  assert.deepEqual(set.ignored, []);
  assert.deepEqual([step(set.base, 'visit').work, step(set.base, 'visit').takes], [2, 6]);
  const changed = row(set, 'work:visit');
  assert.deepEqual(
    [changed.value, changed.guess, changed.where, changed.was],
    [
      '2 hours of work',
      false,
      'You set this',
      'Was all of it. No card says how much of it is work, so someone is busy for all of its 6 hours',
    ],
  );
  const edit = row(edits(), 'work:visit').edit ?? assert.fail('no edit');
  const back = putBackUpdate(set, edit);
  assert.deepStrictEqual(back, { 'flow.steps.visit.work': null }, 'a work no card gave is taken away');
  assert.deepEqual(withTweaks(flow, { ...set.controls, ...back }).flow, flow, 'and the flow is as it was written');
  assert.equal(
    refusal(edits(), workUpdate('triage', 5, 'hours')),
    'is more than the 4 hours the step takes: work is part of its time',
  );
});

await c.check('a role’s people have a box that sets how many, refused beside another limit, and taken away', () => {
  assert.deepEqual(row(edits(), 'limit:fixer').edit, { kind: 'people', person: 'fixer', name: 'Fixer', count: 1 });
  assert.deepEqual(peopleUpdate('fixer', 3), { 'flow.people.fixer.people.count': 3 });
  const set = edits(peopleUpdate('desk', 3));
  const desk = set.base.people.find(p => p.id === 'desk');
  assert.deepEqual(desk?.people, { count: 3, cards: ['desk-size'], source: 'control' });
  const changed = row(set, 'limit:desk');
  assert.deepEqual([changed.value, changed.where], ['has 3 people', 'You set this']);
  assert.match(changed.was ?? '', /^Was 2 people\. /);
  const edit = row(edits(), 'limit:desk').edit ?? assert.fail('no edit');
  assert.deepEqual(withTweaks(flow, { ...set.controls, ...putBackUpdate(set, edit) }).flow, flow);
  assert.match(refusal(edits(), peopleUpdate('manager', 2)) ?? '', /handles/, 'Manager has a limit of another kind');
  assert.equal(
    refusal(edits(), peopleUpdate('fixer', 1.5)),
    'needs a whole number of people from 1 to 1000, how many the role has, or null to take it away',
  );
  const away = edits(awayUpdate('fixer', 'people'));
  assert.equal(away.base.people.find(p => p.id === 'fixer')?.people, undefined);
});

c.done();
