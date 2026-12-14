// Whether any case can finish, with no app: the first step reaches an end by the moves alone, whatever their conditions.
// Every example flow can, though clearance has a step with no way on; a flow with steps and no ends, one whose end nothing
// leads to and one whose first step is cut off from its end can't; a flow with no steps has nothing to finish.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { canFinish } from '../src/kit/process/engine/reach.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const fixtures = ['clearance', 'expense', 'leave', 'onboarding', 'pilots'];
const fixture = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const edited = (flow: Flow, change: (f: Flow) => void): Flow => {
  const f = structuredClone(flow);
  change(f);
  return f;
};
const c = checks();

await c.check('every example flow can finish', () => {
  for (const name of fixtures) assert.strictEqual(canFinish(fixture(name)), true, name);
});

await c.check('a step with no way on is fine while another branch reaches an end', () => {
  const clearance = fixture('clearance');
  const sources = new Set(clearance.moves.map(m => m.from));
  assert(
    clearance.steps.some(s => !sources.has(s.id)),
    'clearance has a step with no way on',
  );
  assert.strictEqual(canFinish(clearance), true);
});

await c.check('a flow with steps and no ends can’t', () => {
  for (const name of fixtures) assert.strictEqual(canFinish(edited(fixture(name), f => (f.ends = []))), false, name);
});

await c.check('a flow whose end nothing leads to can’t', () => {
  const expense = fixture('expense');
  const ends = new Set(expense.ends.map(e => e.id));
  const cut = edited(expense, f => {
    f.moves = f.moves.filter(m => !m.to.some(t => ends.has(t)));
  });
  assert(cut.ends.length > 0 && cut.moves.length > 0, 'it still has ends and moves');
  assert.strictEqual(canFinish(cut), false);
});

await c.check('only the first step counts: an end reached from another step alone is no finish', () => {
  const expense = fixture('expense');
  const first = expense.steps[0]?.id;
  const cut = edited(expense, f => {
    f.moves = f.moves.filter(m => m.from !== first);
  });
  assert.strictEqual(canFinish(cut), false);
});

await c.check('a flow with no steps has nothing to finish, with ends or without', () => {
  const none = edited(fixture('expense'), f => {
    f.steps = [];
    f.moves = [];
  });
  assert.strictEqual(canFinish(none), true, 'with its ends');
  assert.strictEqual(canFinish(edited(none, f => (f.ends = []))), true, 'and with none');
});

c.done();
console.log('FLOW CAN FINISH OK');
