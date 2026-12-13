// The share try, with no app: how often a choice is made at its step is set, and the others at the step make room. A choice
// nobody gave a number takes what is left and follows by itself; when every choice has one they change in proportion so the step
// still adds up to 1; a way on that needs no choice is left what is over; and the only choice there is can't be set. What it
// sets reads as the person's own, with none of the cards that said the old number, and a choice with two moves keeps one
// number. It is said in words, read back from a list a window sends, checked against a build, and moves only the draws of the
// step it is at. On the pilots flow, where Triage sends 35% back, declines 20% and passes on what is left.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { type ShareTry, shareChanges } from '../src/kit/process/engine/shareTry.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { edit, sim } from './support/simFlow.ts';
import { pilots } from './support/simPilots.ts';
import { move, step, tiny } from './support/tinyFlow.ts';

const flow = pilots();
const asGiven = structuredClone(flow);
const share = (stepId: string, choice: string, of: number): ShareTry => ({ kind: 'share', step: stepId, choice, of });
const at = (f: Flow, stepId: string) =>
  Object.fromEntries(sharesAt(f, stepId).map(s => [s.choice, Math.round(s.share * 1e4) / 1e4]));
const made = (t: Try, on: Flow = flow) => {
  const got = applyTries(on, [t]);
  assert.deepEqual(got.ignored, [], JSON.stringify(t));
  return got.flow;
};
const sum = (f: Flow, stepId: string) => sharesAt(f, stepId).reduce((n, s) => n + s.share, 0);
const moveOf = (f: Flow, id: string) => {
  const m = f.moves.find(x => x.id === id);
  if (!m) assert.fail(`no ${id}`);
  return m;
};

const c = checks();

await c.check(
  'the choice is set as the person’s own, and what nobody gave a number follows to take what is left',
  () => {
    assert.deepEqual(at(flow, 'triage'), { 'Send back for detail': 0.35, Decline: 0.2, 'Pass on': 0.45 });
    const fewer = made(share('triage', 'Send back for detail', 0.15));
    assert.deepEqual(at(fewer, 'triage'), { 'Send back for detail': 0.15, Decline: 0.2, 'Pass on': 0.65 });
    assert.deepEqual(moveOf(fewer, 'triage-detail').share, { of: 0.15, cards: [], source: 'control' });
    assert.deepEqual(moveOf(fewer, 'triage-decline'), moveOf(flow, 'triage-decline'), 'Decline is as it was');
    assert.equal(moveOf(fewer, 'triage-assess').share, undefined, 'and Pass on still takes what is left');
    assert.deepEqual(asGiven, flow, 'the flow it was given is as it was');
  },
);

await c.check('a choice that takes what is left, set, makes the ones that said a number give way in proportion', () => {
  const more = made(share('triage', 'Pass on', 0.5));
  assert.deepEqual(at(more, 'triage'), { 'Send back for detail': 0.3182, Decline: 0.1818, 'Pass on': 0.5 });
  assert.deepEqual(moveOf(more, 'triage-assess').share, { of: 0.5, cards: [], source: 'control' });
  assert.ok(Math.abs(sum(more, 'triage') - 1) < 1e-6);
  // and when it takes less, they take what it gives up, in proportion, since no choice is left to take what is left
  assert.deepEqual(at(made(share('triage', 'Pass on', 0.4)), 'triage'), {
    'Send back for detail': 0.3818,
    Decline: 0.2182,
    'Pass on': 0.4,
  });
  const all = made(share('triage', 'Pass on', 1));
  assert.deepEqual(at(all, 'triage'), { 'Send back for detail': 0, Decline: 0, 'Pass on': 1 });
});

await c.check('when every choice has a number they change in proportion, so the step still adds up to 1', () => {
  const full = {
    ...flow,
    moves: flow.moves.map(m => (m.id === 'triage-assess' ? { ...m, share: { of: 0.45, cards: ['x'] } } : m)),
  };
  assert.deepEqual(at(full, 'triage'), { 'Send back for detail': 0.35, Decline: 0.2, 'Pass on': 0.45 });
  const fewer = made(share('triage', 'Send back for detail', 0.15), full);
  assert.deepEqual(at(fewer, 'triage'), { 'Send back for detail': 0.15, Decline: 0.2615, 'Pass on': 0.5885 });
  assert.ok(Math.abs(sum(fewer, 'triage') - 1) < 1e-6);
  const more = made(share('triage', 'Decline', 0.5), full);
  assert.deepEqual(at(more, 'triage'), { 'Send back for detail': 0.2188, Decline: 0.5, 'Pass on': 0.2813 });
  assert.ok(Math.abs(sum(more, 'triage') - 1) < 1e-6);
  assert.deepEqual(
    shareChanges(full, share('triage', 'Send back for detail', 0.15)).map(x => x.choice),
    ['Send back for detail', 'Decline', 'Pass on'],
  );
});

await c.check('a way on that needs no choice is left what is over, and the only choice there is can’t be set', () => {
  const free = tiny({
    steps: [step('a', 1), step('b', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [
      move('a', 'b', { choice: 'Go', share: { of: 0.3, cards: ['x'] } }),
      move('a', 'end', { choice: 'Stop', share: { of: 0.2, cards: ['x'] } }),
      move('a', 'end', { id: 'a-else' }),
      move('b', 'end'),
    ],
  });
  assert.deepEqual(at(free, 'a'), { Go: 0.3, Stop: 0.2 });
  assert.deepEqual(
    at(made(share('a', 'Go', 0.5), free), 'a'),
    { Go: 0.5, Stop: 0.2 },
    'the way on takes the 0.3 that is left',
  );
  assert.deepEqual(
    at(made(share('a', 'Go', 0.9), free), 'a'),
    { Go: 0.9, Stop: 0.1 },
    'Stop gives way, as the way on has nothing left',
  );
  const lone = tiny({
    steps: [step('a', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [move('a', 'end', { choice: 'Go', share: { of: 1, cards: ['x'] } })],
  });
  assert.deepEqual(
    applyTries(lone, [share('a', 'Go', 0.5)]).ignored.map(i => i.why),
    ['is the only choice there, so it is made every time'],
  );
});

await c.check(
  'a choice with two moves keeps one number, and an optional one nobody gave a number is made by none',
  () => {
    const requests = readFlow(
      edit(edit(sim(), 'moves', 'review-done', { share: { of: 0.5, cards: ['x'] } }), 'moves', 'review-refused', {
        share: { of: 0.2, cards: ['x'] },
      }),
    );
    assert.deepEqual(at(requests, 'review'), { Pass: 0.5, Refuse: 0.2, 'Send back': 0.3 });
    const got = made(share('review', 'Pass', 0.6), requests);
    assert.deepEqual(moveOf(got, 'review-done').share, { of: 0.6, cards: [], source: 'control' });
    assert.equal(
      moveOf(got, 'review-sign').share,
      undefined,
      'the number is on the move that had it, so the choice has one',
    );
    assert.deepEqual(at(got, 'review'), { Pass: 0.6, Refuse: 0.2, 'Send back': 0.2 });
    const dashed = tiny({
      steps: [step('a', 1), step('b', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [
        move('a', 'end', { choice: 'Go', share: { of: 0.6, cards: ['x'] } }),
        move('a', 'end', { id: 'a-else', choice: 'Stop' }),
        move('a', 'b', { choice: 'Extra', optional: true }),
        move('b', 'end'),
      ],
    });
    assert.deepEqual(at(dashed, 'a'), { Go: 0.6, Stop: 0.4, Extra: 0 });
    assert.deepEqual(at(made(share('a', 'Go', 0.7), dashed), 'a'), { Go: 0.7, Stop: 0.3, Extra: 0 });
    assert.deepEqual(at(made(share('a', 'Extra', 0.1), dashed), 'a'), { Go: 0.6, Stop: 0.3, Extra: 0.1 });
  },
);

await c.check(
  'a share is refused with why for what the flow doesn’t have or a share that can’t be, and one it has changes nothing',
  () => {
    const bad: [Try, string][] = [
      [share('nowhere', 'Decline', 0.5), 'names no step nowhere'],
      [share('triage', 'Ignore', 0.5), 'has no choice “Ignore” at Triage the idea'],
      [share('triage', 'Decline', 1.2), 'needs a share from 0% to 100%'],
      [share('triage', 'Decline', -0.1), 'needs a share from 0% to 100%'],
      [share('triage', 'Decline', Number.NaN), 'needs a share from 0% to 100%'],
      [share('triage', 'Decline', 0.2), 'changes nothing'],
      [share('triage', 'Pass on', 0.45), 'changes nothing'],
    ];
    const got = applyTries(
      flow,
      bad.map(([t]) => t),
    );
    assert.deepEqual(
      got.ignored.map(i => i.why),
      bad.map(([, why]) => why),
    );
    assert.deepEqual(got.flow, flow);
  },
);

await c.check('a share is said as the wire says it, with the step when another has the choice, and what it was', () => {
  const note =
    'The example cases keep their choices, so Cases and Time don’t change. Simulate, which makes many cases, does.';
  assert.deepEqual(tryText(share('triage', 'Send back for detail', 0.15), flow), {
    what: 'Send back for detail 15% of the time',
    was: 'Was 35%',
    note,
  });
  assert.deepEqual(tryText(share('triage', 'Decline', 0.3), flow), {
    what: 'Decline 30% of the time, after Triage the idea',
    was: 'Was 20%',
    note,
  });
  assert.equal(
    tryText(share('triage', 'Pass on', 1 / 3), flow).what,
    'Pass on 33.3% of the time, after Triage the idea',
  );
  assert.equal(tryText(share('triage', 'Pass on', 0.5), flow).was, 'Was 45%', 'a share nobody gave is what is left');
});

await c.check('a share is read from a list a window sends, and checked against the flow a build wrote', () => {
  const tries = [share('triage', 'Send back for detail', 0.15)];
  assert.deepEqual(readTries(JSON.parse(JSON.stringify(tries))), tries);
  for (const x of [
    { kind: 'share', step: 'triage', choice: 'Decline' },
    { kind: 'share', step: '', choice: 'Decline', of: 0.1 },
    { kind: 'share', step: 'a', choice: 'Decline', of: '0.1' },
  ])
    assert.strictEqual(readTries([x]), null, JSON.stringify(x));
  const want = applyTries(flow, tries).flow;
  assert.deepEqual(triesMade(flow, tries, want), { made: tries, missed: [] });
  assert.deepEqual(triesMade(flow, tries, flow), { made: [], missed: tries });
  // the build wrote the percentage as the wire's words give it, to the penny and in a card that says it
  const wrote = (of: number): Flow => ({
    ...flow,
    moves: flow.moves.map(m => (m.id === 'triage-detail' ? { ...m, share: { of, cards: ['triage-sent-back'] } } : m)),
  });
  assert.deepEqual(triesMade(flow, tries, wrote(0.15)).made, tries);
  assert.deepEqual(triesMade(flow, tries, wrote(0.154)).made, tries, 'within the penny a percentage is written to');
  assert.deepEqual(triesMade(flow, tries, wrote(0.16)).missed, tries);
  assert.deepEqual(
    triesMade(flow, [share('triage', 'Send back for detail', 0.35)], flow),
    { made: [], missed: [] },
    'one that changes nothing is in neither',
  );
});

await c.check(
  'only the draws at the step move: every case still starts, picks and goes as it did where the number is not used',
  () => {
    const after = made(share('triage', 'Send back for detail', 0.15));
    for (const run of [1, 2, 3]) {
      const [was, now] = [madeCases(flow, run), madeCases(after, run)];
      assert.equal(now.length, was.length);
      now.forEach((m, i) => {
        const old = was[i];
        assert.ok(old, 'a case for each');
        assert.equal(m.at, old.at, 'it starts when it did');
        assert.deepEqual(m.kase.values, old.kase.values);
        assert.deepEqual(
          { ...m.kase.choices, triage: undefined },
          { ...old.kase.choices, triage: undefined },
          'and chooses as it did at every other step',
        );
        // a case sent back now was sent back before, and the ones that were sent back and aren’t now are the ones the number gave up
        if (m.kase.choices.triage?.[0] === 'Send back for detail')
          assert.equal(old.kase.choices.triage?.[0], 'Send back for detail');
      });
    }
  },
);

c.done();
console.log('FLOW SHARE TRY OK');
