// How a case already in progress as a run begins starts, with no app. One placed partway through a step has what is left of
// that visit, its time and its work, and a role with people holds one of them only for that work: the work of a step is done
// first, so a case placed past it holds nobody. What is left is for that first visit only, so a case sent back to the step
// takes a time drawn for the visit, as any other case does.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Made, madeCases, type Place } from '../src/kit/process/engine/madeCases.ts';
import { simulate, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { visited } from '../src/kit/process/engine/timeRange.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

// Contracts reviewed by Legal, one person, for 2 weeks of which 8 hours are work, 3 a week and `count` in progress.
const review = (count: number): Flow =>
  readFlow({
    v: 1,
    name: 'Contracts',
    volume: {
      perWeek: 3,
      weeks: 26,
      one: 'contract',
      many: 'contracts',
      cards: ['v'],
      inProgress: { count, cards: ['i'] },
    },
    people: [
      { id: 'owner', name: 'Owner' },
      { id: 'legal', name: 'Legal', people: { count: 1, cards: ['c'] } },
    ],
    fields: [],
    steps: [
      { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['s'] }, days: [] },
      {
        id: 'review',
        name: 'Legal review',
        by: 'legal',
        takes: 336,
        takesSaid: { cards: ['r'] },
        work: 8,
        workSaid: { cards: ['w'] },
        days: [],
      },
    ],
    moves: [
      { id: 'm0', from: 'submit', to: 'review' },
      { id: 'm1', from: 'review', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

// the hour Legal begins the case that comes in at hour 1, after one placed in the review with `work` hours of work left
function begunAfter(work: number): number | undefined {
  const flow = review(1);
  const [placed, comes] = madeCases(flow, 0).filter(m => m.going || m.kase.id === 'made-1');
  if (!placed || !comes) return assert.fail('no cases');
  const made: Made[] = [
    { ...placed, from: 'review', left: { step: 'review', takes: 100, work } },
    { ...comes, at: 1 },
  ];
  return simulateCases(flow, made, 26, undefined, 0)
    .queues.find(q => q.person === 'legal')
    ?.begunAt.at(-1);
}

await c.check(
  'a case placed past the work of its step holds nobody, and one placed in it holds a person for what is left',
  () => {
    assert.equal(begunAfter(0), 1, 'with no work left, Legal begins the next contract as it comes in');
    assert.equal(begunAfter(4), 4, 'with 4 hours left, Legal is free 4 working hours into the run');
  },
);

await c.check(
  '10 contracts placed in a review of 2 weeks with 8 hours of work keep Legal from the first that comes in for under 2 days',
  () => {
    let wait = 0;
    for (let run = 0; run < 100; run++) wait += simulate(review(10), run).cases[0]?.waited.legal ?? 0;
    // before, each placed case held Legal for all 8 hours, about 2 working weeks between them: 272.4 hours. Work in
    // proportion to the time left gives 146.1 and the work done first 20.9
    assert.ok(wait / 100 < 48, `the first contract that comes in waits ${wait / 100} hours for Legal on average`);
  },
);

await c.check('a placed case’s time left is for its first visit to the step only', () => {
  // A is a system, who works every hour, so that a visit takes the time drawn for it on the clock and not, as a person's
  // short step does, in their hours
  const flow = readFlow({
    v: 1,
    name: 'Fixes',
    volume: { perWeek: 3, weeks: 26, one: 'fix', many: 'fixes', cards: ['v'], inProgress: { count: 10, cards: ['i'] } },
    people: [{ id: 'a', name: 'A', system: true }],
    fields: [],
    steps: [{ id: 'fix', name: 'Fix', by: 'a', takes: 8, takesSaid: { cards: ['t'] }, days: [] }],
    moves: [
      { id: 'again', from: 'fix', to: 'fix', choice: 'Again', share: { of: 0.5, cards: ['s'] } },
      { id: 'ok', from: 'fix', to: 'done', choice: 'Done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
  const step = flow.steps[0] ?? assert.fail('no step');
  const places: Place[] = [{ step: 'fix', where: 'in', weight: 1 }];
  let round = 0;
  for (let run = 0; run < 20; run++) {
    const made = madeCases(flow, run, places);
    made.forEach((m, i) => {
      if (!m.going) return;
      const events = simulateCases(flow, made, undefined, i).events ?? [];
      const starts = events.filter(e => e.kind === 'start').map(e => e.at);
      const ends = events.filter(e => e.kind === 'finish').map(e => e.at);
      if (starts.length >= 2) {
        round++;
        const drawn = visited(step, m.kase, 2, m.luck).takes;
        assert.ok(
          Math.abs((ends[1] ?? 0) - (starts[1] ?? 0) - drawn) < 1e-6,
          'the second visit takes a time drawn for it',
        );
      }
      assert.equal((ends[0] ?? 0) - (starts[0] ?? 0), m.left?.takes, 'the first visit takes what was left');
    });
  }
  assert.ok(round >= 50, `enough go round again to tell: ${round}`);
});

c.done();
