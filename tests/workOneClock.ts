// A step's work counts on one clock, its role's working hours, whether a card says how much it is or the step is all work
// (#1151). A step of a role with people that says no work is all work, a guess, and its work is the hours its role works in
// the step's time, as if those hours were said: so more work never makes a typical case faster, "all of it" is exactly those
// hours said, and doing the work faster or waiting less never makes it slower. On the contracts flow, where Legal's 2 or 3
// people review each contract for 2 days, and on the repairs fixture, where 1 or 2 of the Fixer visit for 6 hours. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { clockOf, workingIn } from '../src/kit/process/engine/clock.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { partsOf } from '../src/kit/process/engine/workTry.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf, timesFor } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';

const c = checks();
type Raw = Record<string, unknown>;
// the engine keeps hours to the millionth, so two runs that are the same can differ by that in their middles
const SAME = 1e-3;
const said = { cards: ['w'] };

const repairsRaw = (fixers: number, visit: Raw = {}): Raw => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  raw.people.find((p: { id: string }) => p.id === 'fixer').people.count = fixers;
  Object.assign(
    raw.steps.find((s: { id: string }) => s.id === 'visit'),
    visit,
  );
  return raw;
};
// each flow, the step that says no work, and the hours of work to try under all of it
const flows: { name: string; raw: (step: Raw) => Raw; step: string; hours: number[] }[] = [
  { name: 'contracts, 2 people', raw: s => contractsRaw(2, s), step: 'review', hours: [8, 15] },
  { name: 'contracts, 3 people', raw: s => contractsRaw(3, s), step: 'review', hours: [8, 15] },
  { name: 'repairs, 1 fixer', raw: s => repairsRaw(1, s), step: 'visit', hours: [3, 5] },
  { name: 'repairs, 2 fixers', raw: s => repairsRaw(2, s), step: 'visit', hours: [3, 5] },
];
const typical = (flow: Flow): number => {
  const done = doneAll(flow) ?? assert.fail('no runs');
  return timesFor(done, defaultEnd(done)).typical?.middle ?? assert.fail('no typical case');
};
const stepOf = (flow: Flow, id: string) => flow.steps.find(s => s.id === id) ?? assert.fail(id);
// the hours the step's role works in its time, as the question's All of it says them (views/workAsk.ts)
const working = (flow: Flow, id: string): number => {
  const step = stepOf(flow, id);
  return workingIn(clockOf(flow, step.by), step.takes);
};

await c.check('more work never makes a typical case faster, up to all of it', () => {
  for (const f of flows) {
    const all = typical(readFlow(f.raw({ allWork: true, workSaid: said })));
    const times = [...f.hours.map(h => typical(readFlow(f.raw({ work: h, workSaid: said })))), all];
    for (let i = 1; i < times.length; i++)
      assert.ok(
        (times[i] ?? 0) >= (times[i - 1] ?? 0) - SAME,
        `${f.name}: ${[...f.hours, 'all'].join(', ')} take ${times.join(', ')}`,
      );
  }
});

await c.check('all of it is the hours its role works in its time, said: the same runs', () => {
  for (const f of flows) {
    const all = readFlow(f.raw({ allWork: true, workSaid: said }));
    const hours = readFlow(f.raw({ work: working(all, f.step), workSaid: said }));
    // what every figure is read from, which is small enough to say how it differs when it does
    assert.deepStrictEqual(doneAll(all)?.over, doneAll(hours)?.over, f.name);
  }
});

await c.check('doing the work faster or waiting less never makes a typical case slower', () => {
  for (const f of flows) {
    const flow = readFlow(f.raw({}));
    const parts = partsOf(flow, stepOf(flow, f.step)) ?? assert.fail(`${f.name}: no parts`);
    const before = typical(flow);
    for (const kind of ['work', 'wait'] as const) {
      if (parts[kind] <= 0) continue;
      const tried = applyTries(flow, [{ kind, step: f.step, hours: parts[kind] / 2 }]);
      assert.deepStrictEqual(tried.ignored, [], `${f.name}: the ${kind} try is made`);
      const after = typical(tried.flow);
      assert.ok(after <= before + SAME, `${f.name}: ${kind} halved takes ${after} against ${before}`);
    }
  }
});

await c.check('the work card counts only the hours someone works: the guess reads as those hours said', () => {
  for (const f of flows.slice(0, 2)) {
    const card = (raw: Raw) => {
      const done = doneAll(readFlow(raw)) ?? assert.fail('no runs');
      return figuresOf(done, defaultEnd(done))?.cards.find(x => x.id === 'working')?.range;
    };
    const guess = readFlow(f.raw({}));
    assert.strictEqual(card(f.raw({})), card(f.raw({ work: working(guess, f.step), workSaid: said })), f.name);
  }
});

c.done();
