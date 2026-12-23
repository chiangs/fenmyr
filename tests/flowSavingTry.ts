// What would save a case the most carries the very change each saving was worked out with, with no app: a path that sent the
// case back has the `off` try, a step that waited for steps it may not need the `sooner` try, and a slow step none. Trying
// it takes the saving shown off the case's total, and trying the next one in the list that is then drawn takes that one off
// in turn. On the onboarding flow's stale-docs case (15.2 days, then 14.2, 10.2 and so on) and the expense flow's slow step.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { holdups } from '../src/kit/process/engine/time.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const fixture = (name: string): Flow =>
  readFlow(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const onboarding = fixture('onboarding');
const expense = fixture('expense');
const caseOf = (flow: Flow, id: string): Case => {
  const k = flow.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return k;
};
// the onboarding flow with the order for the hardware started with the request, which leaves the stale-docs case its
// send-backs and steps that wait for others to save time as well
const hardwareSooner = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
const days = (hours: number) => Math.round((hours / 24) * 10) / 10;
const savedDays = (text: string) => Number(/^−([\d.]+) /.exec(text)?.[1]);

// the case run on `flow`, as the Time view draws it, and what it says would save the most
const shown = (flow: Flow, id: string) => caseTime(flow, caseOf(flow, id), runCase(flow, caseOf(flow, id)));

const c = checks();

await c.check('each saving carries the try it was worked out with, and a slow step carries none', () => {
  // the steps of people with no limit are done in their hours, so a send-back saves 20 hours until the order starts sooner,
  // and then 4 days
  assert.deepEqual(
    shown(onboarding, 'stale').savings.map(s => [s.fix?.label, s.fix?.name]),
    [
      ['Start it sooner', 'Start it sooner: Order hardware'],
      ['Turn this path off', 'Turn this path off: Create account to Answer missing details'],
      ['Start it sooner', 'Start it sooner: Send training list'],
      ['Turn this path off', 'Turn this path off: Training on portal A to Find the right training link'],
      ['Start it sooner', 'Start it sooner: Create account for portal B'],
    ],
    'its button says which step or path',
  );
  const { savings } = shown(hardwareSooner, 'stale');
  assert.deepEqual(
    savings.map(s => s.fix?.try),
    [
      { kind: 'off', move: 'account-details' },
      { kind: 'off', move: 'portal-a-link' },
      { kind: 'sooner', step: 'list', after: 'request' },
      { kind: 'sooner', step: 'account-b', after: 'request' },
      { kind: 'sooner', step: 'portal-b', after: 'request' },
    ],
  );
  assert.deepEqual(
    savings.slice(0, 3).map(s => [s.fix?.label, s.fix?.name]),
    [
      ['Turn this path off', 'Turn this path off: Create account to Answer missing details'],
      ['Turn this path off', 'Turn this path off: Training on portal A to Find the right training link'],
      ['Start it sooner', 'Start it sooner: Send training list'],
    ],
    'its button says which path or step',
  );
  const away = shown(expense, 'away');
  assert.ok(away.savings.length > 0 && away.savings.every(s => s.fix === undefined), 'a slow step has no button');
});

await c.check('trying a saving’s change gives the total less the saving shown', () => {
  for (const [from, rows] of [
    [onboarding, 5],
    [hardwareSooner, 5],
  ] as const) {
    const k = caseOf(from, 'stale');
    const base = runCase(from, k).hours;
    const found = holdups(from, k);
    const { savings } = shown(from, 'stale');
    assert.equal(savings.length, rows);
    for (const [i, s] of savings.entries()) {
      const t = s.fix?.try;
      assert.ok(t, `row ${i} has a try`);
      const flow = applyTries(from, [t]);
      assert.deepEqual(flow.ignored, [], `${JSON.stringify(t)} is accepted`);
      const hours = runCase(flow.flow, caseOf(flow.flow, 'stale')).hours;
      assert.ok(Math.abs(base - hours - (found[i]?.saves ?? Number.NaN)) < 1e-6, `row ${i}: exactly the hours it says`);
      assert.equal(days(base - hours), savedDays(s.saves), `row ${i}: the days it says, ${s.saves}`);
    }
  }
  assert.deepEqual(
    shown(onboarding, 'stale').savings.map(s => s.saves),
    ['−1 day', '−0.8 days', '−0.8 days', '−0.8 days', '−0.8 days'],
  );
  assert.deepEqual(
    shown(hardwareSooner, 'stale').savings.map(s => s.saves),
    ['−4 days', '−4 days', '−3.8 days', '−3 days', '−3 days'],
  );
});

await c.check('trying the top saving again and again takes each one off the total in turn', () => {
  let flow = onboarding;
  const totals = [days(runCase(flow, caseOf(flow, 'stale')).hours)];
  for (let round = 0; round < 3; round++) {
    const top = shown(flow, 'stale').savings[0];
    assert.ok(top?.fix, `round ${round} has a saving to try`);
    const next = applyTries(flow, [top.fix.try]);
    assert.deepEqual(next.ignored, []);
    flow = next.flow;
    const now = days(runCase(flow, caseOf(flow, 'stale')).hours);
    assert.ok(
      Math.abs((totals.at(-1) ?? 0) - savedDays(top.saves) - now) <= 0.1,
      `${top.saves} off ${totals.at(-1)} is ${now}`,
    );
    totals.push(now);
  }
  assert.deepEqual(totals, [15.2, 14.2, 10.2, 8.2], 'the top saving each time: 15.2, then 14.2, 10.2 and 8.2 days');
});

await c.check('a change tried on the flow with another already tried is drawn from that flow', () => {
  // hardware sooner first: the list is then about the flow that makes, and its first row is Details missing
  const first = hardwareSooner;
  assert.equal(days(runCase(first, caseOf(first, 'stale')).hours), 14.2);
  const top = shown(first, 'stale').savings[0];
  assert.deepEqual(top?.fix?.try, { kind: 'off', move: 'account-details' });
  assert.equal(top?.saves, '−4 days');
  const both = applyTries(first, top?.fix ? [top.fix.try] : []).flow;
  assert.equal(days(runCase(both, caseOf(both, 'stale')).hours), 10.2, '14.2 then 10.2 days');
});

c.done();
console.log('FLOW SAVING TRY OK');
