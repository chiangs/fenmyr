// The guess that a step of a role with people, with no work said, holds one of them for all of its time is tried at less by
// holding them for half of it (`hold`), the step's own time as it was, so the lower side is never slower than the guess it
// tries. Written as `work` it was done in working hours instead and could end the step later: a 2 day review of Legal gave a
// typical contract 1.3 to 7 weeks against the guess's 2.7 to 5.5 days. `hold` is the guess's alone: flow.json can't set it.
import assert from 'node:assert';
import type { Flow, Step } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { busyFor } from '../src/kit/process/engine/queues.ts';
import { workIn } from '../src/kit/process/engine/work.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

type Raw = Record<string, unknown>;
// contracts that Legal, with 2 people, reviews with no work said, each review taking `takes` hours, as many a week as keep
// Legal about 70% busy
const rawFlow = (takes: number, review: Raw = {}, perWeek = 3.5): Raw => ({
  v: 1,
  name: 'Contracts',
  volume: { perWeek, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
  people: [
    { id: 'owner', name: 'Owner' },
    { id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] } },
  ],
  fields: [],
  steps: [
    { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
    { id: 'review', name: 'Legal review', by: 'legal', takes, takesSaid: { cards: ['rev'] }, days: [], ...review },
  ],
  moves: [
    { id: 'm1', from: 'submit', to: 'review' },
    { id: 'm2', from: 'review', to: 'done' },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
const contracts = (takes: number, perWeek = 3.5): Flow => readFlow(rawFlow(takes, {}, perWeek));

const typical = (flow: Flow): number => must(must(doneAll(flow)).over.finished.typical).middle;
const lowerOf = (flow: Flow) => must(must(guessesOf(flow).find(t => t.key === 'work:review')).lower);

const c = checks();

await c.check('the lower side of the whole-step guess is never slower than the guess', () => {
  const loads: [number, number][] = [
    [48, 3.5],
    [4, 14],
  ];
  for (const [takes, perWeek] of loads) {
    const flow = contracts(takes, perWeek);
    const [guess, lower] = [typical(flow), typical(lowerOf(flow).flow)];
    assert.ok(
      lower <= guess,
      `a ${takes} hour review: ${lower} hours for a typical contract against the guess's ${guess}`,
    );
  }
});

await c.check('it holds Legal for half of the step, and the step and the rest of the flow are as they were', () => {
  const flow = contracts(48);
  const side = lowerOf(flow);
  assert.strictEqual(side.value, 24, 'tried at half of the 48 hours');
  const [was, now] = [flow.steps, side.flow.steps];
  const review = must(now.find(s => s.id === 'review'));
  assert.strictEqual(review.hold, 0.5);
  assert.strictEqual(review.work, undefined, 'work would be done in Legal’s hours, and could end the step later');
  assert.strictEqual(review.takes, 48, 'the step takes as long as it did');
  assert.deepStrictEqual(
    now.map(({ hold, ...s }) => s),
    was.map(({ hold, ...s }) => s),
    'nothing else of the steps changes',
  );
  assert.deepStrictEqual({ ...side.flow, steps: [] }, { ...flow, steps: [] }, 'nor the rest of the flow');
  assert.strictEqual(
    guessesOf(flow).find(t => t.key === 'work:review')?.higher,
    undefined,
    'all of its time can only be tried at less',
  );
});

await c.check(
  'hold is the share of its time a step with no work holds a person for, and work, when written, rules',
  () => {
    const review = must(contracts(48).steps.find(s => s.id === 'review'));
    assert.strictEqual(busyFor(review, 48), 48, 'left out, all of it');
    assert.strictEqual(busyFor({ ...review, hold: 0.5 }, 48), 24);
    assert.strictEqual(busyFor({ ...review, hold: 0.5, work: 6 }, 48), 6, 'a step with work is held for its work');
    const flow = contracts(48);
    const held = (step: Step) => workIn(flow, step, 48)?.hours;
    assert.strictEqual(held(review), 48);
    assert.strictEqual(held({ ...review, hold: 0.5 }), 24, 'the work the figures count is the hold too');
  },
);

await c.check('flow.json can’t set hold: it reads as a step with none', () => {
  const read = parseFlow(rawFlow(48, { hold: 0.5 }));
  assert.strictEqual(read.kind, 'ok');
  if (read.kind !== 'ok') return;
  const review = must(read.flow.steps.find(s => s.id === 'review'));
  assert.strictEqual('hold' in review, false);
});

c.done();
console.log('GUESS WHOLE HOLD OK');
