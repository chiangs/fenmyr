// What would save a case the most carries the very change each saving was worked out with, with no app: a path that sent the
// case back has the `off` try, a step that waited for steps it may not need the `sooner` try, and a slow step none. Trying
// it takes the saving shown off the case's total, and trying the next one in the list that is then drawn takes that one off
// in turn. On the onboarding flow's stale-docs case (14.3 days, then 7.8, 4.8 and so on) and the expense flow's slow step.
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
const days = (hours: number) => Math.round((hours / 24) * 10) / 10;
const savedDays = (text: string) => Number(/^−([\d.]+) /.exec(text)?.[1]);

// the case run on `flow`, as the Time view draws it, and what it says would save the most
const shown = (flow: Flow, id: string) => caseTime(flow, caseOf(flow, id), runCase(flow, caseOf(flow, id)));

const c = checks();

await c.check('each saving carries the try it was worked out with, and a slow step carries none', () => {
  const { savings } = shown(onboarding, 'stale');
  assert.deepEqual(
    savings.map(s => s.fix?.try),
    [
      { kind: 'off', move: 'account-details' },
      { kind: 'sooner', step: 'hardware', after: 'request' },
      { kind: 'off', move: 'portal-a-link' },
      { kind: 'sooner', step: 'account-b', after: 'request' },
      { kind: 'sooner', step: 'list', after: 'request' },
    ],
  );
  assert.deepEqual(
    savings.slice(0, 3).map(s => [s.fix?.label, s.fix?.name]),
    [
      ['Turn this path off', 'Turn off the path from Create account to Answer missing details'],
      ['Start it sooner', 'Start Order hardware sooner'],
      ['Turn this path off', 'Turn off the path from Training on portal A to Find the right training link'],
    ],
    'its button says which path or step',
  );
  const away = shown(expense, 'away');
  assert.ok(away.savings.length > 0 && away.savings.every(s => s.fix === undefined), 'a slow step has no button');
});

await c.check('trying a saving’s change gives the total less the saving shown', () => {
  const k = caseOf(onboarding, 'stale');
  const base = runCase(onboarding, k).hours;
  const found = holdups(onboarding, k);
  const { savings } = shown(onboarding, 'stale');
  assert.equal(savings.length, 5);
  for (const [i, s] of savings.entries()) {
    const t = s.fix?.try;
    assert.ok(t, `row ${i} has a try`);
    const flow = applyTries(onboarding, [t]);
    assert.deepEqual(flow.ignored, [], `${JSON.stringify(t)} is accepted`);
    const hours = runCase(flow.flow, caseOf(flow.flow, 'stale')).hours;
    assert.ok(Math.abs(base - hours - (found[i]?.saves ?? Number.NaN)) < 1e-6, `row ${i}: exactly the hours it says`);
    assert.equal(days(base - hours), savedDays(s.saves), `row ${i}: the days it says, ${s.saves}`);
  }
  assert.deepEqual(
    savings.slice(0, 3).map(s => s.saves),
    ['−6.5 days', '−5.3 days', '−3.7 days'],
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
  assert.deepEqual(totals, [14.3, 7.8, 4.8, 3.5], 'the top saving each time: 14.3, then 7.8, 4.8 and 3.5 days');
});

await c.check('a change tried on the flow with another already tried is drawn from that flow', () => {
  // hardware sooner first: the list is then about the flow that makes, and its first row is Details missing
  const first = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
  assert.equal(days(runCase(first, caseOf(first, 'stale')).hours), 9);
  const top = shown(first, 'stale').savings[0];
  assert.deepEqual(top?.fix?.try, { kind: 'off', move: 'account-details' });
  assert.equal(top?.saves, '−4.2 days');
  const both = applyTries(first, top?.fix ? [top.fix.try] : []).flow;
  assert.equal(days(runCase(both, caseOf(both, 'stale')).hours), 4.8, '9.0 then 4.8 days');
});

c.done();
console.log('FLOW SAVING TRY OK');
