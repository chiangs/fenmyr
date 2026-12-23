// Two changes to what a person can try on a process, with no app. Starting a step sooner: applyTries makes the step start as
// soon as an earlier one is done, alongside what already follows it, and lists with why a step that can't be started so;
// tryText says it. Turning a path off: a case that chose it goes on with its next choice there, and one left with none stops
// short unless a move with no choice applies. The client onboarding flow is the example, and tiny flows the odd ones.
import assert from 'node:assert';
import fs from 'node:fs';
import { diffFlows } from '../src/kit/process/engine/diff.ts';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { first, move, step, tiny } from './support/tinyFlow.ts';

const onboarding = readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/onboarding.flow.json', 'utf8')));
const asGiven = structuredClone(onboarding);
const sooner = (stepId: string, after: string): Try => ({ kind: 'sooner', step: stepId, after });
const part = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
const made = (flow: Flow, ...tries: Try[]): Flow => {
  const got = applyTries(flow, tries);
  assert.deepEqual(got.ignored, []);
  return got.flow;
};
const why = (flow: Flow, t: Try) => applyTries(flow, [t]).ignored.map(i => i.why);
const choices = (flow: Flow, id: string) => part(flow.cases, id).choices;
const startsOf = (flow: Flow, k: Case, id: string) =>
  runCase(flow, k).events.flatMap(e => (e.kind === 'start' && e.step === id ? [e.at] : []));

const c = checks();

await c.check(
  'a step started sooner starts with the move that led to the one before it, and what led to it goes on',
  () => {
    const flow = made(onboarding, sooner('hardware', 'request'));
    assert.deepEqual(part(flow.moves, 'request-account').to, ['account', 'hardware']);
    assert.deepEqual(
      part(flow.moves, 'portal-b-hardware').to,
      ['access'],
      'training on portal B no longer waits for it',
    );
    assert.deepEqual(part(flow.moves, 'hardware-access').to, ['access'], 'its own way on is as it was');
    assert.deepEqual(
      diffFlows(onboarding, flow).map(d => `${d.part}.${d.id}`),
      ['moves.request-account', 'moves.portal-b-hardware'],
      'and nothing else is changed',
    );
    assert.ok(part(flow.steps, 'access').join, 'access waits for it, as it did for the training');
    assert.deepEqual(onboarding, asGiven, 'the flow it was given is as it was');
  },
);

await c.check('what the step leads to waits for it, a step and not an end', () => {
  const flow = made(onboarding, sooner('account-b', 'request'));
  assert.equal(part(onboarding.steps, 'portal-b').join, false);
  assert.equal(part(flow.steps, 'portal-b').join, true);
  assert.deepEqual(part(flow.moves, 'portal-a-account-b').to, ['portal-b']);
  const ends = tiny({
    steps: [step('a', 1), step('b', 1), step('x', 1), step('y', 1), step('z', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [move('a', 'b'), move('b', 'x'), move('x', ['y', 'z', 'end']), move('y', 'end'), move('z', 'end')],
  });
  const got = made(ends, sooner('x', 'a'));
  assert.deepEqual(
    got.steps.filter(s => s.join).map(s => s.id),
    ['y', 'z'],
    'each step it leads to, and no end',
  );
  assert.deepEqual(part(got.moves, 'a-b').to, ['b', 'x']);
  assert.deepEqual(part(got.moves, 'b-x').to, ['y', 'z', 'end'], 'what led to it goes where it goes');
});

await c.check('the case starts the step when the earlier one is done and carries on beside it', () => {
  const flow = made(onboarding, sooner('hardware', 'request'));
  const k = part(flow.cases, 'stale');
  assert.deepEqual(startsOf(onboarding, part(onboarding.cases, 'stale'), 'hardware'), [264]);
  assert.deepEqual(startsOf(flow, k, 'hardware'), [4], 'with the request, which takes 4 hours');
  assert.equal(runCase(flow, k).end, 'ready');
  assert.deepEqual(runCase(flow, k).broken, []);
  assert.equal(runCase(flow, k).hours / 24 < runCase(onboarding, part(onboarding.cases, 'stale')).hours / 24, true);
});

await c.check('a step that can’t be started sooner is listed with why', () => {
  const refused: [Try, string][] = [
    [sooner('nowhere', 'request'), 'names no step nowhere'],
    [sooner('hardware', 'nowhere'), 'names no step nowhere'],
    [sooner('request', 'hardware'), 'is where every case starts'],
    [sooner('hardware', 'hardware'), 'can’t start after itself'],
    // the account comes before training on portal A, and the link goes round with it
    [sooner('account', 'portal-a'), 'does not come after Training on portal A'],
    [sooner('link', 'portal-a'), 'does not come after Training on portal A'],
    [sooner('account', 'request'), 'decides where the case goes next'],
    [sooner('list', 'account'), 'changes nothing'],
  ];
  for (const [t, because] of refused) assert.deepEqual(why(onboarding, t), [because], JSON.stringify(t));
  assert.deepEqual(onboarding, asGiven);
});

await c.check(
  'a step with a choice or a condition on its one move decides where the case goes, and one with none has no way on',
  () => {
    const flow = tiny({
      steps: [step('a', 1), step('m', 1), step('chooses', 1), step('asks', 1), step('none', 1), step('b', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [
        move('a', 'm'),
        move('m', ['chooses', 'asks', 'none']),
        move('chooses', 'b', { choice: 'Yes' }),
        move('asks', 'b', { if: { field: 'amount', op: '>', value: 5 } }),
        move('b', 'end'),
      ],
    });
    assert.deepEqual(why(flow, sooner('chooses', 'a')), ['decides where the case goes next']);
    assert.deepEqual(why(flow, sooner('asks', 'a')), ['decides where the case goes next']);
    assert.deepEqual(why(flow, sooner('none', 'a')), ['has no way on']);
  },
);

await c.check('a step the earlier one can only reach by going back to it does not come after it', () => {
  const flow = tiny({
    steps: [step('x', 1), step('y', 1), step('z', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [move('x', 'y'), move('y', 'x', { choice: 'Again' }), move('y', 'z', { choice: 'On' }), move('z', 'end')],
  });
  assert.deepEqual(why(flow, sooner('z', 'x')), ['does not come after x']);
});

await c.check('starting a step sooner is said in words, with the steps it started after', () => {
  const said = (t: Try) => tryText(t, onboarding);
  assert.deepEqual(said(sooner('hardware', 'request')), {
    what: 'Start Order hardware right after Request onboarding',
    was: 'Started after Training on portal B',
  });
  assert.equal(said(sooner('account', 'request')).was, 'Started after Request onboarding and Answer missing details');
  assert.deepEqual(said(sooner('nowhere', 'request')), {
    what: 'Start nowhere right after Request onboarding',
    was: '',
  });
});

await c.check('turning a path off sends a case that chose it on with its next choice there', () => {
  const flow = made(onboarding, { kind: 'off', move: 'account-details' });
  assert.deepEqual(choices(flow, 'stale').account, ['Created'], 'the first visit is now its second choice');
  assert.deepEqual(
    choices(flow, 'stale')['portal-a'],
    ['Link is stale', 'Passed'],
    'what it chose elsewhere is as it was',
  );
  assert.deepEqual(choices(flow, 'documented'), choices(onboarding, 'documented'));
  const k = part(flow.cases, 'stale');
  assert.equal(runCase(flow, k).end, 'ready');
  assert.deepEqual(runCase(flow, k).path.slice(0, 4), ['request', 'account', 'list', 'portal-a']);
  const link = made(onboarding, { kind: 'off', move: 'portal-a-link' });
  assert.deepEqual(choices(link, 'stale')['portal-a'], ['Passed']);
  assert.deepEqual(onboarding, asGiven);
});

await c.check(
  'a choice taken out at every visit goes from every case, and one left with none has no choice there',
  () => {
    const flow = tiny({
      steps: [step('a', 1), step('b', 1), step('c', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [move('a', 'b', { choice: 'Back' }), move('a', 'c', { choice: 'On' }), move('b', 'a'), move('c', 'end')],
      cases: [
        { id: 'twice', name: 'Twice', choices: { a: ['Back', 'On', 'Back', 'On'] } },
        { id: 'only', name: 'Only', choices: { a: ['Back'] } },
        { id: 'other', name: 'Other', choices: { a: ['On'] } },
      ],
    });
    const off = made(flow, { kind: 'off', move: 'a-bBack' });
    assert.deepEqual(choices(off, 'twice').a, ['On', 'On']);
    assert.deepEqual(choices(off, 'only'), {}, 'with none left, the case has no choice at a');
    assert.deepEqual(choices(off, 'other'), choices(flow, 'other'));
    assert.equal(runCase(off, part(off.cases, 'twice')).end, 'end');
    const stuck = runCase(off, part(off.cases, 'only'));
    assert.equal(stuck.end, undefined, 'it stops short, as a case with no way on does');
    assert.deepEqual(stuck.path, ['a']);
  },
);

await c.check('a case left with no choice goes on by a move with none', () => {
  const flow = tiny({
    steps: [step('a', 1), step('b', 1), step('c', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [move('a', 'b', { choice: 'Back' }), move('a', 'c'), move('b', 'end'), move('c', 'end')],
    cases: [{ id: 'k', name: 'K', choices: { a: ['Back'] } }],
  });
  assert.deepEqual(runCase(flow, first(flow)).path, ['a', 'b']);
  const off = made(flow, { kind: 'off', move: 'a-bBack' });
  assert.deepEqual(choices(off, 'k'), {});
  assert.deepEqual(runCase(off, first(off)).path, ['a', 'c']);
});

await c.check(
  'a choice another path from the step is for stays with the cases, and a path with none changes no case',
  () => {
    const flow = tiny({
      steps: [step('a', 1), step('b', 1), step('big', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [
        move('a', 'b', { choice: 'Go', if: { field: 'amount', op: '<', value: 100 } }),
        move('a', 'big', { choice: 'Go' }),
        move('a', 'end'),
        move('b', 'end'),
        move('big', 'end'),
      ],
      cases: [{ id: 'k', name: 'K', choices: { a: ['Go'] } }],
    });
    const same = made(flow, { kind: 'off', move: 'a-bGo' });
    assert.deepEqual(choices(same, 'k'), { a: ['Go'] }, 'the other path for Go still takes it');
    const plain = made(flow, { kind: 'off', move: 'a-end' });
    assert.deepEqual(plain.cases, flow.cases);
  },
);

c.done();
console.log('FLOW SOONER OK');
