// What a case is, apart from when it comes in, with no app: the fields and choices a case is drawn with (engine/drawnCases.ts)
// are the ones madeCases.ts has always made, numbered as it numbers them, those in progress -1 down and those that come in 1
// up, so the main path, which reads the first 200 cases without when they come in, reads those it always has: the same steps
// on the six fixtures, whether or not cases are in progress, in the same order.
import assert from 'node:assert';
import fs from 'node:fs';
import { caseOf, type Pick, picksOf } from '../src/kit/process/engine/drawnCases.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { mainOrder, mainPath } from '../src/kit/process/engine/mainPath.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { edit, type Raw, said, sim } from './support/simFlow.ts';

const c = checks();

const READ = 200;
const FIXTURES = ['expense', 'clearance', 'leave', 'onboarding', 'pilots', 'repairs'];
const raw = (name: string): Raw => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
// a fixture as it is, or with a volume of its own when it has none, and with cases in progress when asked
const fixture = (name: string, going = 0): Flow => {
  const own = raw(name);
  const volume = isRaw(own.volume) ? own.volume : { perWeek: 20, weeks: 26, one: 'case', many: 'cases' };
  return readFlow({ ...own, volume: going > 0 ? { ...volume, inProgress: { count: going, cards: [] } } : volume });
};

// the flow of the requests tests: a review with a choice that sends a case round again, a sign-off, and a mix on two fields
const requests = (going?: number): Flow => {
  let flow = sim({ volume: { perWeek: 20, weeks: 50, ...(going ? { inProgress: { count: going, cards: [] } } : {}) } });
  flow = edit(flow, 'moves', 'review-done', { share: said(0.5) });
  flow = edit(flow, 'moves', 'review-refused', { share: said(0.2) });
  flow = edit(flow, 'moves', 'sign-done', { share: said(0.7) });
  flow = edit(flow, 'fields', 'amount', { mix: { from: 20, to: 9000.5 } });
  flow = edit(flow, 'fields', 'tier', { mix: { shares: { Basic: 0.5, Plus: 0.3, Gold: 0.2 } } });
  return readFlow(flow);
};

await c.check(
  'the choices a step makes are drawn for 50 visits when it can come round to itself, and one otherwise',
  () => {
    const picks: Pick[] = picksOf(requests());
    assert.deepStrictEqual(
      picks.map(p => [p.step, p.visits, p.free, p.shares.map(s => s.choice)]),
      [
        ['review', 50, false, ['Pass', 'Refuse', 'Send back']],
        ['sign', 1, false, ['Sign', 'Hold']],
      ],
    );
  },
);

await c.check(
  'a case in progress is numbered below 0 and one that comes in from 1, each drawn as it always was',
  () => {
    const flow = requests(2);
    const { volume } = flow;
    assert.ok(volume, 'the flow has a volume');
    const picks = picksOf(flow);
    const one = (n: number) => {
      const { id, name, values, choices } = caseOf(flow, volume, picks, 0, n);
      return {
        id,
        name,
        values,
        review: choices.review?.length,
        first: choices.review?.slice(0, 6),
        sign: choices.sign,
      };
    };
    assert.deepStrictEqual(one(-1), {
      id: 'going-1',
      name: 'Case in progress 1',
      values: { amount: 5115.89, tier: 'Plus', note: 'plain' },
      review: 50,
      first: ['Pass', 'Send back', 'Pass', 'Pass', 'Refuse', 'Pass'],
      sign: ['Sign'],
    });
    assert.deepStrictEqual(one(-2), {
      id: 'going-2',
      name: 'Case in progress 2',
      values: { amount: 597.69, tier: 'Basic', urgent: true },
      review: 50,
      first: ['Send back', 'Send back', 'Pass', 'Send back', 'Pass', 'Refuse'],
      sign: ['Hold'],
    });
    assert.deepStrictEqual(one(1), {
      id: 'made-1',
      name: 'Case 1',
      values: { amount: 6003.87, tier: 'Basic', note: 'plain' },
      review: 50,
      first: ['Refuse', 'Pass', 'Refuse', 'Refuse', 'Pass', 'Pass'],
      sign: ['Sign'],
    });
    assert.deepStrictEqual(one(2), {
      id: 'made-2',
      name: 'Case 2',
      values: { amount: 5263.69, tier: 'Basic', urgent: true },
      review: 50,
      first: ['Send back', 'Send back', 'Send back', 'Send back', 'Pass', 'Pass'],
      sign: ['Sign'],
    });
  },
);

await c.check('the first 200 cases of run 0 are the cases drawn for the numbers madeCases gives them', () => {
  for (const name of FIXTURES) {
    for (const going of [0, 30]) {
      const flow = fixture(name, going);
      const { volume } = flow;
      assert.ok(volume, `${name} has a volume`);
      const made = madeCases(flow, 0).slice(0, READ);
      assert.ok(made.length > 100, `${name} with ${going} in progress: ${made.length} cases to compare`);
      const picks = picksOf(flow);
      for (const m of made) {
        assert.ok(m.luck, `${name} ${m.kase.id} has luck, whose n is its number`);
        assert.deepStrictEqual(caseOf(flow, volume, picks, 0, m.luck.n), m.kase, `${name} ${m.kase.id}`);
      }
      assert.deepStrictEqual(
        made.slice(0, going).map(m => m.luck?.n),
        Array.from({ length: going }, (_, i) => -(i + 1)),
        `${name}: those in progress come first, from -1 down`,
      );
      assert.deepStrictEqual(
        made.slice(going, going + 3).map(m => m.luck?.n),
        [1, 2, 3],
        `${name}: those that come in follow, from 1 up`,
      );
    }
  }
});

// the steps at least half of the first 200 cases of run 0 start, found from the cases madeCases makes
const startedByHalf = (flow: Flow): string[] => {
  const made = madeCases(flow, 0).slice(0, READ);
  const visits = new Map<string, number>();
  for (const m of made)
    for (const step of new Set(runCase(flow, m.kase).path)) visits.set(step, (visits.get(step) ?? 0) + 1);
  return [...visits].flatMap(([step, n]) => (n * 2 >= made.length ? [step] : [])).toSorted();
};

await c.check('the main path is the steps that at least half of the first 200 cases madeCases makes start', () => {
  for (const name of FIXTURES) {
    for (const going of [0, 30]) {
      const flow = fixture(name, going);
      assert.deepStrictEqual([...mainPath(flow)].toSorted(), startedByHalf(flow), `${name} with ${going} in progress`);
    }
  }
});

// a check that sends `yes` of the cases on to a review, so the review is on the main path only when about half of them go
const choosing = (yes: number, going: number): Flow =>
  readFlow({
    v: 1,
    name: 'Check',
    people: [{ id: 'clerk', name: 'Clerk' }],
    steps: [
      { id: 'check', name: 'Check', by: 'clerk', takes: 1 },
      { id: 'review', name: 'Review', by: 'clerk', takes: 1 },
    ],
    ends: [
      { id: 'done', name: 'Done' },
      { id: 'no', name: 'No' },
    ],
    moves: [
      { id: 'm1', from: 'check', to: 'review', choice: 'Yes', share: said(yes) },
      { id: 'm2', from: 'check', to: 'no', choice: 'No', share: said(Math.round((1 - yes) * 100) / 100) },
      { id: 'm3', from: 'review', to: 'done' },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek: 20,
      weeks: 26,
      one: 'case',
      many: 'cases',
      ...(going > 0 ? { inProgress: { count: going, cards: [] } } : {}),
    },
  });

await c.check(
  'where about half the cases decides the main path, it still agrees with the cases madeCases makes',
  () => {
    for (const going of [0, 25, 150]) {
      const onPath: boolean[] = [];
      for (let percent = 44; percent <= 52; percent++) {
        const flow = choosing(percent / 100, going);
        const found = startedByHalf(flow).includes('review');
        assert.strictEqual(mainPath(flow).has('review'), found, `${percent}% sent on with ${going} in progress`);
        onPath.push(found);
      }
      assert.ok(
        onPath.includes(true) && onPath.includes(false),
        `${going} in progress: the shares reach both sides of half`,
      );
    }
  },
);

await c.check('the main path and its order are those the six fixtures had before the cases moved', () => {
  const pinned: Record<string, [string[], string[]]> = {
    expense: [
      ['approve', 'submit'],
      ['submit', 'approve'],
    ],
    clearance: [
      [
        'adjudicate',
        'complete',
        'eligibility',
        'interim',
        'open',
        'questionnaire',
        'records-check',
        'reference-1',
        'reference-2',
        'request',
      ],
      [
        'request',
        'eligibility',
        'questionnaire',
        'complete',
        'open',
        'interim',
        'records-check',
        'reference-1',
        'reference-2',
        'adjudicate',
      ],
    ],
    leave: [
      ['ask', 'calendar', 'decide', 'record'],
      ['ask', 'decide', 'record', 'calendar'],
    ],
    onboarding: [
      ['access', 'account', 'account-b', 'hardware', 'link', 'list', 'portal-a', 'portal-b', 'request'],
      ['request', 'account', 'list', 'portal-a', 'link', 'account-b', 'portal-b', 'hardware', 'access'],
    ],
    pilots: [
      ['assessment', 'decide', 'legal', 'security', 'triage'],
      ['triage', 'assessment', 'security', 'legal', 'decide'],
    ],
    repairs: [
      ['report', 'sign', 'triage', 'visit'],
      ['report', 'triage', 'visit', 'sign'],
    ],
  };
  assert.deepStrictEqual(Object.keys(pinned), FIXTURES);
  for (const [name, [path, order]] of Object.entries(pinned)) {
    for (const going of [0, 30]) {
      const flow = fixture(name, going);
      assert.deepStrictEqual([...mainPath(flow)].toSorted(), path, `${name} with ${going} in progress: the path`);
      assert.deepStrictEqual(mainOrder(flow), order, `${name} with ${going} in progress: the order`);
    }
  }
});

c.done();
