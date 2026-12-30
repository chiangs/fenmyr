// What Simulate sets a count people say is in progress beside, with no app: how many cases the flow holds in progress once it
// has run long from empty, which the guess panel's work makes from 20 runs of its own. A backlog the process is working off
// is said, a right count on a busy board is not, and twice the right count is. A flow whose line keeps growing, as more reach
// someone than they can take in at least 9 of 10 of the runs, never settles, and says so; one whose line grows in some of them
// is at the edge of keeping up (tests/countEdge.ts). The panel makes these runs only when a card says the count, a run at a
// time, with or without a guess to try, and the line says nothing of them until they are made.
import assert from 'node:assert';
import fs from 'node:fs';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { SETTLE_RUNS, type Settled, settledAt } from '../src/kit/process/engine/settles.ts';
import { guessAll, planOf, tryAll } from '../src/kit/process/views/guessRuns.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { countSaid } from '../src/kit/process/views/simSaid.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { settlesOf } from './support/settlesOf.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';
import { part, stepOf } from './support/simPilots.ts';

const c = checks();

// a fixture as it is written, with `count` in progress said by a card
const fixture = (name: string, count: number): Raw =>
  going(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')), count);

// one person at a desk with 8 hours of work, and with `wait` the two weeks of waiting for a supplier before it
const deskRaw = (perWeek: number, wait = false, weeks = 26): Raw => ({
  v: 1,
  name: 'Desk',
  volume: { perWeek, weeks, one: 'case', many: 'cases', cards: ['vol'] },
  people: [
    ...(wait ? [{ id: 'sup', name: 'Supplier', system: true }] : []),
    { id: 'desk', name: 'Desk', people: { count: 1, cards: ['p'] }, hours: { from: 9, to: 17, cards: ['h'] } },
  ],
  fields: [],
  steps: [
    ...(wait
      ? [
          {
            id: 'wait',
            name: 'Wait',
            by: 'sup',
            takes: 336,
            takesSaid: { cards: ['t1'] },
            work: 0,
            workSaid: { cards: ['w1'] },
            days: [],
          },
        ]
      : []),
    {
      id: 'do',
      name: 'Do',
      by: 'desk',
      takes: 8,
      takesSaid: { cards: ['t'] },
      work: 8,
      workSaid: { cards: ['w'] },
      days: [],
    },
  ],
  moves: [...(wait ? [{ id: 'm0', from: 'wait', to: 'do' }] : []), { id: 'm', from: 'do', to: 'done' }],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
});
const onboarding = (perWeek: number): Raw => ({
  ...JSON.parse(fs.readFileSync('tests/fixtures/flow/onboarding.flow.json', 'utf8')),
  volume: { perWeek, weeks: 26, one: 'case', many: 'cases', cards: ['vol'] },
});
// `raw` with `count` said to be in progress, by a card unless `cards` is left empty
const going = (raw: Raw, count: number, cards = ['ip']): Raw => ({
  ...raw,
  volume: { ...part(raw, 'volume'), inProgress: { count, cards } },
});

const need = (done: Done | undefined): Done => done ?? assert.fail('no runs');
// what the line under the count says, the line and the gap, once the panel has made its runs
function countLines(raw: Raw): string[] {
  const done = need(doneAll(readFlow(raw)));
  const said = countSaid(done, settlesOf(done));
  return said ? [said.line, ...(said.gap ? [said.gap] : [])] : [];
}
const fewer = (many = 'cases') =>
  `That is far fewer, so the model may get through ${many} faster than the process does or bring fewer in, or the process has fallen behind.`;
const settled = (raw: Raw): number => {
  const at = settlesOf(need(doneAll(readFlow(going(raw, 1)))));
  return at?.kind === 'settles' ? at.count : assert.fail(`no count settled: ${at?.kind}`);
};

await c.check('a flow of a wait and then a desk, at 4 a week, settles at 13 to 15 in progress', () => {
  const at = settled(deskRaw(4, true));
  assert.ok(at >= 13 && at <= 15, `settles at ${at}`);
});

await c.check('what a flow settles at is the same whatever count is said in progress', () => {
  const raw = deskRaw(4, true);
  for (const count of [12, 40, 100])
    assert.deepEqual(
      settlesOf(need(doneAll(readFlow(going(raw, count))))),
      { kind: 'settles', count: settled(raw) },
      `${count}`,
    );
});

await c.check('on it, 12 in progress is no gap, and 25 and 40 are far fewer than it settles at', () => {
  assert.equal(countLines(going(deskRaw(4, true), 12)).length, 1, '12 in progress');
  for (const count of [25, 40])
    assert.equal(countLines(going(deskRaw(4, true), count))[1], fewer(), `${count} in progress`);
});

await c.check('the right count of a busy board is no gap, and twice it is far fewer', () => {
  const boards: [string, Raw, number, string][] = [
    ['a desk at 3.5 a week', deskRaw(3.5), 3, 'cases'],
    ['a desk 89% busy, run for 8 weeks', deskRaw(4, false, 8), 6, 'cases'],
    ['contracts for two people with 8 hours of work', contractsRaw(2, work(8)), 3, 'contracts'],
    ['onboarding at 3 a week', onboarding(3), 8, 'cases'],
  ];
  for (const [name, raw, right, many] of boards) {
    assert.equal(countLines(going(raw, right)).length, 1, `${name}: ${right} in progress is no gap`);
    assert.equal(countLines(going(raw, 2 * right))[1], fewer(many), `${name}: ${2 * right} is far fewer`);
  }
});

await c.check('a count far under what the flow settles at is said to be far more', () => {
  assert.equal(
    countLines(going(deskRaw(4, true), 6))[1],
    'That is far more, so the model may take longer over cases than the process does or bring more in.',
  );
});

await c.check(
  'the line says only what people say until the runs that settle are made, and then where it settles',
  () => {
    const done = need(doneAll(readFlow(going(deskRaw(4, true), 25))));
    assert.deepEqual(countSaid(done), { line: 'People say about 25 cases are in progress.' });
    assert.deepEqual(countSaid(done, { kind: 'settles', count: 13.1 }), {
      line: 'People say about 25 cases are in progress. Started empty and left to run, this model settles at about 13.',
      gap: fewer(),
    });
    assert.deepEqual(countLines(going(deskRaw(4, true), 12)), [
      'People say about 12 cases are in progress. Started empty and left to run, this model settles at about 13.',
    ]);
    assert.equal(countSaid(need(doneAll(readFlow(deskRaw(4, true))))), undefined, 'nothing for a count nobody said');
  },
);

// a desk alone whose every number is said, so that there is nothing to guess and only its count in progress to settle
const said = (): Raw => {
  const raw = deskRaw(3.5);
  Object.assign(part(raw, 'volume'), { arrive: { at: 'always', cards: ['vol'] } });
  stepOf(raw, 'do').takesRange = { from: 4, to: 14, cards: ['r'] };
  return raw;
};

await c.check('a count that is a guess has no runs to settle in its plan, and one that is said has them', () => {
  const guessed = need(doneAll(readFlow(going(deskRaw(4, true), 12, []))));
  assert.ok(guessesOf(guessed.flow).length > 0, 'the flow has guesses, the count one of them');
  assert.equal(planOf(guessed)?.settle, undefined, 'a count nobody said');
  assert.equal(planOf(need(doneAll(readFlow(deskRaw(4, true)))))?.settle, undefined, 'no count');
  const stated = need(doneAll(readFlow(going(deskRaw(4, true), 12))));
  assert.ok(planOf(stated)?.settle, 'a count a card said');
});

await c.check('a flow with a count said and no guess to try has a plan for the runs that settle alone', () => {
  const quiet = need(doneAll(readFlow(going(said(), 3))));
  assert.equal(guessesOf(quiet.flow).length, 0, 'nothing to guess');
  const plan = planOf(quiet) ?? assert.fail('no plan');
  assert.deepEqual([plan.jobs.length, plan.tryable.length], [0, 0]);
  assert.ok(plan.settle);
  assert.equal(planOf(need(doneAll(readFlow(said())))), undefined, 'and with no count said, none');
});

await c.check('the panel’s work makes each run that settles on its own pause, before any guess is tried', () => {
  const quiet = need(doneAll(readFlow(going(said(), 3))));
  const work = tryAll(planOf(quiet) ?? assert.fail('no plan'));
  const pauses: string[] = [];
  for (;;) {
    const next = work.next();
    if (next.done) {
      assert.deepEqual(next.value.settles, settlesOf(quiet), 'it hands back their mean');
      assert.deepEqual(next.value.effects, []);
      break;
    }
    pauses.push(next.value);
  }
  assert.deepEqual(
    pauses,
    Array.from({ length: SETTLE_RUNS }, () => 'run'),
  );
  // with guesses to try as well, the same plan with and without the runs differs by those runs, one pause each
  const stated = need(doneAll(readFlow(going(deskRaw(4, true), 12))));
  const plan = planOf(stated, 0, 10) ?? assert.fail('no plan');
  const { settle: _, ...without } = plan;
  const pausesOf = (p: typeof plan): number => [...tryAll(p)].length;
  assert.equal(pausesOf(plan) - pausesOf(without), SETTLE_RUNS);
  assert.deepEqual(guessAll(stated, 0, 10)?.settles, settlesOf(stated), 'and the same mean');
  assert.equal(guessAll(need(doneAll(readFlow(deskRaw(4, true)))), 0, 10)?.settles, undefined, 'none for no count');
});

const never = (many: string, said: string) =>
  `People say about ${said} in progress. Started empty and left to run, this model never settles, as ${many} keep piling up, so it has no count to set beside that.`;

await c.check('a flow whose line keeps growing never settles, and says so with no gap once the runs are made', () => {
  const boards: [string, Raw, string][] = [
    ['repairs at 12 a week', fixture('repairs', 20), never('repairs', '20 repairs are')],
    ['pilots at 6 a week', fixture('pilots', 20), never('ideas', '20 ideas are')],
    ['one repair', fixture('repairs', 1), never('repairs', '1 repair is')],
  ];
  for (const [name, raw, line] of boards) {
    const done = need(doneAll(readFlow(raw)));
    assert.deepEqual(settlesOf(done), { kind: 'never' }, `${name} never settles`);
    assert.deepEqual(countSaid(done, { kind: 'never' }), { line }, name);
    assert.deepEqual(countSaid(done), { line: line.slice(0, line.indexOf(' Started')) }, `${name}, before the runs`);
  }
  const done = need(doneAll(readFlow(fixture('repairs', 20))));
  assert.deepEqual(guessAll(done, 0, 10)?.settles, { kind: 'never' }, 'the panel hands it back');
});

await c.check('a flow a role keeps 86% busy settles, and one it keeps 91% busy is at the edge of keeping up', () => {
  const repairs = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  const at = (perWeek: number, count: number) =>
    countLines(going({ ...repairs, volume: { ...repairs.volume, perWeek } }, count));
  assert.deepEqual(at(3.8, 9), [
    'People say about 9 repairs are in progress. Started empty and left to run, this model settles at about 9.',
  ]);
  // cases piled up in 4 of its long runs, and the mean of all 20 was a count that read short
  assert.deepEqual(at(4, 19), [
    'People say about 19 repairs are in progress. Started empty and left to run, this model is at the edge of keeping up: repairs kept piling up in 4 of its 20 long runs, so it has no steady count to set beside that.',
  ]);
});

// one person at a desk, 09:00 to 17:00, whose every step takes `hours`, so that they can take one in `hours / 40` weeks
const slowDesk = (perWeek: number, hours: number): Raw => {
  const raw = deskRaw(perWeek);
  Object.assign(stepOf(raw, 'do'), { takes: hours, work: hours });
  return raw;
};

await c.check(
  'a slow desk whose line keeps growing never settles, however slowly, and one that nearly keeps up is at the edge',
  () => {
    const boards: [string, Raw, Settled['kind']][] = [
      ['40 hours a step at 1.2 a week', slowDesk(1.2, 40), 'never'],
      ['40 hours a step at 1.3 a week', slowDesk(1.3, 40), 'never'],
      ['80 hours a step at 0.6 a week', slowDesk(0.6, 80), 'never'],
      ['40 hours a step at 0.9 a week', slowDesk(0.9, 40), 'edge'],
      ['40 hours a step at 0.7 a week', slowDesk(0.7, 40), 'settles'],
    ];
    for (const [name, raw, kind] of boards) {
      const at = settlesOf(need(doneAll(readFlow(going(raw, 5)))));
      assert.equal(at?.kind, kind, name);
    }
  },
);

await c.check('the share of runs in which more reach someone than they can take decides, at 9 in 10', () => {
  const runs = (grew: number): { count: number; grows: boolean }[] =>
    Array.from({ length: SETTLE_RUNS }, (_, i) => ({ count: 10, grows: i < grew }));
  assert.deepEqual(settledAt(runs(SETTLE_RUNS)), { kind: 'never' }, 'all 20');
  assert.deepEqual(settledAt(runs(18)), { kind: 'never' }, '18 of 20 is 9 in 10');
  assert.deepEqual(settledAt(runs(17)), { kind: 'edge', grew: 17, of: 20 }, '17 of 20 is fewer, so it is at the edge');
  assert.deepEqual(settledAt(runs(3)), { kind: 'edge', grew: 3, of: 20 }, 'and so is 3 of 20');
  assert.deepEqual(settledAt(runs(2)), { kind: 'settles', count: 10 }, '2 of 20 is 1 in 10, which says nothing');
  assert.deepEqual(settledAt(runs(0)), { kind: 'settles', count: 10 }, 'none');
  const count = (n: number, grows: boolean) => ({ count: n, grows });
  assert.deepEqual(
    settledAt([count(8, false), count(12, false)]),
    { kind: 'settles', count: 10 },
    'the mean of their counts',
  );
});

c.done();
