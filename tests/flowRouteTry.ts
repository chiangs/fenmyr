// The route try, with no app: some of the cases that take one way out of a step go straight to a later step or an end, with a
// choice of their own. On the pilots flow, half of the ideas passed on at assessment go to Pilot approved as "Low risk", and
// a quarter of those that go on from Security skip Legal. The new wire has its words and share, sits beside the choice it takes
// from, and the cases are taken out of the ones that took that choice and no others: over many runs of made cases every other
// case chooses and goes as it did. A way on with no choice gets one named for where it goes and the flow's own cases are given
// it, so Cases and Time show no difference. It is refused with why where the target doesn't come later, the choice isn't
// there, the words are taken, or the case would go past a step that waits for others while another branch still leads to it.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import type { RouteTry } from '../src/kit/process/engine/routeTry.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { compareRuns } from '../src/kit/process/engine/score.ts';
import { shareProblems, sharesAt } from '../src/kit/process/engine/shares.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { checks } from './support/checks.ts';
import { pilots } from './support/simPilots.ts';
import { move, step, tiny } from './support/tinyFlow.ts';

const flow = pilots();
const asGiven = structuredClone(flow);
const route = (stepId: string, choice: string | undefined, to: string, words: string, of: number): RouteTry => ({
  kind: 'route',
  step: stepId,
  ...(choice === undefined ? {} : { choice }),
  to,
  words,
  of,
});
const LOW = route('assessment', 'Pass on', 'approved', 'Low risk', 0.5);
const SKIP = route('security', undefined, 'decide', 'Light touch', 0.25);
const made = (t: Try, on: Flow = flow) => {
  const got = applyTries(on, [t]);
  assert.deepEqual(got.ignored, [], JSON.stringify(t));
  return got.flow;
};
const why = (t: Try, on: Flow = flow) => applyTries(on, [t]).ignored.map(i => i.why);
const at = (f: Flow, stepId: string) =>
  Object.fromEntries(sharesAt(f, stepId).map(s => [s.choice, Math.round(s.share * 1e4) / 1e4]));
const choiceAt = (f: Flow, stepId: string) => f.moves.filter(m => m.from === stepId).map(m => m.choice);

const c = checks();

await c.check('a route is a wire of its own beside the choice it takes from, with its words and its share', () => {
  const got = made(LOW);
  assert.deepEqual(at(flow, 'assessment'), { Decline: 0.15, 'Pass on': 0.85 });
  assert.deepEqual(at(got, 'assessment'), { Decline: 0.15, 'Pass on': 0.425, 'Low risk': 0.425 });
  assert.deepEqual(
    got.moves.filter(m => m.from === 'assessment').map(m => m.id),
    ['assess-decline', 'assess-security', 'assessment-low-risk'],
    'right after the choice it takes from',
  );
  assert.deepEqual(
    got.moves.find(m => m.id === 'assessment-low-risk'),
    {
      id: 'assessment-low-risk',
      from: 'assessment',
      to: ['approved'],
      choice: 'Low risk',
      label: 'Low risk, 42.5%',
      share: { of: 0.425, cards: [], source: 'control' },
      cards: [],
    },
  );
  assert.deepEqual(got.moves.find(m => m.id === 'assess-security')?.share, { of: 0.425, cards: [], source: 'control' });
  assert.deepEqual(shareProblems(got.moves), [], 'the shares of the step still add up');
  assert.deepEqual(asGiven, flow, 'the flow it was given is as it was');
  // a share of the old choice that nobody gave follows, and one a card gave is the person’s now
  assert.deepEqual(at(made(route('assessment', 'Decline', 'approved', 'Fast', 0.2)), 'assessment'), {
    Decline: 0.12,
    'Pass on': 0.85,
    Fast: 0.03,
  });
});

await c.check('a way on with no choice gets one named for where it goes, and the flow’s own cases are given it', () => {
  assert.deepEqual(choiceAt(flow, 'security'), [undefined]);
  const got = made(SKIP);
  assert.deepEqual(choiceAt(got, 'security'), ['Review it for legal', 'Light touch']);
  assert.deepEqual(at(got, 'security'), { 'Review it for legal': 0.75, 'Light touch': 0.25 });
  assert.deepEqual(got.moves.find(m => m.id === 'security-light-touch')?.to, ['decide']);
  assert.deepEqual(
    got.cases.map(k => k.choices.security),
    got.cases.map(() => ['Review it for legal']),
  );
  assert.deepEqual(
    got.cases.map(k => ({ ...k, choices: { ...k.choices, security: undefined } })),
    flow.cases.map(k => ({ ...k, choices: { ...k.choices, security: undefined } })),
    'and nothing else of them changes',
  );
  assert.deepEqual(shareProblems(got.moves), []);
});

await c.check(
  'Cases and Time show no difference: the flow’s own cases go as they went, with and without a choice at the step',
  () => {
    for (const t of [LOW, SKIP]) {
      const got = made(t);
      const [was, now] = [flow, got].map(f => ({ flow: f, runs: f.cases.map(k => runCase(f, k)) }));
      if (!was || !now) assert.fail('runs');
      assert.deepEqual(
        compareRuns(was, now).filter(x => x.check !== 'holds'),
        [],
        JSON.stringify(t),
      );
      assert.deepEqual(
        now.runs.map(r => [r.path, r.end, r.hours]),
        was.runs.map(r => [r.path, r.end, r.hours]),
      );
    }
  },
);

await c.check(
  'the cases that take the new way come out of those that took the old choice and no others, over many runs',
  () => {
    const tries = [
      [LOW, 'assessment', 'Pass on', 'security'],
      [SKIP, 'security', undefined, 'legal'],
      [route('legal', undefined, 'approved', 'Straight through', 0.3), 'legal', undefined, 'decide'],
    ] as const;
    for (const [t, step, old, skipped] of tries) {
      const after = made(t);
      const via = t.kind === 'route' ? t.words : '';
      let taking = 0;
      let took = 0;
      for (let run = 1; run <= 40; run++) {
        const [was, now] = [madeCases(flow, run), madeCases(after, run)];
        assert.equal(now.length, was.length);
        now.forEach((m, i) => {
          const before = was[i];
          if (!before) assert.fail('a case for each');
          assert.equal(m.at, before.at);
          assert.deepEqual(m.kase.values, before.kase.values);
          for (const s of flow.steps)
            if (s.id !== step)
              assert.deepEqual(m.kase.choices[s.id], before.kase.choices[s.id], `${s.id} is chosen as it was`);
          const [now_, was_] = [m.kase.choices[step]?.[0], before.kase.choices[step]?.[0]];
          const hadIt = old === undefined ? was_ === undefined : was_ === old;
          if (hadIt && runCase(flow, before.kase).path.includes(step)) took++;
          // a case draws the new choice only where it drew the old, and any other draws as it did
          if (now_ === via) assert.ok(hadIt, 'a case that takes the new way took the old choice');
          else if (old !== undefined) assert.equal(now_, was_, 'any other case chooses as it did');
          const [gone, went] = [runCase(after, m.kase), runCase(flow, before.kase)];
          if (now_ === via && went.path.includes(step)) {
            taking++;
            assert.ok(gone.path.includes(t.to) || gone.end === t.to, `it goes to ${t.to}`);
            assert.ok(!gone.path.includes(skipped), `and past ${skipped}`);
          } else {
            assert.deepEqual(gone.path, went.path, 'a case that does not take it goes as it went');
            assert.equal(gone.end, went.end);
          }
        });
      }
      const share = taking / took;
      assert.ok(Math.abs(share - (t.kind === 'route' ? t.of : 0)) < 0.03, `${via}: ${share} of those that took it`);
    }
  },
);

await c.check(
  'a case that takes the new way goes straight to where it was sent, and skips what it was skipping',
  () => {
    const after = made(LOW);
    const k = {
      ...(flow.cases[0] ?? assert.fail('a case')),
      choices: { triage: ['Pass on'], assessment: ['Low risk'] },
    };
    assert.deepEqual(runCase(after, k).path, ['triage', 'assessment']);
    assert.equal(runCase(after, k).end, 'approved');
    const old = { ...k, choices: { triage: ['Pass on'], assessment: ['Pass on'] } };
    assert.deepEqual(
      runCase(after, old).path,
      runCase(flow, old).path,
      'a case that picks the old choice goes as it went',
    );
    assert.deepEqual(runCase(after, old).path, ['triage', 'assessment', 'security', 'legal', 'decide']);
    const skipping = made(SKIP);
    const light = { ...k, choices: { triage: ['Pass on'], assessment: ['Pass on'], security: ['Light touch'] } };
    assert.deepEqual(runCase(skipping, light).path, ['triage', 'assessment', 'security', 'decide']);
    assert.equal(runCase(skipping, light).end, 'approved');
  },
);

await c.check(
  'a route is refused with why where the target doesn’t come later or the old way is not there to take from',
  () => {
    const bad: [Try, string][] = [
      [route('nowhere', 'Pass on', 'approved', 'X', 0.5), 'names no step nowhere'],
      [route('assessment', 'Pass on', 'nowhere', 'X', 0.5), 'names no step or end nowhere'],
      [route('assessment', 'Ignore', 'approved', 'X', 0.5), 'has no choice “Ignore” at Assess the pilot'],
      [route('assessment', 'Pass on', 'triage', 'X', 0.5), 'does not come after Assess the pilot'],
      [route('assessment', 'Pass on', 'assessment', 'X', 0.5), 'does not come after Assess the pilot'],
      [route('assessment', 'Pass on', 'security', 'X', 0.5), 'already goes to Review its security'],
      [route('assessment', 'Pass on', 'approved', '  ', 0.5), 'needs words of its own, such as “Low risk”'],
      [route('assessment', 'Pass on', 'approved', 'X', 0), 'needs a share above 0% and up to 100%'],
      [route('assessment', 'Pass on', 'approved', 'X', 1.5), 'needs a share above 0% and up to 100%'],
      [route('assessment', 'Pass on', 'approved', 'decline', 0.5), 'already has a choice “decline”'],
      [route('assessment', 'Pass on', 'approved', ' pass on ', 0.5), 'already has a choice “pass on”'],
      [
        route('triage', undefined, 'security', 'X', 0.5),
        'has more than one way on from Triage the idea: say which choice it is',
      ],
      [route('decide', undefined, 'approved', 'X', 0.5), 'already goes to Pilot approved'],
    ];
    const got = applyTries(
      flow,
      bad.map(([t]) => t),
    );
    assert.deepEqual(
      got.ignored.map(i => i.why),
      bad.map(([, w]) => w),
    );
    assert.deepEqual(got.flow, flow);
    // an end can be gone to from any step, a step that comes later only from one before it, and a choice no case makes has none to take
    assert.deepEqual(why(route('security', undefined, 'declined', 'Stop', 0.5)), []);
    const none = tiny({
      steps: [step('a', 1), step('b', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [
        move('a', 'b', { choice: 'Go', share: { of: 1, cards: ['x'] } }),
        move('a', 'end', { choice: 'Stop', share: { of: 0, cards: ['x'] } }),
        move('b', 'end'),
      ],
    });
    assert.deepEqual(why(route('a', 'Stop', 'b', 'Maybe', 0.5), none), [
      'is taken by no case, so there is none to send another way',
    ]);
    assert.deepEqual(why(route('a', undefined, 'end', 'Maybe', 0.5), none), [
      'has more than one way on from a: say which choice it is',
    ]);
  },
);

await c.check(
  'a route past a step that waits for others is refused where another branch still leads to it, and said why',
  () => {
    // x starts p and q together, and j waits for both; a route out of p to the end goes past j while q still leads to it
    const parallel = tiny({
      steps: [step('x', 1), step('p', 1), step('q', 1), step('j', 1, { join: 'all' }), step('after', 1)],
      ends: [
        { id: 'end', name: 'End' },
        { id: 'early', name: 'Early' },
      ],
      moves: [move('x', ['p', 'q']), move('p', 'j'), move('q', 'j'), move('j', 'after'), move('after', 'end')],
      volume: { perWeek: 2, weeks: 2, cards: ['v'] },
    });
    assert.deepEqual(why(route('p', undefined, 'early', 'Quick', 0.5), parallel), [
      'would go past j, which q still leads to',
    ]);
    assert.deepEqual(
      why(route('p', undefined, 'after', 'Quick', 0.5), parallel),
      ['would go past j, which q still leads to'],
      'and past it to what it leads to, since q would still make j happen',
    );
    assert.deepEqual(why(route('p', undefined, 'j', 'Quick', 0.5), parallel), ['already goes to j']);
    // a step that waits for others is no trouble when the route goes to it, or past a step that leads to it
    const chain = tiny({
      steps: [step('x', 1), step('p', 1), step('r', 1), step('q', 1), step('j', 1, { join: 'all' }), step('after', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [
        move('x', ['p', 'q']),
        move('p', 'r'),
        move('r', 'j'),
        move('q', 'j'),
        move('j', 'after'),
        move('after', 'end'),
      ],
    });
    assert.deepEqual(why(route('p', undefined, 'j', 'Quick', 0.5), chain), [], 'it waits for q as it did');
    assert.deepEqual(made(route('p', undefined, 'j', 'Quick', 0.5), chain).moves.find(m => m.choice === 'Quick')?.to, [
      'j',
    ]);
    // with nothing else leading to the step, or where it holds for nothing, the route goes past it
    const single = tiny({
      steps: [step('x', 1), step('p', 1), step('j', 1, { join: 'all' }), step('after', 1)],
      ends: [{ id: 'end', name: 'End' }],
      moves: [move('x', 'p'), move('p', 'j'), move('j', 'after'), move('after', 'end')],
    });
    assert.deepEqual(why(route('x', undefined, 'end', 'Quick', 0.5), single), []);
    const loose = tiny({
      steps: [step('x', 1), step('p', 1), step('j', 1), step('after', 1)],
      ends: [
        { id: 'end', name: 'End' },
        { id: 'early', name: 'Early' },
      ],
      moves: [move('x', ['p', 'j']), move('p', 'j'), move('j', 'after'), move('after', 'end')],
    });
    assert.deepEqual(
      why(route('p', undefined, 'early', 'Quick', 0.5), loose),
      [],
      'a step that holds for none is passed like any',
    );
  },
);

await c.check('a route is said in words with where the cases went, and what it leaves alone', () => {
  const note =
    'The example cases keep their choices, so Cases and Time show no difference until a case picks the new way. Simulate does.';
  assert.deepEqual(tryText(LOW, flow), {
    what: 'Half of the ideas that take “Pass on” at Assess the pilot go straight to Pilot approved, as “Low risk”',
    was: 'Went on to Review its security',
    note,
  });
  assert.equal(
    tryText(SKIP, flow).what,
    'A quarter of the ideas that go on from Review its security go straight to Decide at the board, as “Light touch”',
  );
  assert.equal(tryText(SKIP, flow).was, 'Went on to Review it for legal');
  assert.match(
    tryText(route('assessment', 'Pass on', 'approved', 'Low risk', 0.15), flow).what,
    /^15% of the ideas that/,
  );
  assert.match(
    tryText(route('assessment', 'Pass on', 'approved', 'Low risk', 1 / 3), flow).what,
    /^A third of the ideas/,
  );
  assert.match(tryText(route('assessment', 'Pass on', 'approved', 'Low risk', 1), flow).what, /^All of the ideas/);
  const noVolume = tryText(LOW, { ...flow, volume: undefined });
  assert.match(noVolume.what, /^Half of the cases that/, 'a flow with no volume names its cases plainly');
});

await c.check('a route is read from a list a window sends, and checked against the flow a build wrote', () => {
  const tries = [LOW, SKIP];
  assert.deepEqual(readTries(JSON.parse(JSON.stringify(tries))), tries);
  for (const x of [
    { kind: 'route', step: 'a', to: 'b', words: 'W' },
    { kind: 'route', step: 'a', to: 'b', words: '', of: 0.5 },
    { kind: 'route', step: 'a', choice: '', to: 'b', words: 'W', of: 0.5 },
    { kind: 'route', step: 'a', to: 'b', words: 'W', of: '0.5' },
  ])
    assert.strictEqual(readTries([x]), null, JSON.stringify(x));
  const want = applyTries(flow, tries).flow;
  assert.deepEqual(triesMade(flow, tries, want), { made: tries, missed: [] });
  assert.deepEqual(triesMade(flow, tries, flow), { made: [], missed: tries });
  // a build that drew the wire with the words and the percentage the card says, to the penny
  const wrote = (of: number, to = 'approved', words = 'Low risk'): Flow => ({
    ...flow,
    moves: [
      ...flow.moves.map(m => (m.id === 'assess-security' ? { ...m, share: { of: 0.425, cards: ['w'] } } : m)),
      { id: 'low', from: 'assessment', to: [to], choice: words, share: { of, cards: ['w2'] }, cards: ['w2'] },
    ],
  });
  assert.deepEqual(triesMade(flow, [LOW], wrote(0.425)).made, [LOW]);
  assert.deepEqual(triesMade(flow, [LOW], wrote(0.43)).made, [LOW], 'within the penny a percentage is written to');
  assert.deepEqual(triesMade(flow, [LOW], wrote(0.3)).missed, [LOW], 'a different number is a different route');
  assert.deepEqual(triesMade(flow, [LOW], wrote(0.425, 'declined')).missed, [LOW], 'and a different place');
  assert.deepEqual(triesMade(flow, [LOW], wrote(0.425, 'approved', 'Easy')).missed, [LOW], 'and different words');
  assert.deepEqual(
    triesMade(flow, [LOW], wrote(0.425, 'approved', 'low RISK')).made,
    [LOW],
    'whatever the case of the words',
  );
  assert.deepEqual(triesMade(flow, [route('assessment', 'Pass on', 'security', 'Same', 0.5)], flow), {
    made: [],
    missed: [],
  });
});

c.done();
console.log('FLOW ROUTE TRY OK');
