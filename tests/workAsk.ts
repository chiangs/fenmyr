// With no app, the steps Simulate asks about before it first runs: those of a role with people that say nothing of how much of
// their time is work, in the order a case meets them, each with the hours its role works in that time, which hours typed
// for it stay under, and the quick answers, which are a quarter, a half and three quarters of those hours. A control that says
// how much is work or that all of it is, or either said in the flow, takes a step out;
// a step that takes no time, a role with no people, a flow with no volume and a window outside Fenmyr ask nothing; and
// running with the guess stops it.
import assert from 'node:assert';
import fs from 'node:fs';
import { clockOf, workingIn } from '../src/kit/process/engine/clock.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import type { Said } from '../src/kit/process/views/readBack.ts';
import { allWorkUpdate, dayUpdate, workUpdate } from '../src/kit/process/views/simEdits.ts';
import { askedWork, quickAnswers, tooMuch, workAskOf, workHeading } from '../src/kit/process/views/workAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();

// the contracts flow of #1131: Legal's 2 people review for 2 days, 6 contracts a week, and no card says how much is work
const rawContracts = (review: Raw = {}, more: Raw = {}): Raw => ({ ...contractsRaw(2, review), ...more });
const contracts = (review: Raw = {}, more: Raw = {}): Flow => readFlow(rawContracts(review, more));

const legalOf = (more: Raw): Raw => ({ id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] }, ...more });
const said = (withGuess = false): Said => ({
  yes: new Set(),
  here: new Set(),
  wrong: new Set(),
  anyway: false,
  withGuess,
});
const repairs = () => readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8')));
const names = (flow: Flow) => workAskOf(flow).map(a => a.name);

await c.check('the contracts flow asks about Legal review, whose 2 days Legal works 16 hours of', () => {
  assert.deepStrictEqual(workAskOf(contracts()), [
    { step: 'review', name: 'Legal review', who: 'Legal', takes: 48, working: 16 },
  ]);
});

await c.check('a control that says how much is work takes the step out, and so does work the flow says', () => {
  const asked = contracts();
  assert.deepStrictEqual(names(withTweaks(asked, allWorkUpdate('review')).flow), [], 'all of it, as a control');
  assert.deepStrictEqual(names(contracts({ allWork: true, workSaid: { cards: ['w'] } })), [], 'all of it, as the flow');
  assert.deepStrictEqual(
    names(contracts({ allWork: true })),
    ['Legal review'],
    'all of it that nobody said is the guess, and is asked',
  );
  assert.deepStrictEqual(names(withTweaks(asked, workUpdate('review', 1, 'hours')).flow), []);
  assert.deepStrictEqual(names(withTweaks(asked, workUpdate('review', 16, 'hours')).flow), []);
  assert.deepStrictEqual(names(withTweaks(asked, workUpdate('review', 0, 'hours')).flow), [], 'none of it is work');
  assert.deepStrictEqual(names(contracts({ work: 1, workSaid: { cards: ['w'] } })), []);
  assert.deepStrictEqual(names(contracts({ work: 0 })), []);
});

await c.check('only a step of a role with people, that takes time, in a flow with a volume is asked about', () => {
  const nobody = [
    { id: 'owner', name: 'Owner' },
    { id: 'legal', name: 'Legal' },
  ];
  assert.deepStrictEqual(names(contracts({}, { people: nobody })), [], 'nobody is held when a role has no people');
  assert.deepStrictEqual(names(contracts({ takes: 0 })), [], 'a step that takes no time');
  const { volume: _gone, ...flowOnly } = rawContracts();
  assert.deepStrictEqual(names(readFlow(flowOnly)), [], 'a flow with no volume has nothing to run');
});

await c.check(
  'the steps are asked in the order a case meets them, each with its role and the hours of its time',
  () => {
    // Sign is listed before Legal review but comes after it
    const steps = rawContracts().steps;
    assert.ok(Array.isArray(steps));
    const [submit, review] = steps;
    const sign = { id: 'sign', name: 'Sign', by: 'legal', takes: 24, takesSaid: { cards: ['s'] }, days: [] };
    const both = rawContracts(
      {},
      {
        steps: [submit, sign, review],
        moves: [
          { id: 'm1', from: 'submit', to: 'review' },
          { id: 'm2', from: 'review', to: 'sign' },
          { id: 'm3', from: 'sign', to: 'done' },
        ],
      },
    );
    assert.deepStrictEqual(
      workAskOf(readFlow(both)).map(a => [a.name, a.working]),
      [
        ['Legal review', 16],
        ['Sign', 8],
      ],
    );
    const [visit, ...rest] = workAskOf(repairs());
    assert.deepStrictEqual([visit?.step, rest.length], ['visit', 0], 'the repairs fixture has one whole-step guess');
  },
);

await c.check('all of a step’s time is the hours its role works in it', () => {
  const office = clockOf(contracts(), 'legal');
  assert.strictEqual(workingIn(office, 48), 16, '2 days of 09:00 to 17:00');
  assert.strictEqual(workingIn(office, 24), 8);
  assert.strictEqual(workingIn(office, 12), 8, 'the evening is not work');
  assert.strictEqual(workingIn(office, 4), 4);
  assert.strictEqual(workingIn(office, 168), 40, 'a week is five days');
  const late = withTweaks(contracts(), dayUpdate('', 10, 18.5)).flow;
  assert.strictEqual(workingIn(clockOf(late, 'legal'), 48), 17, 'the office day a control sets');
  const own = contracts(
    {},
    { people: [{ id: 'owner', name: 'Owner' }, legalOf({ hours: { from: 8, to: 12, cards: ['h'] } })] },
  );
  assert.strictEqual(workingIn(clockOf(own, 'legal'), 48), 8, 'a role’s own hours');
  const system = contracts({}, { people: [{ id: 'owner', name: 'Owner' }, legalOf({ system: true })] });
  assert.strictEqual(workingIn(clockOf(system, 'legal'), 48), 48, 'a system works round the clock');
});

await c.check('hours typed at or above all of it are refused, and the heading names a step asked alone', () => {
  const [ask] = workAskOf(contracts());
  assert.ok(ask);
  assert.strictEqual(tooMuch(ask, 15.5), undefined);
  const note = 'That is all of it or more: Legal works 16 hours in 2 days. Use All of it for that.';
  assert.strictEqual(tooMuch(ask, 16), note, 'all of it is a button of its own');
  assert.strictEqual(tooMuch(ask, 20), note);
  assert.strictEqual(workHeading([ask]), 'How much of “Legal review” is work?');
  assert.strictEqual(workHeading([ask, ask]), 'How much of each step is work?');
});

await c.check(
  'the quick answers are a quarter, half and three quarters of the hours the role works in the step',
  () => {
    const answers = (flow: Flow) => {
      const [ask] = workAskOf(flow);
      assert.ok(ask);
      return quickAnswers(ask);
    };
    assert.deepStrictEqual(
      answers(contracts()),
      [
        { label: 'About a quarter', hours: 4 },
        { label: 'About half', hours: 8 },
        { label: 'About three quarters', hours: 12 },
      ],
      'Legal works 16 hours in 2 days',
    );
    assert.deepStrictEqual(
      answers(contracts({ takes: 2 })).map(a => a.hours),
      [0.5, 1, 1.5],
      'a step of 2 hours gives each of them, an hour among them and no answer of its own',
    );
    const asked = contracts({ takes: 0.5 });
    for (const answer of answers(asked)) {
      const [ask] = workAskOf(asked);
      assert.ok(ask);
      assert.strictEqual(tooMuch(ask, answer.hours), undefined, `${answer.label} is under all of it`);
      assert.deepStrictEqual(
        names(withTweaks(asked, workUpdate('review', answer.hours, 'hours')).flow),
        [],
        answer.label,
      );
    }
  },
);

await c.check('nothing is asked outside Fenmyr, nor once the person runs with the guess', () => {
  assert.deepStrictEqual(
    askedWork(contracts(), said(), true).map(a => a.name),
    ['Legal review'],
  );
  assert.deepStrictEqual(askedWork(contracts(), said(), false), [], 'outside Fenmyr');
  assert.deepStrictEqual(askedWork(contracts(), said(true), true), [], 'with the guess for the page');
});

c.done();
console.log('WORK ASK OK');
